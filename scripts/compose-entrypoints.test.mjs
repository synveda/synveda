import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HELPERS = [
  "check-runtime-smoke.mjs",
  "check-network-preflight.mjs",
  "check-host-resolution.mjs",
  "check-tls-inputs.mjs",
  "reset-runtime-state.mjs",
  "sync-paths.mjs",
];

test("Compose helper entrypoints execute from canonical paths containing spaces", () => {
  const scratch = mkdtempSync(join(tmpdir(), "synveda compose entrypoints "));
  try {
    for (const name of HELPERS) {
      const source = join(ROOT, "deploy/compose/scripts", name);
      const copied = join(scratch, `copied ${basename(name)}`);
      copyFileSync(source, copied);
      const result = spawnSync(process.execPath, [copied], { encoding: "utf8" });
      assert.equal(result.status, 64, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /configuration was refused/, name);
      assert.equal(result.stdout, "", name);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("sync-paths flushes files and directories and refuses a missing path", () => {
  const scratch = mkdtempSync(join(tmpdir(), "synveda sync paths "));
  try {
    const script = join(ROOT, "deploy/compose/scripts/sync-paths.mjs");
    const file = join(scratch, "synveda_kms_key");
    writeFileSync(file, "value\n", { mode: 0o600 });
    const synced = spawnSync(process.execPath, [script, file, scratch], { encoding: "utf8" });
    assert.equal(synced.status, 0, synced.stderr);
    assert.equal(synced.stdout + synced.stderr, "");
    const refused = spawnSync(process.execPath, [script, file, join(scratch, "absent")], {
      encoding: "utf8",
    });
    assert.equal(refused.status, 73);
    assert.match(refused.stderr, /could not be synced/);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
