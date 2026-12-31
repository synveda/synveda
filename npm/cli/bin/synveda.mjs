#!/usr/bin/env node
// Runs the client release this package was built for, installing it on first use.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const packageRoot = resolve(import.meta.dirname, "..");
const release = readJson(join(packageRoot, "package.json"));
const home = process.env.SYNVEDA_HOME || join(homedir(), ".synveda");
const client = join(home, "client");

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

function prepareClient() {
  const installed = readJson(join(client, "current/client.json"));
  if (installed?.version === release.version && installed.source_sha === release.gitHead) return;
  // Agent hooks call synveda with a deadline too short for a download.
  if (installed && !process.stderr.isTTY) {
    console.error(`synveda: still using ${installed.version}; run synveda in a terminal to switch to ${release.version}`);
    return;
  }
  install();
}

function install() {
  // The installer refuses to move the launcher directory an earlier install chose.
  const bin = process.env.SYNVEDA_BIN || readJson(join(client, "install.json"))?.bin;
  console.error(`Installing Synveda ${release.version} into ${home} ...`);
  const installer = spawnSync("/bin/sh", [join(packageRoot, "install.sh")], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      SYNVEDA_HOME: home,
      SYNVEDA_INSTALL_MODE: "client",
      SYNVEDA_VERSION: release.version,
      SYNVEDA_CHECKSUMS_FILE: join(packageRoot, "SHA256SUMS"),
      SYNVEDA_NO_MODIFY_PATH: "1",
      ...(bin ? { SYNVEDA_BIN: bin } : {}),
    },
  });
  if (installer.error) throw installer.error;
  if (installer.status !== 0) throw new Error(`installation failed\n${installer.stdout}${installer.stderr}`.trimEnd());
}

function run() {
  const cli = spawn(join(client, "current/bin/synveda"), process.argv.slice(2), {
    stdio: "inherit",
    env: { ...process.env, SYNVEDA_HOME: home },
  });
  // A terminal sends Ctrl-C to the CLI too; stay alive to report how it ended.
  process.on("SIGINT", () => {});
  for (const signal of ["SIGTERM", "SIGHUP"]) process.on(signal, () => cli.kill(signal));
  cli.on("error", fail);
  cli.on("exit", (code, signal) => {
    if (!signal) process.exit(code);
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
  });
}

function fail(error) {
  console.error(`synveda: ${error.message}`);
  process.exit(1);
}

try {
  prepareClient();
  run();
} catch (error) {
  fail(error);
}
