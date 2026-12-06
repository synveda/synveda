#!/usr/bin/env node
// A publish job releases only the archives the build job tested, as its job output lists them.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

// Returns the tested archives whose names end with one of `suffixes`, after proving that
// `directory` holds exactly the listed archives (and the build job's own SHA256SUMS).
export function verifiedArchives(directory, listing, suffixes) {
  const archives = listing.trim().split("\n").map((line) => {
    const entry = /^([0-9a-f]{64}) {2}([\w.+-]+)$/.exec(line);
    assert.ok(entry, `not a digest line: ${JSON.stringify(line)}`);
    return { digest: entry[1], name: entry[2] };
  });
  const present = readdirSync(directory).filter((name) => name !== "SHA256SUMS").sort();
  assert.deepEqual(present, archives.map(({ name }) => name).sort(),
    "the downloaded archives differ from the ones the build job tested");
  for (const { digest, name } of archives) {
    const actual = createHash("sha256").update(readFileSync(join(directory, name))).digest("hex");
    assert.equal(actual, digest, `${name} is not the archive the build job tested`);
  }
  const selected = archives.map(({ name }) => name).filter((name) => suffixes.some((suffix) => name.endsWith(suffix)));
  assert.ok(selected.length, `no tested archive ends with ${suffixes.join(" or ")}`);
  return selected;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [from, to, ...suffixes] = process.argv.slice(2);
  assert.ok(from && to && suffixes.length, "usage: verify-sdk-archives.mjs <downloaded> <publish> <suffix>...");
  const selected = verifiedArchives(from, process.env.ARCHIVES ?? "", suffixes);
  mkdirSync(to);
  for (const name of selected) copyFileSync(join(from, name), join(to, name));
  console.log(selected.join("\n"));
}
