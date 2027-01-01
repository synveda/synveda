#!/usr/bin/env node
// Protect the stage and publication boundaries; actionlint owns YAML.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { cliTargets, requiredJobs } from "./ci-result.mjs";
import { sbomGenerator } from "./rust-image-sbom.mjs";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
export const workflowSources = () => ({
  ...Object.fromEntries(
    ["ci", "cli", "docker", "release", "sdk-release", "cli-npm-release"].map((name) => [
      name,
      read(`.github/workflows/${name}.yml`),
    ]),
  ),
  linuxClientBuilder: read("scripts/linux-client-builder.sh"),
});
export function jobBlock(source, name) {
  const start = new RegExp(`^  ${name}:\\n`, "m").exec(source)?.index ?? -1;
  if (start < 0) return "";
  const rest = source.slice(start + name.length + 4);
  const next = /^  [a-z][a-z-]*:\n/m.exec(rest);
  return source.slice(
    start,
    next ? start + name.length + 4 + next.index : source.length,
  );
}
function stepBlock(source, name) {
  const marker = `      - name: ${name}\n`;
  const start = source.indexOf(marker);
  if (start < 0) return "";
  const next = source.indexOf("\n      - ", start + marker.length);
  return source.slice(start, next < 0 ? source.length : next);
}
// A commented-out line cannot satisfy a rule. One holding an expression stays,
// because Actions substitutes `${{ }}` even inside a shell comment. The workflows
// checked here use `#` only for YAML and shell comments.
const crossRunDownload = /run-id:|github-token:|repository:\s*[^$\n]/;
const withoutInertComments = (source) =>
  source.replace(/^[ \t]*#(?!.*\$\{\{).*(?:\r?\n|$)/gm, "");
export function actionFindings(source) {
  const pins = new Set(
    Object.entries(JSON.parse(read(".github/action-pins.json"))).map(
      ([ref, sha]) => `${ref.split("@")[0]}@${sha}`,
    ),
  );
  return [...source.matchAll(/uses: ([^\s]+)/g)].flatMap(([, ref]) =>
    pins.has(ref) ||
    ["./.github/workflows/cli.yml", "./.github/workflows/docker.yml"].includes(
      ref,
    )
      ? []
      : [`unreviewed action reference: ${ref}`],
  );
}
export function releaseWorkflowFindings(source, shared = workflowSources()) {
  source = withoutInertComments(source);
  const linuxBuilder = /^image=(\S+)$/m.exec(shared.linuxClientBuilder)?.[1];
  const productBuilder = /^FROM (rust:\S+) AS build$/m.exec(read("deploy/compose/product/Dockerfile"))?.[1];
  shared = { cli: withoutInertComments(shared.cli), docker: withoutInertComments(shared.docker) };
  const findings = [];
  const require = (ok, message) => {
    if (!ok) findings.push(message);
  };
  for (const text of [source, shared.cli, shared.docker]) {
    findings.push(...actionFindings(text));
    require(!/continue-on-error:|pull_request_target:|workflow_run:/.test(
      text,
    ), "release paths cannot mask failures or ingest privileged PR events");
  }
  require(source.includes(
    "permissions:\n  contents: read\n",
  ), "release default token must be read-only");
  require(source.includes(
    "cancel-in-progress: false",
  ), "releases must not cancel one another");
  const jobs = Object.fromEntries(
    [
      "version",
      "cli",
      "docker",
      "bundles",
      "images",
      "assemble",
      "verify-images",
      "publish",
    ].map((name) => [name, jobBlock(source, name)]),
  );
  for (const [name, needs] of Object.entries({
    cli: "version",
    docker: "version",
    bundles: "version",
    images: "[version, cli, bundles, docker]",
    assemble: "[version, cli, bundles, images]",
    "verify-images": "[version, assemble]",
    publish: "[version, assemble, verify-images]",
  })) {
    require(jobs[name].includes(
      `    needs: ${needs}\n`,
    ), `${name}: missing required producers`);
    require(!/^    if:/m.test(jobs[name]) ||
      (name === "publish" &&
        jobs[name].includes(
          "    if: needs.version.outputs.publish == 'true'\n",
        )), `${name}: unexpected job skip`);
  }
  require(jobs.cli.includes("uses: ./.github/workflows/cli.yml") &&
    jobs.cli.includes(
      "servers: true",
    ), "release must package all native clients and historical servers");
  require(jobs.docker.includes(
    "uses: ./.github/workflows/docker.yml",
  ) && jobs.docker.includes("full_compose: true"),
    "release must run full Compose candidate qualification");
  const version = jobs.version;
  for (const marker of [
    'test "$(git rev-parse HEAD)" = "$TRIGGER_SHA"',
    "INPUT_VERSION: ${{ inputs.version }}",
    'sh scripts/release-version.sh "$version"',
    '[ "$version" != "$crate" ]',
    "node scripts/require-release-ci.mjs",
    "if: steps.pick.outputs.publish == 'true'",
    "fetch-depth: 0",
    "actions: read",
  ])
    require(version.includes(
      marker,
    ), `release source/version boundary missing: ${marker}`);
  require(source.split("${{ inputs.version }}").length ===
    2, "dispatch version must enter only through an environment variable");
  for (const name of ["images", "assemble", "publish"])
    require(jobs[name].includes(
      "environment: ${{ needs.version.outputs.publish == 'true' && 'release' || 'release-dry-run' }}",
    ), `${name}: protected publication environment missing`);
  for (const name of ["images", "assemble"]) {
    require(jobs[name].includes(
      "      packages: write",
    ), `${name}: scoped registry permission missing`);
    const hub = stepBlock(jobs[name], "Log in to Docker Hub");
    for (const marker of [
      "if: needs.version.outputs.publish == 'true'",
      "registry: docker.io",
      "username: ${{ vars.DOCKERHUB_USERNAME }}",
      "password: ${{ secrets.DOCKERHUB_TOKEN }}",
    ])
      require(hub.includes(
        marker,
      ), `${name}: Docker Hub login boundary missing`);
  }
  require(jobs.images.includes("node scripts/publish-images.mjs candidate") &&
    jobs.images.includes("name: docker-candidate-${{ matrix.arch }}") &&
    !jobs.images.includes(
      "docker/build-push-action",
    ), "publisher must copy this run's tested OCI artifacts without a rebuild");
  for (const text of [source, shared.cli, shared.docker])
    require(!crossRunDownload.test(
      text,
    ), "release cannot download artifacts from another run or repository");
  const assembly = jobs.assemble;
  for (const marker of [
    'node scripts/release-registries.mjs assemble "$VERSION" "$SOURCE_SHA" "$PUBLISH"',
    "node scripts/release-registries.mjs package",
    'SYNVEDA_PACKAGE_CONSUMER_CANDIDATE: "1"',
    'node scripts/check-release-assets.mjs assets "$VERSION" "$GITHUB_SHA" "$PUBLISH" assembled',
    'pattern: "{binaries-*,bundles}"',
    "pattern: docker-checks-*",
    "Stage this run's native candidate qualification reports",
    "name: release-assets",
    "assets/synveda-client-*.zip",
    "assets/synveda-client-report-*.json",
    "assets/synveda-*.spdx.json",
    "assets/synveda-*.rust-sbom.json",
    "assets/release-candidate-*.json",
    "assets/release-local-images-*.json",
    "assets/release-docker-*.json",
    "assets/release-consumer-*.json",
    "assets/release-kubernetes-*.json",
  ])
    require(assembly.includes(marker), `assembly boundary missing: ${marker}`);
  const oci = stepBlock(assembly, "Publish and pull the OCI chart");
  for (const marker of [
    "if: needs.version.outputs.publish == 'true'",
    "helm registry login ghcr.io",
    "--password-stdin",
    'helm push "assets/synveda-$version.tgz"',
    "helm pull oci://ghcr.io/synveda/charts/synveda",
    'cmp "assets/synveda-$version.tgz" "pulled-chart/synveda-$version.tgz"',
  ])
    require(oci.includes(
      marker,
    ), "tag-only OCI chart publication/pull comparison missing");
  const verify = jobs["verify-images"];
  require(!/secrets\.|docker\/login-action|packages: write/.test(
    verify,
  ), "public verification must be anonymous and read-only");
  require(!/node scripts\/qualify-(?:release|kubernetes-release)\.mjs|helm\/kind-action/.test(
    verify,
  ), "public verification must not repeat full native candidate drills");
  for (const marker of [
    'mktemp -d "$RUNNER_TEMP/synveda-anonymous-docker.XXXXXX"',
    'echo "DOCKER_CONFIG=$directory" >> "$GITHUB_ENV"',
    "sha256sum --check SHA256SUMS",
    "node scripts/verify-release-images.mjs",
    '"assets/synveda-registry-images-$VERSION.json"',
    'cmp "assets/synveda-$VERSION.tgz" "anonymous-chart/synveda-$VERSION.tgz"',
    "name: release-verification-${{ matrix.arch }}",
  ])
    require(verify.includes(
      marker,
    ), `public artifact qualification missing: ${marker}`);
  for (const arch of ["amd64", "arm64"])
    for (const text of [verify, shared.docker])
      require(text.includes(
        `arch: ${arch}\n            platform: linux/${arch}`,
      ), `missing native ${arch} Docker runner`);
  const publish = jobs.publish;
  require(publish.includes("      contents: write") &&
    publish.includes("      id-token: write\n      attestations: write") &&
    !publish.includes("packages: write"), "final publisher permissions differ");
  for (const marker of [
    "pattern: release-verification-*",
    'node scripts/check-release-assets.mjs assets "$VERSION" "$GITHUB_SHA" true qualified',
    "subject-path: assets/SHA256SUMS",
    "uses: actions/attest@",
    '--repo "$GH_REPO" --signer-workflow "$GH_REPO/.github/workflows/release.yml"',
    '--source-ref "$GITHUB_REF" --source-digest "$SOURCE_SHA" --deny-self-hosted-runners',
    'node scripts/publish-release.mjs assets "$VERSION"',
  ])
    require(publish.includes(
      marker,
    ), `final publication boundary missing: ${marker}`);
  for (const text of [shared.cli, shared.docker])
    require(!/secrets\.|packages: write|contents: write|docker\/login-action|secrets: inherit/.test(
      text,
    ), "candidate validation must not receive publishing privileges");
  for (const target of cliTargets)
    require(shared.cli.includes(
      `target: ${target}\n`,
    ), `missing native client target: ${target}`);
  for (const marker of [
    "runs-on: macos-15 ",
    "macos-15-intel",
    "ubuntu-latest",
    "ubuntu-24.04-arm",
    "windows-2025",
    "windows-11-arm",
    "node scripts/package-client.mjs",
    "node scripts/check-client-package.mjs",
    "node scripts/windows-client-candidate.mjs",
    "--test credential_refresh",
    "node scripts/check-windows-state.mjs",
    "peer_witness_refuses_before_opening",
    "credentials::windows",
    "credentials::windows::config -- --include-ignored",
    "private_state::tests",
    "local_state::windows_tests",
    "spool::tests",
    "--test client_platform",
    "--bin synveda plugin::tests",
    "--bin synveda skill::tests",
    "--bin synveda skill_git::tests",
    "--test plugin_scope",
    "--test adapter_claude",
    "node scripts/download-syft.mjs",
    "node scripts/rust-archive-sbom.mjs client",
    "node scripts/rust-archive-sbom.mjs server",
    "synveda-*.spdx.json",
    "synveda-*.rust-sbom.json",
    "key: cli-auditable-0.7.6-${{ matrix.target }}",
  ])
    require(shared.cli.includes(
      marker,
    ), `native client coverage missing: ${marker}`);
  require((shared.cli.match(/^ +(?:\$\{\{ matrix\.builder \}\} )?cargo install cargo-auditable --version 0\.7\.6 --locked --root /gm) ?? []).length === 2,
    "native builds require the pinned private Cargo inventory tool on both OS families");
  for (const marker of ['--root "$RUNNER_TEMP/synveda-auditable"', '--root "$env:RUNNER_TEMP/synveda-auditable"'])
    require(shared.cli.includes(marker), "native build tooling must use private runner storage");
  require((shared.cli.match(/cargo auditable build --release --locked/g) ?? []).length === 3 &&
    !/cargo build --release/.test(shared.cli), "native CLI and server release builds must all embed Rust inventory");
  const binaries = jobBlock(shared.cli, "binaries");
  require((binaries.match(/^ {12}rust-target: \S+-linux-gnu\n {12}builder: scripts\/linux-client-builder\.sh$/gm) ?? []).length ===
    cliTargets.filter((target) => target.startsWith("linux-")).length, "every Linux client must link in the pinned Linux builder");
  require((binaries.match(/\$\{\{ matrix\.builder \}\} cargo auditable build --release --locked/g) ?? []).length === 2,
    "every Unix release build must run through its target's builder");
  require(productBuilder && linuxBuilder === productBuilder,
    "the Linux client builder must be the product image's pinned Rust builder");
  const linuxStart = stepBlock(binaries, "Start the packaged client on older Linux releases");
  require(linuxStart.includes("        if: runner.os == 'Linux'\n") && linuxStart.includes("run: scripts/check-linux-client-start.sh ") &&
    !/\|\|\s*true/.test(linuxStart), "both Linux clients must start on older Linux releases");
  for (const marker of ["node scripts/download-syft.mjs", "node scripts/rust-archive-sbom.mjs client"])
    require(shared.cli.split(marker).length === 3, `both native OS families must run ${marker}`);
  for (const [job, name] of [["binaries", "Inspect final archived Rust binaries"], ["windows-clients", "Inspect final archived Rust CLI"]]) {
    const block = stepBlock(jobBlock(shared.cli, job), name);
    require(!/^        if:/m.test(block) && !/\|\|\s*true|continue-on-error/.test(block), "native Rust archive inspection cannot be skipped or suppressed");
    for (const marker of ["node scripts/download-syft.mjs", "node scripts/rust-archive-sbom.mjs client"])
      require(block.includes(marker), `${job}: missing final Rust archive inspection`);
  }
  require(!/\|\|\s*true/.test(stepBlock(jobBlock(shared.cli, "binaries"), "Package")), "server stripping failures cannot be suppressed");
  const plan = [
    ["The product image", "deploy/compose/product/Dockerfile", "product", null],
    ["Postgres", "deploy/compose/postgres/Dockerfile", "postgres", "reference"],
    [
      "CloudNativePG PostgreSQL",
      "deploy/helm/postgres/Dockerfile",
      "cnpg-postgres",
      null,
    ],
    [
      "Bundled Keycloak",
      "deploy/compose/keycloak/Dockerfile",
      "keycloak",
      null,
    ],
    ["Reference proxy", "deploy/compose/proxy/Dockerfile", "proxy", null],
    [
      "Browser acceptance fixture",
      "deploy/compose/product/Dockerfile",
      "browser-acceptance",
      "browser-acceptance",
    ],
  ];
  require((shared.docker.match(/uses: docker\/build-push-action@/g) ?? [])
    .length === 6, "candidate must build exactly six images");
  for (const [name, file, archive, target] of plan) {
    const block = stepBlock(shared.docker, name);
    const inputs = Object.fromEntries(
      [...block.matchAll(/^          ([\w-]+): (.+)$/gm)].map(
        ([, key, value]) => [key, value],
      ),
    );
    for (const [key, value] of Object.entries({
      context: ".",
      file,
      outputs: `type=oci,dest=\${{ runner.temp }}/images/${archive}.tar`,
      platforms: "${{ matrix.platform }}",
      provenance: "mode=max",
      sbom: ["product", "browser-acceptance"].includes(archive) ? `generator=${sbomGenerator}` : "true",
      labels: "|",
    }))
      require(inputs[key] === value, `${name}: invalid ${key}`);
    require((inputs.target ?? null) === target, `${name}: wrong build target`);
    require((inputs["build-args"] ?? null) === (archive === "product" ? "SYNVEDA_BUILD_SOURCE_SHA=${{ github.sha }}" : null),
      `${name}: console source binding or build override differs`);
    require(inputs.tags === `localhost:5000/synveda/${archive}:\${{ inputs.version }}-\${{ matrix.arch }}`,
      `${name}: named OCI export is required for attestation subjects`);
    require(Object.keys(inputs).every((key) =>
      [
        "context",
        "file",
        "outputs",
        "platforms",
        "tags",
        "provenance",
        "sbom",
        "labels",
        "target",
        "cache-from",
        "cache-to",
        "build-args",
      ].includes(key),
    ), `${name}: unexpected build override`);
    require(!/^        if:/m.test(
      block,
    ), `${name}: native build may be skipped`);
    for (const marker of [
      "org.opencontainers.image.source=https://github.com/${{ github.repository }}",
      "org.opencontainers.image.revision=${{ github.sha }}",
      "org.opencontainers.image.version=${{ inputs.version }}",
    ])
      require(block.includes(marker), `${name}: source identity label missing`);
  }
  const consoleBundle = stepBlock(jobs.bundles, "The console bundle");
  for (const marker of [
    "SYNVEDA_BUILD_SOURCE_SHA: ${{ github.sha }}",
    'node scripts/check-console-package.mjs "synveda-console-$version.tar.gz" "$version" "$SYNVEDA_BUILD_SOURCE_SHA"',
  ]) require(consoleBundle.includes(marker), `console release inventory gate missing: ${marker}`);
  require(!/^        if:/m.test(consoleBundle) && !/\|\|\s*true/.test(consoleBundle), "console inventory gate cannot be skipped or suppressed");
  for (const marker of [
    "127.0.0.1:5000:5000",
    "node scripts/docker-candidate.mjs",
    "node scripts/qualify-release.mjs",
    "node scripts/qualify-release.mjs --consumer-candidate",
    "node scripts/qualify-kubernetes-release.mjs",
    "${{ runner.temp }}/images/candidate.json",
    "name: docker-candidate-${{ matrix.arch }}",
  ])
    require(shared.docker.includes(
      marker,
    ), `local Docker qualification missing: ${marker}`);
  require(shared.docker.includes("      full_compose:\n        type: boolean\n        required: true\n"),
    "Compose qualification choice must be explicit for every caller");
  const compose = stepBlock(shared.docker, "Test documented Compose installation and recovery");
  require(compose.includes("        if: inputs.full_compose\n") &&
    compose.includes("node scripts/qualify-release.mjs --consumer-candidate"),
    "both full Compose drills must run when the release caller requests them");
  require(!stepBlock(shared.docker, "Test Helm dependency combinations, install, upgrade and recovery").includes("        if:"),
    "Helm candidate qualification must run for every Docker workflow caller");
  return findings;
}
// The reviewed text of each step and job that decides what is published, pinned like an
// action reference. After reviewing a change to one, pin the digest its finding prints.
// The reviewed text of sdk-release.yml, comments and blank lines aside. Any edit needs review
// and the digest its finding prints; the rules below still hold through a reviewed edit.
const sdkReleaseSha256 = "d3bcfc397e1d909bcfd2dc6bee12d20d215167fc5c94a7a7f3e507b22842da21";
export const workflowDigest = (source) =>
  createHash("sha256").update(withoutInertComments(source).replace(/\n\s*\n/g, "\n")).digest("hex");
// A YAML key at `indent`, however it is quoted or spaced. Each call is a fresh global pattern.
const yamlKey = (indent, name) => new RegExp(`^ {${indent}}["']?${name}["']?\\s*:`, "gm");
// The rules every workflow with a registry identity keeps, whatever it publishes.
function publishWorkflow(source, { file, label, reviewedSha256, jobIds, publishJobs, environment, archiveJobs, archiveDirectory }) {
  const digest = workflowDigest(source);
  source = withoutInertComments(source);
  const findings = [];
  const require = (ok, message) => {
    if (!ok) findings.push(message);
  };
  require(digest === reviewedSha256, `${file} differs from its reviewed text (now sha256 ${digest})`);
  const topLevel = [...source.matchAll(/^([^\s#][^:]*):/gm)].map((match) => match[1]);
  require(topLevel.join() === "name,on,permissions,concurrency,jobs",
    `${label} set no workflow-level env, defaults or other keys the publish jobs would inherit`);
  const actualJobIds = [...source.slice(source.indexOf("\njobs:\n")).matchAll(/^ {2}([^\s:]+):/gm)].map((match) => match[1]);
  require(actualJobIds.join() === jobIds.join(), `${label} have exactly these jobs: ${jobIds.join(", ")}`);
  require(/^permissions:\n {2}contents: read\n(?! )/m.test(source) && source.includes("cancel-in-progress: false") &&
    !/continue-on-error|write-all|\|\|\s*(true|:)|BASH_ENV|shell:|skip-existing|attestations: false/.test(source) &&
    !yamlKey(4, "(env|defaults)").test(source),
    `${label} default to a read-only token, never cancel one another, and cannot mask failures or alter shells`);
  require(!crossRunDownload.test(source) && !yamlKey(10, "ref").test(source),
    `${label} check out the triggering commit and download only this run's artifacts`);
  const jobs = Object.fromEntries(jobIds.map((id) => [id, jobBlock(source, id)]));
  for (const marker of ["id-token: write", `environment: ${environment}\n`])
    require(source.split(marker).length === publishJobs.length + 1 && publishJobs.every((id) => jobs[id].includes(marker)),
      `only the publish jobs (${publishJobs.join(", ")}) get a registry identity and the ${environment} environment`);
  for (const id of archiveJobs) {
    require(jobs[id].includes("ARCHIVES: ${{ needs.candidate.outputs.archives }}") &&
      jobs[id].includes(`node scripts/verify-sdk-archives.mjs "$RUNNER_TEMP/${archiveDirectory}"`) &&
      !yamlKey(8, "if").test(jobs[id]) && (jobs[id].match(/^ +(?:- )?run:/gm) ?? []).length === 1,
      `${id}: verifies the downloaded archives against the build job's digests in its only shell step`);
  }
  return { source, findings, require, jobs };
}
// Only tagged jobs publish, and they publish the bytes the build job tested.
export function sdkReleaseWorkflowFindings(workflow, reviewedSha256 = sdkReleaseSha256) {
  const { source, findings, require, jobs: { candidate, handoff, npm, pypi } } = publishWorkflow(workflow, {
    file: "sdk-release.yml", label: "SDK releases", reviewedSha256, jobIds: ["candidate", "handoff", "npm", "pypi"],
    publishJobs: ["npm", "pypi"], environment: "sdk-release", archiveJobs: ["handoff", "npm", "pypi"], archiveDirectory: "sdk-archives",
  });
  const trigger = /^on:\n((?:[ \t].*\n|\n)*)/m.exec(source)?.[1].replace(/\n+/g, "\n");
  require(trigger === '  push:\n    tags: ["sdk-v*"]\n  workflow_dispatch:\n',
    "SDK releases start only from an sdk-v* tag or a manual dry run");
  require(!/secrets\.(?!GITHUB_TOKEN\b)|secrets\[/.test(source), "SDK releases use trusted publishing, not stored tokens");
  // The build and the handoff check run in manual and tagged runs alike.
  require(!yamlKey(4, "(if|needs)").test(candidate) && !yamlKey(4, "if").test(handoff) && handoff.includes("\n    needs: candidate\n"),
    "the build and handoff jobs must run in manual and tagged runs alike");
  const tag = stepBlock(candidate, "Refuse a tag that does not name a publishable SDK version");
  const ci = stepBlock(candidate, "Require full CI for the exact tagged commit");
  require([tag, ci].every((step) => step.includes("        if: github.event_name == 'push'\n")) &&
    tag.includes("if (m.private) throw") && tag.includes('if [ "$GITHUB_REF_NAME" != "sdk-v$version" ]; then') &&
    ci.includes("        run: node scripts/require-release-ci.mjs\n"),
    "a tag must name the npm version of a publishable manifest on a commit with full CI");
  const keep = stepBlock(candidate, "Build, install and test the archives, keeping the tested bytes");
  require(keep.includes("make sdk-check sdk-package-check") && keep.includes("SYNVEDA_SDK_ARCHIVE_DIR: ${{ runner.temp }}/sdk-archives") &&
    keep.includes("sha256sum --check --strict SHA256SUMS") && candidate.includes("archives: ${{ steps.keep.outputs.archives }}"),
    "the build job keeps the archives its package checks tested and reports their digests");
  for (const [id, job, needs] of [["npm", npm, "[candidate, handoff]"], ["pypi", pypi, "[candidate, npm]"]]) {
    require(/^ {4}if: github\.event_name == 'push'$/m.test(job) && (job.match(yamlKey(4, "if")) ?? []).length === 1 &&
      job.includes(`\n    needs: ${needs}\n`), `${id}: publishes only on a tag push, after ${needs}`);
  }
  require(npm.includes("sdk-v*-*) dist_tag=next ;;") && npm.includes('npm publish "./$1" --access public --tag "$dist_tag"'),
    "npm publishes the verified archive, with prereleases on the next dist-tag");
  require(pypi.includes("verify-sdk-archives.mjs \"$RUNNER_TEMP/sdk-archives\" dist ") && pypi.includes("packages-dir: dist/"),
    "PyPI publishes only the verified archives");
  return findings;
}
// The reviewed text of cli-npm-release.yml, pinned the same way.
const cliNpmReleaseSha256 = "5986f5ac961bb64198a7c9189b07b1355dd8a2cd9215be935f14465c15bf046f";
// Only a run at a release tag publishes, and it publishes the package the native runners installed.
export function cliNpmReleaseWorkflowFindings(workflow, reviewedSha256 = cliNpmReleaseSha256) {
  const { source, findings, require, jobs: { candidate, install, publish } } = publishWorkflow(workflow, {
    file: "cli-npm-release.yml", label: "CLI npm releases", reviewedSha256, jobIds: ["candidate", "install", "publish"],
    publishJobs: ["publish"], environment: "release", archiveJobs: ["install", "publish"], archiveDirectory: "npm-cli",
  });
  require(/^on:\n {2}workflow_dispatch:\n(?: {4}.*\n)+\n?permissions:\n/m.test(source), "CLI npm releases start only by hand");
  require(!/secrets[.[]/.test(source), "CLI npm releases use trusted publishing, not stored tokens");
  require(!yamlKey(8, "if").test(source), "CLI npm releases skip no step");
  require(source.split("${{ inputs.version }}").length === 2, "the rehearsal version enters only through an environment variable");
  const choose = stepBlock(candidate, "Choose the release and its source commit");
  for (const marker of ['test "$GITHUB_REF_NAME" = "v$version"', 'sh scripts/release-version.sh "$version"', 'test "$(git rev-parse HEAD)" = "$source_commit"'])
    require(choose.includes(marker), `CLI npm release identity check missing: ${marker}`);
  const verify = stepBlock(candidate, "Verify the published release's checksum inventory");
  for (const marker of ["\n          gh attestation verify SHA256SUMS --bundle SHA256SUMS.sigstore.json \\\n",
    "--signer-workflow synveda/synveda/.github/workflows/release.yml", '--source-ref "refs/tags/v$VERSION" --source-digest "$SOURCE_COMMIT" --deny-self-hosted-runners'])
    require(verify.includes(marker), `CLI npm release publisher check missing: ${marker}`);
  require(candidate.indexOf(verify) < candidate.indexOf('node scripts/package-npm-cli.mjs "$VERSION" "$SOURCE_COMMIT" "$RUNNER_TEMP/release/SHA256SUMS"'),
    "the package is built from the verified checksum inventory");
  require(install.includes("runner: [macos-15, macos-15-intel, ubuntu-latest, ubuntu-24.04-arm]"),
    "every supported platform must install and run the package");
  for (const line of ['npm install --global --prefix "$RUNNER_TEMP/prefix" "$RUNNER_TEMP/verified/synveda-cli-$VERSION.tgz"',
    "synveda=$RUNNER_TEMP/prefix/bin/synveda", 'test "$("$synveda" --version)" = "synveda $VERSION"', 'test "$("$synveda" --version 2>&1)" = "synveda $VERSION"'])
    require(install.includes(`\n          ${line}\n`), `the install job must run the package: ${line}`);
  require([install, publish].every((job) => job.includes('"$RUNNER_TEMP/npm-cli" "$RUNNER_TEMP/verified" .tgz')),
    "the install and publish jobs use only the package they verified");
  require(publish.includes("\n    needs: [candidate, install]\n") && publish.includes("\n    if: github.ref_type == 'tag'\n") &&
    (source.match(yamlKey(4, "if")) ?? []).length === 1, "only a tag publishes, after every install; no other job is conditional");
  require(publish.includes("*-*) dist_tag=next ;;") && publish.includes('npm publish "$RUNNER_TEMP/verified/synveda-cli-$VERSION.tgz" --access public --tag "$dist_tag"'),
    "npm publishes the verified package, with prereleases on the next dist-tag");
  return findings;
}
export function ciWorkflowFindings(source) {
  source = withoutInertComments(source);
  const errors = actionFindings(source);
  const result = jobBlock(source, "result");
  const expected = [
    "changes",
    "check",
    "licences",
    ...Object.keys(requiredJobs),
  ].sort();
  const actual = result
    .match(/^    needs: \[([^\]]+)\]/m)?.[1]
    .split(", ")
    .sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    errors.push("CI Result must depend on every required job");
  if (
    !result.includes("name: CI Result") ||
    !/^    if: always\(\)$/m.test(result) ||
    !result.includes("run: node scripts/ci-result.mjs") ||
    !/^ +CI_NEEDS: \$\{\{ toJSON\(needs\) \}\}$/m.test(result)
  )
    errors.push(
      "CI Result must run even after failure and inspect actual results",
    );
  if (
    !result.includes("    permissions:\n      contents: read\n      actions: read\n") ||
    !/^ +GH_TOKEN: \$\{\{ github\.token \}\}$/m.test(result) || /: write/.test(result)
  )
    errors.push("CI Result must read this run's CLI legs with a read-only token");
  for (const [name, stage] of Object.entries(requiredJobs))
    if (
      !jobBlock(source, name).includes(
        `if: needs.changes.outputs.${stage} == 'true'`,
      )
    )
      errors.push(`${name}: wrong change-selection dependency`);
  if (!jobBlock(source, "docker").includes("full_compose: false"))
    errors.push("main CI must reserve full Compose lifecycle for Release drills");
  const rust = jobBlock(source, "build-test");
  const install = stepBlock(rust, "Install pinned unused-dependency checker");
  const unused = stepBlock(rust, "Check unused dependencies");
  if (
    !/^ +cargo install cargo-machete --version 0\.9\.2 --locked /m.test(install) ||
    !/^        run: make check-unused-deps$/m.test(unused) ||
    /^        if:|continue-on-error|\|\|\s*true/m.test(unused)
  )
    errors.push("Rust CI must fail on unused dependencies with the pinned cargo-machete");
  const database = jobBlock(source, "database-acceptance");
  if (
    !database.includes("        run: bash scripts/db-test.sh\n") ||
    /SYNVEDA_DB_TEST_TASK|continue-on-error|\|\|\s*true/.test(database)
  )
    errors.push("database acceptance must run the full workspace gate and fail with it");
  if (
    !source.includes("  merge_group:") ||
    !source.includes("    branches: [main]") ||
    !source.includes(
      "cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
    )
  )
    errors.push("CI trigger/cancellation contract changed");
  const operations = jobBlock(source, "helm-operations");
  const starter = stepBlock(operations, "Source-built starter acceptance");
  const external = stepBlock(operations, "External TLS and OIDC negative acceptance");
  if (
    !starter.includes("run: demos/ops-2-helm-install.sh") ||
    !starter.includes('STARTER_MATRIX: "1"') ||
    !starter.includes('OPERATIONS: "1"') ||
    !starter.includes("PRODUCT_IMAGE: synveda/product:ops11") ||
    starter.includes("SKIP_BUILD") ||
    !external.includes("if: matrix.profile == 'external-external'") ||
    !external.includes("node scripts/verify-starter-image-reuse.mjs\n") ||
    !external.includes("POSTGRES_MODE: external") ||
    !external.includes('SKIP_BUILD: "1"') ||
    operations.indexOf(starter) >= operations.indexOf(external)
  )
    errors.push("external acceptance must verify and reuse this job's source-built images");
  const customer = stepBlock(operations, "Customer-operated PostgreSQL 14 through the DBA setup script");
  if (
    !customer.includes("if: matrix.profile == 'external-external'") ||
    !customer.includes("node scripts/verify-starter-image-reuse.mjs\n") ||
    !customer.includes("run: |\n") ||
    !customer.includes("demos/ops-2-helm-install.sh\n") ||
    !customer.includes('STARTER_MATRIX: "1"') ||
    !customer.includes("STARTER_CASE: external-external") ||
    !customer.includes('POSTGRES_MAJOR: "14"') ||
    !customer.includes('SKIP_BUILD: "1"') ||
    customer.includes("OPERATIONS") ||
    operations.indexOf(external) >= operations.indexOf(customer) ||
    !operations.includes("path: demos/evidence/ops11-external-postgres-14.json")
  )
    errors.push("the customer-operated PostgreSQL 14 Helm acceptance must reuse this job's images and retain its report");
  return errors;
}
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const sources = workflowSources();
  const errors = [
    ...releaseWorkflowFindings(sources.release, sources),
    ...ciWorkflowFindings(sources.ci),
    ...sdkReleaseWorkflowFindings(sources["sdk-release"]),
    ...cliNpmReleaseWorkflowFindings(sources["cli-npm-release"]),
  ];
  for (const file of readdirSync(
    new URL("../.github/workflows/", import.meta.url),
  ))
    if (file.endsWith(".yml"))
      errors.push(...actionFindings(read(`.github/workflows/${file}`)));
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else
    console.log(
      "Workflow coverage, action pins and publication boundaries agree.",
    );
}
