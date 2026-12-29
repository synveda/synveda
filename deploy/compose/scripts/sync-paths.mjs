#!/usr/bin/env node
// Flushes files and directories to stable storage. As a command it syncs each
// path argument and exits 73 if any cannot be synced.
import { closeSync, fsyncSync, openSync, realpathSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

export function syncPaths(paths) {
  for (const path of paths) {
    const descriptor = openSync(path, "r");
    try {
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
  }
}

function main(paths) {
  if (paths.length === 0) {
    process.stderr.write("sync-paths: configuration was refused\n");
    process.exit(64);
  }
  try {
    syncPaths(paths);
  } catch {
    process.stderr.write("sync-paths: a path could not be synced\n");
    process.exit(73);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
