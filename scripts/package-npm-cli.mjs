#!/usr/bin/env node
// Pack @synveda/cli for one published release, with that release's verified SHA256SUMS.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

export function packNpmCli({ version, sourceCommit, checksums, output }) {
  assert.match(sourceCommit, /^[0-9a-f]{40}$/, "the source commit must be a full lowercase Git commit");
  const stage = mkdtempSync(join(tmpdir(), "synveda-npm-cli-"));
  try {
    cpSync(join(root, "npm/cli"), stage, { recursive: true });
    for (const document of ["LICENSE", "NOTICE"]) copyFileSync(join(root, document), join(stage, document));
    copyFileSync(join(root, "scripts/install.sh"), join(stage, "install.sh"));
    copyFileSync(checksums, join(stage, "SHA256SUMS"));
    // The source manifest stays private so nobody can publish it without a release.
    const { private: _, ...manifest } = JSON.parse(readFileSync(join(stage, "package.json"), "utf8"));
    writeFileSync(join(stage, "package.json"), `${JSON.stringify({ ...manifest, version, gitHead: sourceCommit }, null, 2)}\n`);
    const packed = execFileSync("npm", ["pack", "--json", "--pack-destination", resolve(output)], { cwd: stage, encoding: "utf8" });
    // npm 12 keys this by package name; earlier versions return an array.
    const [{ filename }] = Object.values(JSON.parse(packed));
    return join(resolve(output), filename);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [version, sourceCommit, checksums, output] = process.argv.slice(2);
  assert.ok(output, "usage: package-npm-cli.mjs VERSION SOURCE_COMMIT SHA256SUMS OUTPUT_DIRECTORY");
  console.log(packNpmCli({ version, sourceCommit, checksums, output }));
}
