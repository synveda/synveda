#!/usr/bin/env node
// Exercise an installed archive, without resolving the SDK from source.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = join(root, "sdks/typescript");
const metadata = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
const api = JSON.parse(readFileSync(join(root, "docs/api/openapi.json"), "utf8"));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), "synveda-sdk-npm-")));
const env = { ...process.env, npm_config_cache: join(scratch, "npm-cache"),
  npm_config_offline: "true", npm_config_loglevel: "silent", npm_config_ignore_scripts: "false" };
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
function run(command, args, cwd) {
  return execFileSync(command, args, { cwd, env, encoding: "utf8", timeout: 120_000, maxBuffer: 8 * 1024 * 1024 });
}

try {
  const builds = [];
  for (const name of ["first", "second"]) {
    const stage = join(scratch, name);
    mkdirSync(stage);
    for (const file of ["package.json", "tsconfig.json", "src", "README.md", "LICENSE", "NOTICE"]) cpSync(join(source, file), join(stage, file), { recursive: true });
    // Reuse locked compiler dependencies, not pnpm's location-dependent bin shim.
    mkdirSync(join(stage, "node_modules/.bin"), { recursive: true });
    for (const dependency of ["typescript", "@types"]) {
      symlinkSync(join(source, "node_modules", dependency), join(stage, "node_modules", dependency), "dir");
    }
    symlinkSync(join(source, "node_modules/typescript/bin/tsc"), join(stage, "node_modules/.bin/tsc"));
    // npm 12 keys this by package name; earlier versions return an array.
    const [packed] = Object.values(JSON.parse(run("npm", ["pack", "--json", "--pack-destination", stage], stage)));
    const files = new Set(packed.files.map((file) => file.path));
    for (const file of ["dist/client.mjs", "dist/client.d.mts", "dist/generated/api.d.ts", "dist/generated/contract.js", "README.md", "LICENSE", "NOTICE"]) {
      assert.ok(files.has(file), `archive is missing ${file}`);
    }
    assert.ok(![...files].some((file) => file.includes(".test.") || file.includes("workflow") || file.includes("node_modules")));
    builds.push({ stage, archive: join(stage, packed.filename), fileCount: files.size });
  }
  assert.equal(sha256(builds[0].archive), sha256(builds[1].archive), "two clean npm builds must agree");

  const consumer = join(scratch, "consumer");
  mkdirSync(consumer);
  writeFileSync(join(consumer, "package.json"), JSON.stringify({ name: "sdk-package-check", private: true, type: "module" }));
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false", "--engine-strict", builds[0].archive], consumer);
  const installed = join(consumer, "node_modules/@synveda/sdk");
  assert.equal(realpathSync(installed), installed, "install must extract the archive, not link the source checkout");
  const resolved = run(process.execPath, ["--input-type=module", "-e", "console.log(import.meta.resolve('@synveda/sdk'))"], consumer).trim();
  assert.equal(resolved, pathToFileURL(join(installed, "dist/client.mjs")).href);
  const info = JSON.parse(run(process.execPath, ["--input-type=module", "-e", `
import { SDK_VERSION, API_VERSION, OPENAPI_SHA256 } from "@synveda/sdk";
console.log(JSON.stringify({ sdk_version: SDK_VERSION, api_version: API_VERSION, openapi_sha256: OPENAPI_SHA256 }));
`], consumer));
  const installedMetadata = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
  assert.equal(installedMetadata.version, metadata.version);
  assert.equal(installedMetadata.license, api.info.license.name);
  assert.deepEqual(readFileSync(join(installed, "README.md")), readFileSync(join(source, "README.md")),
    "installed README.md must match the package's");
  for (const file of ["LICENSE", "NOTICE"]) {
    assert.deepEqual(readFileSync(join(installed, file)), readFileSync(join(root, file)),
      `installed ${file} must match the repository`);
  }
  assert.deepEqual(info, { sdk_version: metadata.version, api_version: api.info.version,
    openapi_sha256: sha256(join(root, "docs/api/openapi.json")) }, "installed SDK build identity must match its manifest and OpenAPI");

  writeFileSync(join(consumer, "consumer.mts"), `
import { Client, SDK_VERSION, API_VERSION, OPENAPI_SHA256, type OpenSessionBody } from "@synveda/sdk";
const buildIdentity: readonly string[] = [SDK_VERSION, API_VERSION, OPENAPI_SHA256];
const body: OpenSessionBody = { workspace_id: "synthetic", client_name: "package-check" };
async function read(client: Client): Promise<string> {
  const response = await client.request("get_session", { path: { session_id: "synthetic" } });
  // @ts-expect-error Generated Session identifiers are strings.
  const wrong: number = response.data.id;
  // @ts-expect-error Unknown operations must not become an untyped escape hatch.
  await client.request("unknown_operation", {});
  return response.data.id;
}
void buildIdentity; void body; void read;
`);
  run(process.execPath, [join(source, "node_modules/typescript/bin/tsc"), "--module", "NodeNext", "--target", "ES2022", "--strict", "--noEmit", "consumer.mts"], consumer);

  mkdirSync(join(consumer, "dist"));
  mkdirSync(join(scratch, "fixtures"));
  cpSync(join(root, "sdks/fixtures/wire.json"), join(scratch, "fixtures/wire.json"));
  cpSync(join(builds[0].stage, "dist/client.test.mjs"), join(consumer, "dist/client.test.mjs"));
  process.stdout.write(run(process.execPath, ["--test", "--test-timeout=30000", "dist/client.test.mjs"], consumer));
  // A release publishes exactly the archive tested here, checked against this digest.
  const tested = { name: basename(builds[0].archive), sha256: sha256(builds[0].archive) };
  const kept = process.env.SYNVEDA_SDK_ARCHIVE_DIR;
  if (kept) {
    cpSync(builds[0].archive, join(kept, tested.name));
    appendFileSync(join(kept, "SHA256SUMS"), `${tested.sha256}  ${tested.name}\n`);
  }
  console.log(JSON.stringify({ package: metadata.name, ...info, node: process.version,
    platform: process.platform, architecture: process.arch, archive_sha256: tested.sha256,
    files: builds[0].fileCount, clean_builds_identical: true, installed_exports_and_types: true,
    license: installedMetadata.license, installed_license_and_notice: true }));
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
