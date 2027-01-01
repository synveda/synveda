# CI and release guide

Decision record: [ADR-0108](adr/adr-0108-ci-gate-ownership-and-build-caching.md).
The refactor starts from clean commit `e3cb694e88710eb971d2e3676b82a82982924064`.
The pipeline refactor initially left product versions, lockfiles, generated APIs,
test baselines and published releases unchanged. The v0.4.1 release then
coordinated those versioned contracts; published v0.4.0 remains immutable.
CI, Release and Extended Tests are the entry points; Pages remains
independent. Only CLI and Docker share reusable jobs between CI and Release.

## Before / after coverage

| Existing job | Purpose | Current stage / job | Retained coverage |
| --- | --- | --- | --- |
| CI `layering` | Static contracts | Check; deployment Check | Dependencies, types/OpenAPI/client parity, docs, backlog/ADRs, adapters/security boundaries, corpora, benchmarks; chart checks move to deployment Check |
| CI `licences` | Rust dependency policy | Check — dependency policy | Same cargo-deny sources, advisories and licence policy |
| CI `rust` | Rust validation | Build and Test — Rust | Formatting, strict Clippy, unused normal dependencies (pinned cargo-machete), workspace unit tests (database cases skip there), genuine pgvector profiles **and** separate production-feature build; executable docs |
| CI `rust` | Admitted PostgreSQL majors | PostgreSQL compatibility — 14 … 18 | One matrix job per admitted major runs `SYNVEDA_DB_TEST_TASK=postgres-<major>`; every advertised major must pass for the CI Result gate and therefore for release |
| — | Workspace database acceptance | Database acceptance — workspace | The full `bash scripts/db-test.sh` gate on fresh exact-role clusters, after building the Claude Code hook its lifecycle suite drives: every workspace suite in required-database mode, then the serial privileged, drift and lifecycle phases. The ingest throughput acceptance case runs first, alone on the fresh volume, in an optimized build (the test-only `ingest-load` profile); its result is held until the rest has run. It fails if required mode would skip, a named security suite executed nothing or a serially ignored case never ran |
| CI `typescript` | JS/console/adapters | Build and Test — TypeScript | Same non-SDK tests, console build, plugin packaging, npm licences |
| CI `sdk-interop` ×2 | Source/installed SDKs | Test — SDKs ×2 | Node 22/Python 3.11 with real interop; Node 24/Python 3.14; hash-locked wheels. The LangGraph adapter's tests run on both, scanning SQLite and PostgreSQL checkpoints (a pinned PostgreSQL 17.11 service), and against a real gateway on the first |
| CI `claude-replay` | Captured native frames | Test — Claude replay | Same exact-role database and governed replay |
| CI `eval` | Deterministic quality/security | Test — deterministic evaluation | Same corpus, baselines and 400 security variants; reports on failure |
| CI `beta-demo` | Product walkthrough | Test — product walkthrough | Same PulseBoard database acceptance |
| CI `release-install` | Packaging/deployment contracts | Check — deployment and packaging | Same `check-deploy`; chart lint/render/locked dependencies and Kubernetes/OpenShift schemas |
| CI `kind` | CNPG installation | Helm — CNPG install and failover | Same live install, failover, RLS/PDP and OIDC assertions |
| CI `kind-operations` ×2 | Operations | Helm — operations ×2 | CNPG/packaged and external/external interruption, upgrade/recovery; external TLS/issuer negative cases; customer-operated PostgreSQL 14 through the DBA script, its refusals and enforced NetworkPolicy |
| CI `windows-client-boundary` ×2 | Native Windows boundary | CLI shared jobs | All native Clippy/storage/refresh/private-state tests; release-profile ZIP and installed-binary auth added |
| Release `binaries` ×4, `windows-clients` ×2 | Native packaging | CLI shared jobs in CI and Release | Linux/macOS/Windows x64 and ARM64, private Node checksums, packaged adapter/auth lifecycle; Release retains both historical server archives |
| Release `version` | Source/version choice | Check release source | Exact checkout/version plus successful full main CI for that exact commit before publishing |
| Release `bundles` | Frontend/plugin/chart | Build release bundles | Same locked console, plugin and chart packages; existing vendor validator remains advisory |
| Release `images` ×2 | Six native images, two registries | Docker candidate validation; Publish Docker candidates | Same Dockerfiles, targets, labels, SBOM/provenance; Release dispatch and tag runs add both full Compose lifecycle/recovery drills before tested OCI archives are copied to Docker Hub and GHCR |
| Release `assemble` | Indexes and asset inventory | Assemble release assets | Independently inspected registry digests, reference bundle/overlays, byte-identical OCI chart; all six client and both native candidate report sets mandatory |
| Release `verify-images` ×2 | Anonymous distribution | Test published Docker and Helm artifacts | Both registries, exact digest and executable smoke, anonymous chart comparison; full native candidate reports were retained earlier in the same run |
| Release `publish` | Attest and announce | Publish verified release | Exact-source attestation and checksum inventory; draft stays unpublished until all 55 assets upload successfully |
| Eval `eval`, `retrieval`, `security` | Scheduled deeper evaluation | Extended Tests (same `eval.yml`) | Same nightly deterministic, real TEI retrieval and 10,000-variant security gates |
| Pages `build` ×2, `deploy` | Website | Pages unchanged | Native amd64/arm64 site/brand/docs checks; main-only deployment |
| — | SDK publication | SDK release (`sdk-release.yml`) | Builds and tests the archives once and keeps the tested bytes; an `sdk-v*` tag publishes them to npm, then PyPI. See [Release a candidate](../sdks/MAINTAINING.md#release-a-candidate) |
| — | CLI on npm | CLI npm release (`cli-npm-release.yml`) | Run by hand at a published release tag: packs `@synveda/cli` from the verified checksum inventory, installs and runs it on four native runners, then publishes it. See [Publish the CLI to npm](RELEASING.md#publish-the-cli-to-npm) |

**Verified duplication removed:** chart lint/render ran in `layering` and both
operations jobs; it now runs once in deployment Check. CI and Release now share
the actual CLI job definitions. Docker publication reuses its own run's tested
OCI files. The old dry run built images but skipped executable installation;
the new dry run tests local candidates and never labels them public evidence.

**Suspected duplication retained:** Kind builds overlap Docker candidate builds,
but CNPG failover and TLS/issuer negatives are distinct from bundled PostgreSQL
qualification. Rust tests enable features absent from the production build;
source and installed SDK checks differ. Those checks remain. Cache compatibility
across these jobs has not been demonstrated.

## Selection and the required gate

CI runs on PRs, main pushes, manual dispatch and `merge_group`. Feature-branch
pushes do not create duplicate CI runs. Only superseded PR runs are cancelled.
Main, manual and merge-group runs select everything, including both native
Docker candidate jobs. They build and smoke exact images and qualify four Helm
dependency modes. The full reference and plain Compose lifecycle/recovery
drills run in the nonpublishing Release dispatch and tagged Release workflow on
both architectures; an operator runs that dispatch successfully before tagging.
PR selection uses the full Git merge-base diff,
including both sides of renames/deletions; failed comparison, an empty diff or
any unknown/shared input selects every PR-eligible stage. Native candidate
qualification is deferred until main CI; the full local Compose ceremony is a
release gate. PRs still run static deployment checks and live Helm installation,
upgrade and recovery tests. A Docker candidate problem can therefore first
appear after merge; exact-source main CI and its subsequent Release drill both
block tagging until they pass. This split is recorded in
[ADR-0108](adr/adr-0108-ci-gate-ownership-and-build-caching.md#amendment-qualify-the-full-local-compose-lifecycle-at-release-time-2026-09-24).

The small allowlist in [ci-select.mjs](../scripts/ci-select.mjs) skips expensive
jobs only for identified prose; website changes still select TypeScript and
Pages; console/assets select Rust, TypeScript, deployment and Helm on PRs.
Those paths also select Docker on main, merge-group and manual CI runs.
Check and dependency policy always run. CI Result requires their success and
every selected job's success, including Database acceptance whenever Rust is
selected. Missing outputs, cancellation, failure, unexpected
skips or a changed dependency inventory fail the gate. While hosted macOS
runners are scarce, CI Result tolerates CLI `darwin-arm64` and
`darwin-x86_64` legs that GitHub never started (cancelled with no runner or
steps, which GitHub reports to CI Result as `abandoned`) if every other CLI
leg passed and no earlier attempt of a darwin leg ran and failed. CI Result
then prints a warning naming the excused legs, and Release still requires
every job of the main-push run.

Caches are optional: lockfiles remain required; cache hits never skip tests.
Rust/Kind/candidate build caches are saved only by main pushes. Candidate jobs
reclaim their dedicated builder layers after OCI export, before native smoke and
Helm qualification; Release runs then perform the full Compose drills.
Keep production
build and tests on one runner; do not transfer incompatible Cargo build trees.
The external Helm job verifies the image IDs recorded by its successful
source-built starter step, then reuses those three local images in a fresh
external-provider Kind fixture. The second fixture still runs all TLS, issuer,
audience, upgrade and audit checks. On the earlier full-main run, rebuilding
the product image in that second fixture took 10m53s; compare hosted runs
before claiming a wall-clock saving from reuse.

## Running and releasing

```sh
make check-fast check-deps check-ci
actionlint -shellcheck=  # actionlint 1.7.7; YAML/expressions, ShellCheck separate
make check-deploy chart-lint
KUBECONFORM=/path/to/kubeconform make chart-schema  # v0.7.0
cargo fmt --all --check
SQLX_OFFLINE=true cargo clippy -p synveda-cli --all-targets --locked -- -D warnings
SQLX_OFFLINE=true cargo test -p synveda-cli --locked --test credential_refresh --test client_platform
```

Release dispatch on a chosen ref is a **nonpublishing** packaging drill. Its
optional version must equal the workspace version. Both native Docker jobs
build six OCI archives, import them into a loopback registry, test immutable
digests and run the documented Compose and four-mode Helm install/upgrade/recovery
commands. All six native client packages must pass. Public registry inventories
are synthetic in dispatch; public pulls, registry writes, signing and release
creation do not run. Full deployment drills require fresh disposable hosts.

A `v*` tag must match the workspace version and identify an ancestor of main
with a successful **main-push CI run for that exact SHA**, including CI Result
and no skipped jobs. Wait for that CI run before tagging. Publication downloads
only artifacts produced in the same release run; no PR/cross-run artifact is
promoted. Registry jobs copy hash-checked OCI files, then assemble both platforms.
Fresh runners retain anonymous distribution checks. All 53 payloads enter the
attested SHA256SUMS; the inventory and its attestation make 55 public assets.
That includes 20 native Rust SPDX/inventory sidecars; coverage limits remain
explicit in the [consumer installation record](backlog/OPS-12.md).
Upload failure leaves a draft. `verified-release-assets` retains the signed set
for 30 days; candidate OCI files retain seven days and diagnostic reports 14.
Follow [RELEASING](RELEASING.md) for reviewed recovery and immutable-tag rules.
An `sdk-v*` tag releases the SDKs instead; see
[Release a candidate](../sdks/MAINTAINING.md#release-a-candidate).

## Controlled evaluation v0.4.14

The [controlled evaluation v0.4.14 release](https://github.com/synveda/synveda/releases/tag/v0.4.14)
uses exact source `cfe16b420b63e93db12173b4cad815d96c79a950`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/52989578966),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/52997996134),
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/53015948521)
and [npm publication](https://github.com/synveda/synveda/actions/runs/53080040041)
each passed on their first attempt. [RELEASING](RELEASING.md#controlled-evaluation-v0414)
records the assets and verification. The
[v0.4.14 record](../demos/evidence/ops12-0414-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.13

The [controlled evaluation v0.4.13 release](https://github.com/synveda/synveda/releases/tag/v0.4.13)
uses exact source `1d21225ba8d3a287b2a4730b56a55566c5fbb024`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/47694248646),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/47694269341)
and owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/47711026777)
each passed on their first attempt; the bounded draft lookup needed no
recovery. [RELEASING](RELEASING.md#controlled-evaluation-v0413) records the
assets and verification. The
[v0.4.13 record](../demos/evidence/ops12-0413-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.12

The [controlled evaluation v0.4.12 release](https://github.com/synveda/synveda/releases/tag/v0.4.12)
uses exact source `9223f597e08f2bd82a51dea575d5f88854cfc560`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/45802976818) and
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/45803007954)
each passed on their first attempt. The owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/45821967893)
uploaded all 55 assets to a draft on its first attempt, then failed while
listing releases to find that draft. As for v0.4.3, the draft was verified
against the run's signed inventory and promoted by ID; the run remains failed.
[RELEASING](RELEASING.md#controlled-evaluation-v0412) records the recovery,
assets and verification. The
[v0.4.12 record](../demos/evidence/ops12-0412-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.11

The [controlled evaluation v0.4.11 release](https://github.com/synveda/synveda/releases/tag/v0.4.11)
uses exact source `90e89eb61771ca2c916c657691d6aee141f44158`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/45275077901),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/45275144293) and
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/45299282714)
each passed on their first attempt.
[RELEASING](RELEASING.md#controlled-evaluation-v0411) records its assets and
verification. The
[v0.4.11 record](../demos/evidence/ops12-0411-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.10

The [controlled evaluation v0.4.10 release](https://github.com/synveda/synveda/releases/tag/v0.4.10)
uses exact source `1887deb687e919c0d938e2a9d27d319c10ae174a`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/44506455790),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/44506546568) and
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/44527093105)
each passed on their first attempt.
[RELEASING](RELEASING.md#controlled-evaluation-v0410) records its assets and
verification. The
[v0.4.10 record](../demos/evidence/ops12-0410-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.9

The [controlled evaluation v0.4.9 release](https://github.com/synveda/synveda/releases/tag/v0.4.9)
uses exact source `4f692bda0e9f4a347ee05ba812b8a9c8d60aeeaa`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/43460987560)
and [nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/43461003766)
each passed on their third attempt. GitHub found no macOS arm64 runner for
their `darwin-arm64` jobs, which were cancelled before starting, and only the
failed jobs were rerun on the same commit. The owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/43490037334)
passed on its first attempt.
[RELEASING](RELEASING.md#controlled-evaluation-v049) records its assets and
verification. The
[v0.4.9 record](../demos/evidence/ops12-049-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.8

The [controlled evaluation v0.4.8 release](https://github.com/synveda/synveda/releases/tag/v0.4.8)
uses exact source `5715df5f65789f66ba8010ad7a8b549673542e24`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/41712273987)
passed on its second attempt, after one PostgreSQL 16 test failed on the
first; the
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/41712409910) and
[tagged publication](https://github.com/synveda/synveda/actions/runs/41733794308) passed
on their first attempts.
[RELEASING](RELEASING.md#controlled-evaluation-v048) records its assets,
verification and the rerun. The
[v0.4.8 record](../demos/evidence/ops12-048-controlled-release.json) retains
its run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.7

The [controlled evaluation v0.4.7 release](https://github.com/synveda/synveda/releases/tag/v0.4.7)
uses exact source `42308fd6ccefed16b7fdab7147bb698d0bf4e0c4`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/39930890919),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/39931020750) and
[tagged publication](https://github.com/synveda/synveda/actions/runs/39949874241) passed.
[RELEASING](RELEASING.md#controlled-evaluation-v047) records its assets,
verification and the v0.4.6 runs. The
[v0.4.7](../demos/evidence/ops12-047-controlled-release.json) and
[v0.4.6](../demos/evidence/ops12-046-controlled-release.json) records retain
their run IDs and attempts, hashes and chart bytes.

## Controlled evaluation v0.4.5

The [controlled evaluation v0.4.5 release](https://github.com/synveda/synveda/releases/tag/v0.4.5)
uses exact source `5c450bffdb7b61ff5a76eb3f18a213b4253fa7ed`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/38138717332),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/38138846401) and
[tagged publication](https://github.com/synveda/synveda/actions/runs/38148387737) passed. The release contains 55 public files and a
signed checksum inventory covering 53 payloads. Qualification covers all six
native client reports and Rust sidecars, both native OCI/Compose/consumer
recovery sets, all four Helm ownership modes per architecture and anonymous
two-registry/image/chart verification. The [retained record](../demos/evidence/ops12-045-controlled-release.json)
binds source, run IDs, inventory/report hashes and published chart bytes.
All 55 public files were independently downloaded and checked against GitHub's
asset digests; the checksum inventory's workflow attestation was verified for
the exact tag and source. Published chart bytes match the same-source dry run.
These gates do not establish production readiness, OS signing, complete
third-party coverage, a published N-1 upgrade or native vendor/model use.
Three unfamiliar engineers' guide-only trials remain pending in the [Kubernetes release record](backlog/OPS-11.md).
The [v0.4.4 record](../demos/evidence/ops12-044-controlled-release.json) retains
the previous immutable release's evidence.

## Evidence and remaining qualification

Read-only Actions inspection on 2026-09-22 found no merge queue or required status
checks. On 2026-09-23 the active `main` ruleset gained `CI Result` as its required
GitHub Actions check. There is still no merge queue.

| Before evidence | Observed duration / result |
| --- | --- |
| [CI 35655475135](https://github.com/synveda/synveda/actions/runs/35655475135), starting SHA | 30m01s overall; external operations 29m56s, Windows ARM64 25m47s, CNPG 17m23s, Rust 6m54s |
| [Release 35525132082](https://github.com/synveda/synveda/actions/runs/35525132082), older published SHA | 72m56s; upload-only failure, native installation verification passed (64m40s / 65m45s) |
| [Dry run 35522831120](https://github.com/synveda/synveda/actions/runs/35522831120), older workflow | 19m16s; native image builds 18m12s / 15m54s, verification jobs 11s because installation was skipped |

Local refactor evidence: actionlint and workflow mutation checks; representative
prose/console/website/shared/unknown/rename/deletion/350+ path selections; an
actual intentionally failing required test makes CI Result exit 1; release
source, missing-platform, changed-archive, failed-report and partial-upload
refusal tests. A disposable ARM64 OCI transport fixture retained its image and
BuildKit attestation descriptor through two digest-preserving registry copies
and a native Docker pull. This checks transport, not full product installation.
The macOS ARM64 candidate archive passed restricted-PATH install,
repeat installation, adapter replay and seven auth/platform process tests against
the installed binary. It used a debug CLI and a dirty checkout, so it is local
test evidence, not releasable provenance.

`make check-fast check-deps check-ci` and the complete
`make check-deploy chart-lint` run passed after updating the image-discovery
and release-note checks to follow their new files. HTTP fixtures ran with
loopback access. All pinned Kubernetes/OpenShift schema renders passed.
Formatting, strict CLI Clippy and the focused native Rust tests also passed.

The first hosted [PR CI run](https://github.com/synveda/synveda/actions/runs/35827387823)
and [nonpublishing Release run](https://github.com/synveda/synveda/actions/runs/35827409973)
on `34355d7` exercised the new jobs. macOS and Windows client packages and the
ARM64 Docker/Helm candidate passed. Linux x64/ARM64 packaging refused Cargo's
hard-linked executable input; the workflow now packages a detached copy without
relaxing that check. AMD64 Docker reached Compose installation, where bundled
Keycloak realm convergence became unhealthy; bounded, redacted diagnostics were
added before exact-project cleanup. CI Result failed and Release's downstream
publication jobs skipped as designed.

The second hosted attempt on `3a4da43` passed Linux archive packaging but
found that the restricted installer test PATH omitted `gzip`, which GNU tar
invokes for `.tar.gz`. That standard decompressor is now included while system
Node, Docker and build tools remain excluded. The third
[PR CI run](https://github.com/synveda/synveda/actions/runs/35840850084)
passed both Linux client archive checks but again reached an unhealthy AMD64
realm gate after roughly ten minutes. At failure, generation capture and the
Keycloak management network probe both passed; the supervisor had no logs.
The evaluation healthcheck's five-minute start period plus retries ended around
the old 600-second launcher limit. The launcher and derived plain-Compose
candidate now use a 900-second wait; their evaluation healthcheck remains in
`starting` through that bound. This extends time for CPU-constrained first-run
identity reconciliation without changing the complete generation readiness
gate. The documented direct-Compose and recovery commands use the same bound.
The fixture retains bounded process-name diagnostics if it still fails.

The final [PR CI run](https://github.com/synveda/synveda/actions/runs/35844879556)
on `47fb126` passed **CI Result**, all six native CLI packages, both Docker
Compose and four-mode Helm candidates, Rust, TypeScript, SDKs, replay, evaluation,
walkthrough and deployment checks. It ran 09:46–11:53 UTC (2h07m). PR artifacts
were built from GitHub's synthetic merge commit and cannot be released. The
[nonpublishing Release dispatch](https://github.com/synveda/synveda/actions/runs/35845344195)
on the exact clean source commit `47fb1262d616cb417774ff9d9cc988a535e48b39`
also passed all six packages and both Docker/Helm candidate jobs (09:50–12:18
UTC, 2h27m). Each native candidate report records seven launcher Compose checks,
20 plain-consumer/recovery checks and all four Helm modes. The dry-run
`release-assets` artifact contains 21 payloads plus `SHA256SUMS`; all 21
checksums were verified after download. Its registry inventory explicitly says
`published: false`. The native candidate and public-distribution reports and
checksum attestation only exist on a successful tagged publication path; that
path at that checkpoint required all 35 assets before making the draft stable.
The v0.4.5 inventory above includes the subsequent native Rust sidecars.

The final PR ARM64 fresh launcher took 577s, and AMD64 took 769s; the exact-source
Release dry run took 588s and 769s respectively. An older published run's
fresh launcher took 574s and 538s. Runner load, source and candidate scope
differ, so these data do not establish a performance saving. The prior 19-minute
dry run skipped installation; it is not comparable with the new 2h27m full
candidate drill. No cold-cache, fork-PR or real registry-write performance
claim is made. Local retained evaluation volumes were untouched.

The v0.4.1 follow-up merged as `d74e75b8991f22d8f4dd07034b3cd91db1ffb867`.
Its [full main-push CI](https://github.com/synveda/synveda/actions/runs/35884349132)
passed every required job, including both native Docker/Helm candidates and
`CI Result`. Its [nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/35884456435)
passed all six CLI archives and both native Docker/Helm candidates; only the
publishing job was intentionally skipped. [PR #55 CI](https://github.com/synveda/synveda/actions/runs/35875955340)
passed with the heavy Docker jobs deliberately skipped on a PR. The tagged
[v0.4.1 Release run](https://github.com/synveda/synveda/actions/runs/35900269117)
used that exact source SHA. Both native published-image jobs failed in the
anonymous pull step. The linked ARM64 job reported a failure at its first
Docker Hub `product` pull: the verifier required the full `docker.io/`
prefix in local `RepoDigests`, while Docker reports its familiar Hub name
without that prefix. The final publish job was skipped, so v0.4.1 has no
attested inventory or public GitHub Release assets. The release regression
fixture now reproduces the mismatch and checks that a wrong digest or repository
still fails. A tag rerun would use the original verifier and encounter already
populated write-once image tags. Retain those candidates. The owner selected
v0.4.3 from main; it passed full exact-source CI and a nonpublishing drill
before tagging.
v0.4.0 retains its earlier public installation contract.

The [v0.4.2 Release run](https://github.com/synveda/synveda/actions/runs/35987467297)
passed both anonymous native image pulls and executable checks after its full
candidate jobs passed. The public verifier repeated two full Compose recovery
drills and four Helm modes serially on each runner; both jobs reached their
90-minute limit before reports were uploaded. The final signed inventory and
GitHub Release were skipped. ADR-0108 now keeps those full drills in the native
candidate jobs and retains their reports with the candidate image identity.
Fresh public jobs check both registries and the OCI chart without replaying the
deployment. The v0.4.2 tag, images and chart remain immutable.

The v0.4.3 source `2acc66f02625727b2ccdfe223358468bf10eef85` passed
[full main CI](https://github.com/synveda/synveda/actions/runs/36048573688) with
`CI Result` success and the
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/36048616477).
The latter completed six native CLI packages, both native Compose and Helm
candidate gates, and same-run asset assembly in 2h01m. Its publish job was
intentionally skipped. The
[v0.4.3 tagged run](https://github.com/synveda/synveda/actions/runs/36062182772)
passed the same native candidates, copied the exact images to Docker Hub and
GHCR, assembled the OCI chart and assets, and passed both anonymous public
image/chart verifiers. The final job attested `SHA256SUMS` and uploaded all 35
assets to a draft, then failed because GitHub returned 404 for a draft lookup
through `/releases/tags/v0.4.3`. The exact draft `396162642` was recovered by
ID after verifying the signer, tag, source commit, all expected names and every
server-computed asset digest against the signed inventory. The
[v0.4.3 release](https://github.com/synveda/synveda/releases/tag/v0.4.3) and
inventory are anonymously accessible. The tagged workflow remains failed at
the post-upload lookup; [PR #63](https://github.com/synveda/synveda/pull/63)
corrects future draft lookup and promotion by ID. No v0.4.3 image, chart or
tag was rebuilt or moved during recovery.

The last full [refactor PR run](https://github.com/synveda/synveda/actions/runs/35860525470)
took 2h12m24s. The [lightweight PR #55 run](https://github.com/synveda/synveda/actions/runs/35875955340)
took 1h07m21s with native Docker deliberately skipped. The exact-source
[main run](https://github.com/synveda/synveda/actions/runs/35884349132)
still ran Docker and took 2h15m18s; the nonpublishing Release drill took
2h04m56s. These are observed wall times on different commits and runners,
not a controlled speedup measurement.

## Roadmap source qualification (2026-09-30)

Clean source `f433eb1719bc58b5f36b0516bedf71e886d23185` passed all 23 jobs in
[full CI](https://github.com/synveda/synveda/actions/runs/36765529532), including
all six native client targets and both native four-mode image/Helm matrices.
The same-source [nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36765540733)
completed successfully with fifteen jobs passed and final publication skipped.
Both native architectures passed full launcher and plain-Compose recovery,
four ownership modes, day-two operations and local browser acceptance.
[Retained evidence](../demos/evidence/ops12-source-qualification.json) records
independent verification of the original checksum inventory and all 31 same-run
payloads, all six native reports and both deployment report sets. No report is
borrowed from an earlier source or run. This is a `publish=false` qualification;
registry copying and anonymous public-pull steps did not run.

Native archive reports require exact source, target, archive and private-Node
identity, installation/authentication checks and first-party notice carriage.
ADR-0135 additionally requires the checksum-pinned Node executable, complete
platform-specific upstream licence and the complete supplementary notices pinned
for that Node version, including reviewed V8 helpers.
Native jobs check Node's reported dependency versions and reviewed linkage flags;
assembly independently reads those actual archive members and the embedded
manifest, refusing coherent report/content substitutions. The inventory remains
in `client.json` and the existing native report, inside the 51-payload plan.
Plugin packaging now copies only the existing runtime module list. The extracted
archive check compares complete notices and original module bytes, refuses test,
mock/driver, declaration/map and filesystem-metadata members, and launches the
Claude hook before adding private test helpers. The same configuration and
Codex/Copilot lifecycle replays remain required. Native clients consume this
plugin payload without a separate filtering path.
Windows additionally exercises the actual download cleanup helper with a
synchronously acquired exclusive handle released by a native thread, persistent
sharing-lock exhaustion and immediate non-sharing refusal. Cleanup retries only
sharing/lock codes 32 and 33, at most twenty attempts with nineteen 250-ms pauses.
Installation locks and retained state remain separately protected.

Image qualification requires readable source-matching notices and native
runtime probes. ADR-0135 also checks the product's actual Node executable and
seven complete notice files in a stopped, immutable image before running its
isolated native metadata command. Existing local and both-registry reports
retain the pinned dependency/notice inventory; assembly independently checks
its reviewed platform, executable, notice and dependency values. Console
byte/source binding and the original 51-payload inventory remain required.
ADR-0136 also derives installed Debian identities, supporting complete notices,
package database and reviewed native-library hashes/owners from the original
product SPDX. Independent stopped-image reads compare the database identities,
full raw bytes and native ELF target before product execution. File count,
per-file size, total copied bytes and the 180-second inspection deadline are
bounded; failed inspection or owned cleanup cannot retain passing evidence.
Existing local and both-registry reports carry the observed sizes and hashes;
assembly compares them to the native-image-bound candidate inventory. This
extends existing reports without changing the 51-payload inventory or claiming
complete native/third-party coverage.
Helm operations compare the complete three-row migration ledger
before and after concurrent reruns. The outage observer requires gateway-loopback
readiness 503 and liveness 200, then public recovery. Retained reinstall requires
three stateless routes to recover within 60 seconds before single-execution
login/authority assertions; only named transient transport errors and HTTP
502/503/504 retry. The local-evaluation case requires the exact runtime-role
epoch-preflight refusal, correct reapply and browser login/logout. These gates
qualify declared source candidates; they do not establish anonymous public
installation, real client/issuer acceptance, disaster recovery or production
readiness. The [consumer installation record](backlog/OPS-12.md) owns the run evidence and remaining work.

The subsequent ADR-0133 source increment adds embedded Rust inventory and
actual OCI subject/hash/content gates for product/browser candidates. Local ARM
exports and ordinary-binary refusals pass; clean hosted evidence for the changed
source is required separately from the `f433eb17` checkpoint above. Native archive
and non-Rust coverage remain open. The [consumer installation record](backlog/OPS-12.md) records the boundary.

The following native archive source slice uses private pinned Cargo/Syft tools
and a distinct build cache key. Each final Rust binary is scanned separately;
server stripping failures are fatal. CI retains SPDX bytes and archive-bound
reports, and release assembly reads their Cargo content and hashes before
including all 20 sidecars in the checksum/publisher inventory. Eight focused
archive tests and publication refusals pass locally, with real macOS ARM
client/server and private client-execution evidence. All six clean native hosted
targets remain required for this changed source. The preceding OCI runs do not
supply its native archive qualification.

ADR-0134 inventories the console during its existing Vite build with pinned
build-only `rollup-plugin-sbom` 4.0.0. The generated CycloneDX 1.6 file, full
third-party notices and closed file inventory stay inside the console archive
and product image. Independent build checks require the positively rendered
React/React DOM/scheduler versions and complete MIT bytes, known Vite helpers
with its full upstream notice, and the source Inter font/OFL. Release preparation
and assembly rehash the actual regular archive members and compare source input
bindings; the closed 51-payload plan is unchanged. A normal local build can have
no release source and remains refused by assembly. To inspect a candidate:

```sh
node scripts/check-console-package.mjs CONSOLE_ARCHIVE VERSION SOURCE_SHA
```

`console/dependency-policy.json` pins reviewed package/notice coverage; a lockfile
or helper change must pass that review rather than silently adding missing
content. The plugin's optional Rolldown auto-registration warns on this
Vite/Rollup build; the required Vite, Rollup and SBOM-tool entries are validated.
The native image verifier also creates a stopped container from the inspected
immutable product image ID and reads its fixed console directory through Docker's
bounded TAR stream. It reuses the archive path/type/duplicate/size refusals and
complete content/source validator, starts no candidate code, and removes only
its own container and temporary stream. Cleanup failure refuses passing evidence.
The archive and image reports include the inventory's SHA-256, binding all output
bytes. Assembly requires equal console evidence for both local native image
reports; published qualification requires it at both registries and architectures.
Equal source/SBOM/notice fields cannot substitute for the output inventory hash.

Local macOS ARM and native Linux ARM file sets match; an actual Linux ARM product
image matches the independently built archive. Both stale and coherently changed
image-content controls refuse qualification. These dirty source candidates do
not establish clean hosted qualification or broader non-Rust coverage.

## Manual owner settings

1. **CI Result** (GitHub Actions) is now required in the active main ruleset.
   The rule currently uses loose status checks: branches need not be up to date
   before merging. An owner may require branches up to date or deliberately
   enable merge queue; `merge_group` already selects all stages. Do not require
   individual matrix job names.
2. Repository variables: `DOCKERHUB_NAMESPACE` (owned namespace) and
   `DOCKERHUB_USERNAME` (publisher). Both variables were configured on
   2026-09-23. Create or verify the six public Docker Hub repositories named in
   [RELEASING](RELEASING.md#owner-setup). Follow the exact
   [Docker Hub token setup](RELEASING.md#docker-hub-token-setup) for an expiring
   read/write token without delete permission and the correct publisher username.
3. Environment **release** has an owner reviewer, a `v*` deployment tag rule and
   the **DOCKERHUB_TOKEN** secret. An active Git tag ruleset blocks updates and
   deletion of `v*` tags without bypass. A separate creation-only `v*` ruleset
   now restricts new tags with administrator-role bypass for the release
   operator; both rulesets were verified on 2026-09-24.
   **release-dry-run** needs no secrets or approval and passed on the exact
   v0.4.3 source commit.
4. Give this repository's Actions token write access to the six GHCR packages
   and `ghcr.io/synveda/charts/synveda`; make all public for anonymous verification.
   Permit pinned Actions and workflow-scoped `packages: write`, `contents: write`,
   `id-token: write` and `attestations: write`. Approve the documented GitHub OIDC
   publisher identity; no signing key or PAT is needed for GitHub publication.
5. Keep Linux ARM64, macOS Intel/ARM64 and Windows x64/ARM64 hosted runners
   available. A disabled/unavailable runner blocks its required platform; never
   change it to an allowed failure. Source installers now enforce publisher
   verification under ADR-0132; the recorded source drill passed its native
   fixture gates. Every changed release source requires new qualification. Archive
   reports require licence/notice carriage, and native image reports require
   source-matching notice hashes. OS signing, notarization, complete third-party
   notice/SBOM review and real client issuer/harness gaps remain open consumer installation work.

6. **SDK publication** is set up. Environment **sdk-release** has an owner reviewer, an
   `sdk-v*` deployment tag rule and no secrets. Two `sdk-v*` tag rulesets mirror item 3's `v*`
   pair. Both registries trust repository `synveda/synveda`, workflow `sdk-release.yml` and
   environment `sdk-release`. All were configured on 2026-12-06, and `sdk-v0.1.0-rc.1` published
   through them that day.
   - npm keeps the trusted publisher in package settings, so the `@synveda` scope owner first
     published a placeholder by hand, as
     [ADR-0166](adr/adr-0166-sdk-releases-through-trusted-publishing.md) allows. The owner
     ticked `npm publish` under **Allowed actions**: the workflow publishes directly, and
     publishers created after 3 September 2026 otherwise allow only `npm stage publish`.
   - PyPI's publisher began as a pending publisher, which created the project on first upload.

   The people and decisions this needs are listed in the
   [SDK backlog entry](backlog/ADPT-4.md#release-decision-proposal).

The [native CLI asset table](RELEASING.md#native-cli-release-artifacts) names
every required public package. The v0.4.3 release includes all six client-only
archives, their native reports and the authenticated checksum inventory. The
earlier v0.4.0 release has none of those assets.
