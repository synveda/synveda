import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { afterEach } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { generateTestTlsChain } from "./test-certificate.mjs";

// Synchronous fixture chains can run inside a child-exit callback and delay
// the test runner's report for minutes. Let pending I/O flush between cases.
afterEach(() => setImmediate());

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WRAPPER = join(ROOT, "deploy/compose/scripts/compose.sh");
const PROJECT_LOCK = join(ROOT, "deploy/compose/scripts/project-lock.sh");
const SECRET_GENERATOR = join(ROOT, "deploy/compose/scripts/generate-secrets.sh");
const ISSUER_GENERATOR = join(ROOT, "deploy/compose/scripts/generate-issuer.sh");
const DIGEST = `sha256:${"1".repeat(64)}`;
const CANDIDATE_DIGEST = `sha256:${"2".repeat(64)}`;
const HOST_TRUST_CONTROLS = [
  "NODE_OPTIONS",
  "NODE_EXTRA_CA_CERTS",
  "NODE_TLS_REJECT_UNAUTHORIZED",
  "NODE_USE_SYSTEM_CA",
  "NODE_USE_ENV_PROXY",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "OPENSSL_CONF",
  "OPENSSL_CONF_INCLUDE",
  "OPENSSL_MODULES",
  "OPENSSL_ENGINES",
];
const HOST_BUILD_CONTROLS = [
  "COMPOSE_BAKE",
  "COMPOSE_DOCKER_CLI_BUILD",
  "DOCKER_CLI_HINTS",
  "DOCKER_CLI_HOOKS",
  "DOCKER_BUILDKIT",
  "DOCKER_DEFAULT_PLATFORM",
  "SOURCE_DATE_EPOCH",
  "BUILDKIT_COLORS",
  "BUILDKIT_HOST",
  "BUILDKIT_PROGRESS",
  "BUILDKIT_NO_CLIENT_TOKEN",
  "BUILDKIT_TTY_LOG_LINES",
  "EXPERIMENTAL_BUILDKIT_SOURCE_POLICY",
  "BUILDX_BAKE_FILE",
  "BUILDX_BAKE_FILE_SEPARATOR",
  "BUILDX_BAKE_PATH_SEPARATOR",
  "BUILDX_BAKE_FILE_RELATIVE_PATHS",
  "BUILDX_BAKE_DISABLE_VARS_ENV_LOOKUP",
  "BUILDX_BAKE_GIT_AUTH_HEADER",
  "BUILDX_BAKE_GIT_AUTH_TOKEN",
  "BUILDX_BAKE_GIT_SSH",
  "BUILDX_BAKE_ENTITLEMENTS_FS",
  "BAKE_ALLOW_REMOTE_FS_ACCESS",
  "BAKE_CMD_CONTEXT",
  "BAKE_LOCAL_PLATFORM",
  "BUILDX_BUILDER",
  "BUILDX_CONFIG",
  "BUILDX_CPU_PROFILE",
  "BUILDX_EXPERIMENTAL",
  "BUILDX_GIT_CHECK_DIRTY",
  "BUILDX_GIT_INFO",
  "BUILDX_GIT_LABELS",
  "BUILDX_MEM_PROFILE",
  "BUILDX_METADATA_PROVENANCE",
  "BUILDX_METADATA_WARNINGS",
  "BUILDX_NO_DEFAULT_ATTESTATIONS",
  "BUILDX_NO_DEFAULT_OCI_ARTIFACT",
  "BUILDX_NO_DEFAULT_LOAD",
  "BUILDX_DEFAULT_POLICY",
];
const CANONICAL_BUILD_ENVIRONMENT = Object.freeze({
  COMPOSE_BAKE: "false",
  DOCKER_CLI_HOOKS: "false",
  DOCKER_BUILDKIT: "1",
  BUILDX_BUILDER: "default",
  BUILDKIT_PROGRESS: "plain",
  BUILDKIT_NO_CLIENT_TOKEN: "false",
  BUILDX_BAKE_DISABLE_VARS_ENV_LOOKUP: "1",
  BUILDX_GIT_CHECK_DIRTY: "false",
  BUILDX_GIT_INFO: "false",
  BUILDX_GIT_LABELS: "false",
  BUILDX_NO_DEFAULT_ATTESTATIONS: "true",
});
const SCRUBBED_BUILD_CONTROLS = HOST_BUILD_CONTROLS.filter(
  (name) => !(name in CANONICAL_BUILD_ENVIRONMENT) && name !== "BUILDX_CONFIG",
);

function shellEnvironmentAssertions() {
  const canonical = Object.entries(CANONICAL_BUILD_ENVIRONMENT).map(
    ([name, value]) => `[ "\${${name}:-}" = ${value} ] || exit 92`,
  );
  const absent = SCRUBBED_BUILD_CONTROLS.map(
    (name) => `[ "\${${name}+x}" != x ] || exit 93`,
  );
  return [...canonical, ...absent].join("\n");
}
const REAL_ENV = spawnSync("/bin/sh", ["-c", "command -v env"], {
  encoding: "utf8",
}).stdout.trim();
const REAL_OPENSSL = spawnSync("/bin/sh", ["-c", "command -v openssl"], {
  encoding: "utf8",
}).stdout.trim();
const REAL_DOCKER = spawnSync("/bin/sh", ["-c", "command -v docker"], {
  encoding: "utf8",
}).stdout.trim();

function executable(path, content) {
  writeFileSync(path, content, { mode: 0o700 });
  chmodSync(path, 0o700);
}

function fixture(runtimeKind = "development") {
  assert.match(runtimeKind, /^(development|reference)$/);
  const suffix = `acceptance-life${randomBytes(6).toString("hex")}`;
  const project = `synveda-${runtimeKind}-${suffix}`;
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), "synveda-compose-lifecycle-")));
  chmodSync(scratch, 0o700);
  const bin = join(scratch, "bin");
  mkdirSync(bin, { mode: 0o700 });
  const log = join(scratch, "calls.log");
  const fakeDatabaseBackup = join(bin, "fake-database-backup");
  executable(
    fakeDatabaseBackup,
    `#!${process.execPath}
const { createHash } = require("node:crypto");
const { chmodSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const directory = process.env.SYNVEDA_BACKUP_STAGING_DIR;
const project = process.env.SYNVEDA_BACKUP_PROJECT;
const backupId = process.env.SYNVEDA_BACKUP_ID;
const tenantId = process.env.SYNVEDA_BOOTSTRAP_TENANT_ID;
const postgresImage = process.env.SYNVEDA_POSTGRES_IMAGE;
if (!directory || !project || !backupId || !tenantId || !postgresImage) process.exit(64);
const writePrivate = (name, value) => {
  const path = join(directory, name);
  writeFileSync(path, value, { mode: 0o600 });
  chmodSync(path, 0o600);
  return Buffer.from(value);
};
const synveda = writePrivate("synveda.dump", "fake synveda archive\\n");
const keycloak = writePrivate("keycloak.dump", "fake keycloak archive\\n");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const manifest = {
  format: "synveda-logical-backup-v1",
  backup_id: backupId,
  source_project: project,
  tenant_id: tenantId,
  postgres_image: postgresImage,
  server_version_num: 170011,
  cluster_system_identifier: "7612345678901234567",
  start_lsn: "0/16B6C50",
  end_lsn: "0/16B6D20",
  started_at: "2026-09-08T12:00:00Z",
  completed_at: "2026-09-08T12:00:01Z",
  synveda: { bytes: synveda.length, sha256: digest(synveda) },
  keycloak: { bytes: keycloak.length, sha256: digest(keycloak) },
};
writePrivate("manifest.json", JSON.stringify(manifest) + "\\n");
`,
  );
  // A repository whose backups, annotations and archived WAL follow the
  // lifecycle's own calls, so restore checks the binding the lifecycle wrote.
  executable(
    join(bin, "fake-pitr-repository"),
    `#!${process.execPath}
const { readFileSync, writeFileSync } = require("node:fs");
const [command, path, ...rest] = process.argv.slice(2);
const text = readFileSync(path, "utf8");
const systemId = /"system-id":(\\d+)/.exec(text)[1];
const [stanza] = JSON.parse(text.replace(\`"system-id":\${systemId}\`, '"system-id":"exact"'));
const hex = (value) => value.toString(16).toUpperCase();
const wal = (number) => \`00000001\${hex(Math.floor(number / 256)).padStart(8, "0")}\${hex(number % 256).padStart(8, "0")}\`;
const lsn = (number, offset) => \`\${hex(Math.floor(number / 256))}/\${hex(number % 256)}\${offset}\`;
const number = (name) => Number.parseInt(name.slice(8, 16), 16) * 256 + Number.parseInt(name.slice(16), 16);
const next = Math.max(number(stanza.archive[0].max), ...stanza.backup.map((entry) => number(entry.archive.stop))) + 1;
const save = (target = path) => writeFileSync(target, JSON.stringify([stanza]).replace('"system-id":"exact"', \`"system-id":\${systemId}\`));
switch (command) {
  case "position":
    stanza.archive[0].max = wal(next);
    save();
    process.stdout.write(\`\${lsn(next, "000090")}|\${wal(next)}\\n\`);
    break;
  case "current":
    process.stdout.write(\`\${lsn(next, "000028")}\\n\`);
    break;
  case "archived":
    process.stdout.write(\`\${stanza.archive[0].max}\\n\`);
    break;
  case "backup": {
    const at = next + 1;
    // Backups default to 2026-10-22, long outside the window; a run may date them otherwise.
    const time = Number(process.env.SYNVEDA_FAKE_PITR_BACKUP_EPOCH ?? 1792692960) + 60 * stanza.backup.length;
    stanza.backup.push({
      archive: { start: wal(at), stop: wal(at) }, backrest: { format: 5, version: "2.60.2" },
      database: { id: 1, "repo-key": 1 }, error: false,
      info: { delta: 1, repository: { delta: 1, size: 1 }, size: 1 },
      label: \`20261022-18\${String(16 + stanza.backup.length).padStart(2, "0")}00F\`,
      lsn: { start: lsn(at, "000028"), stop: lsn(at, "000120") }, prior: null, reference: null,
      timestamp: { start: time, stop: time + 5 }, type: "full",
    });
    stanza.archive[0].max = wal(at);
    save();
    break;
  }
  case "stanza-create": {
    // A new path's stanza starts where the cluster's WAL stands, with no backup.
    stanza.backup = [];
    stanza.archive[0].min = stanza.archive[0].max;
    save(rest[0]);
    break;
  }
  case "annotate": {
    const label = rest.find((argument) => argument.startsWith("--set=")).slice(6);
    const entry = stanza.backup.find((candidate) => candidate.label === label);
    if (!entry) process.exit(56);
    entry.annotation ??= {};
    for (const argument of rest.filter((value) => value.startsWith("--annotation="))) {
      const pair = argument.slice(13);
      entry.annotation[pair.slice(0, pair.indexOf("="))] = pair.slice(pair.indexOf("=") + 1);
    }
    save();
    break;
  }
  case "verify":
  case "verify-all": {
    const lines = ["stanza: synveda", "status: ok", "  archiveId: 17-1, total WAL checked: 7, total valid WAL: 7",
      "    missing: 0, checksum invalid: 0, size invalid: 0, other: 0"];
    for (const entry of stanza.backup.filter((candidate) => command === "verify-all" || candidate.label === rest[0])) {
      lines.push(
        \`  backup: \${entry.label}, status: valid, total files checked: 968, total valid files: 968\`,
        "    missing: 0, checksum invalid: 0, size invalid: 0, other: 0",
      );
    }
    process.stdout.write(\`\${lines.join("\\n")}\\n\`);
    break;
  }
  case "expire": {
    // pgBackRest time retention: keep the newest full backup older than the
    // window and everything newer, then the WAL from that backup on.
    const days = Number(rest.find((argument) => argument.startsWith("--repo1-retention-full=")).slice(23));
    const windowStart = Date.now() / 1000 - days * 86400;
    const anchor = stanza.backup.filter((entry) => entry.timestamp.stop < windowStart).at(-1);
    if (anchor) {
      stanza.backup = stanza.backup.slice(stanza.backup.indexOf(anchor));
      stanza.archive[0].min = anchor.archive.start;
    }
    save();
    break;
  }
  default:
    process.exit(64);
}
`,
  );
  const fakeDocker = join(bin, "docker");
  executable(
    fakeDocker,
    `#!/bin/sh
set -eu
${shellEnvironmentAssertions()}
if [ "\${BUILDX_CONFIG+x}" = x ]; then
  [ -d "$BUILDX_CONFIG" ] && [ ! -L "$BUILDX_CONFIG" ] || exit 93
  case "$BUILDX_CONFIG" in
    "\${TMPDIR:-/tmp}"/synveda-compose-buildx.*) ;;
    *) exit 93 ;;
  esac
fi
if [ -n "\${SYNVEDA_FAKE_EXPECT_DOCKER_CONFIG:-}" ]; then
  [ "\${DOCKER_CONFIG:-}" = "$SYNVEDA_FAKE_EXPECT_DOCKER_CONFIG" ] || exit 93
fi
if [ -n "\${SYNVEDA_FAKE_EXPECT_DOCKER_AUTH_CONFIG:-}" ]; then
  [ "\${DOCKER_AUTH_CONFIG:-}" = "$SYNVEDA_FAKE_EXPECT_DOCKER_AUTH_CONFIG" ] || exit 93
fi
if [ -n "\${SYNVEDA_FAKE_EXPECT_COLLECTOR_CONFIG:-}" ] &&
  [ "\${1:-}" = compose ] && [ "\${2:-}" != version ]; then
  [ "\${SYNVEDA_RENDER_OTEL_COLLECTOR_CONFIG:-}" = "$SYNVEDA_FAKE_EXPECT_COLLECTOR_CONFIG" ] || exit 93
fi
if [ "\${NODE_OPTIONS+x}" = x ] || [ "\${NODE_EXTRA_CA_CERTS+x}" = x ] ||
  [ "\${NODE_TLS_REJECT_UNAUTHORIZED+x}" = x ] ||
  [ "\${NODE_USE_SYSTEM_CA+x}" = x ] || [ "\${NODE_USE_ENV_PROXY+x}" = x ] ||
  [ "\${SSL_CERT_FILE+x}" = x ] || [ "\${SSL_CERT_DIR+x}" = x ] ||
  [ "\${OPENSSL_CONF+x}" = x ] || [ "\${OPENSSL_CONF_INCLUDE+x}" = x ] ||
  [ "\${OPENSSL_MODULES+x}" = x ] || [ "\${OPENSSL_ENGINES+x}" = x ]; then
  exit 94
fi
if [ "\${SYNVEDA_FAKE_REQUIRE_PINNED_DOCKER:-0}" = 1 ]; then
  [ "\${DOCKER_HOST:-}" = "$SYNVEDA_FAKE_LOCAL_DOCKER_ENDPOINT" ] &&
    [ -z "\${DOCKER_CONTEXT:-}" ] || exit 97
fi
printf 'docker' >> "$SYNVEDA_FAKE_CALL_LOG"
for argument in "$@"; do printf ' <%s>' "$argument" >> "$SYNVEDA_FAKE_CALL_LOG"; done
printf '\n' >> "$SYNVEDA_FAKE_CALL_LOG"
if [ -n "\${SYNVEDA_FAKE_REAL_DOCKER:-}" ] && [ "$1" = compose ]; then
  case " $* " in
    *" config --format json "*)
      # Render the exact file set and environment again with the profile-gated
      # recovery and tenant lifecycle one-shots, which the asset render omits.
      fake_render=$SYNVEDA_FAKE_CONFIG_CAPTURE/render-$(ls "$SYNVEDA_FAKE_CONFIG_CAPTURE" | wc -l | tr -d ' ').json
      fake_kept=$(($# - 3))
      fake_index=0
      for fake_argument in "$@"; do
        fake_index=$((fake_index + 1))
        [ "$fake_index" -gt "$fake_kept" ] || set -- "$@" "$fake_argument"
      done
      shift "$((fake_kept + 3))"
      "$SYNVEDA_FAKE_REAL_DOCKER" "$@" --profile recovery --profile lifecycle config --format json > "$fake_render" || exit 88
      exit 0
      ;;
  esac
fi
if [ "$1" = compose ] && [ "$2" = version ]; then
  echo 2.33.1
  exit 0
fi
if [ "$1" = context ] && [ "$2" = show ]; then
  printf '%s\n' "\${SYNVEDA_FAKE_CONTEXT_NAME:-default}"
  exit 0
fi
if [ "$1" = buildx ] && [ "$2" = inspect ]; then
  [ "\${SYNVEDA_FAKE_BUILDER_COMMAND_FAIL:-0}" = 0 ] || exit 41
  case "\${SYNVEDA_FAKE_BUILDER_MODE:-valid}" in
    valid) builder_driver=docker; builder_endpoint=default; builder_status=running ;;
    remote) builder_driver=remote; builder_endpoint=tcp://127.0.0.1:47001; builder_status=running ;;
    stopped) builder_driver=docker; builder_endpoint=default; builder_status=stopped ;;
    extra-node) builder_driver=docker; builder_endpoint=default; builder_status=running ;;
    *) exit 98 ;;
  esac
  printf 'Name:          default\nDriver:        %s\n\nNodes:\n' "$builder_driver"
  printf 'Name:          default\nEndpoint:      %s\nStatus:        %s\n' \
    "$builder_endpoint" "$builder_status"
  if [ "\${SYNVEDA_FAKE_BUILDER_MODE:-valid}" = extra-node ]; then
    printf 'Name:          foreign\nEndpoint:      default\nStatus:        running\n'
  fi
  exit 0
fi
fake_restart_identity() {
  restart_identity_service=$1
  if [ "$restart_identity_service" = gateway ]; then
    restart_identity_mode=\${SYNVEDA_FAKE_GATEWAY_ID_MODE:-stable}
  elif [ -z "\${SYNVEDA_FAKE_RESTART_ID_SERVICE:-}" ] ||
    [ "\${SYNVEDA_FAKE_RESTART_ID_SERVICE:-}" = "$restart_identity_service" ]; then
    restart_identity_mode=\${SYNVEDA_FAKE_RESTART_ID_MODE:-stable}
  else
    restart_identity_mode=stable
  fi
  case "$restart_identity_mode" in
    missing) return 0 ;;
    post-missing)
      if grep -q " <restart> .* <$restart_identity_service>" "$SYNVEDA_FAKE_CALL_LOG"; then
        return 0
      fi
      ;;
    replaced)
      if grep -q " <restart> .* <$restart_identity_service>" "$SYNVEDA_FAKE_CALL_LOG"; then
        printf '%064d\n' 1
        return 0
      fi
      ;;
  esac
  case "$restart_identity_service" in
    gateway) printf '%064d\n' 0 ;;
    worker) printf '%064d\n' 4 ;;
    postgres) printf '%064d\n' 5 ;;
    keycloak) printf '%064d\n' 6 ;;
    otel-collector) printf '%064d\n' 7 ;;
    proxy) printf '%064d\n' 8 ;;
    apalis-worker) printf '%064d\n' 9 ;;
    *) exit 98 ;;
  esac
}
fake_product_image_id() {
  fake_image_reference=$1
  if [ "\${SYNVEDA_FAKE_SAME_PRODUCT_IMAGE_ID:-0}" = 1 ] ||
    [ "$fake_image_reference" = "\${SYNVEDA_FAKE_STARTING_PRODUCT_IMAGE:-}" ]; then
    printf 'sha256:%064d\n' 3
  elif [ "$fake_image_reference" = "\${SYNVEDA_FAKE_CANDIDATE_PRODUCT_IMAGE:-}" ]; then
    printf 'sha256:%064d\n' 4
  else
    exit 98
  fi
}
if [ "$1" = image ] && [ "$2" = inspect ]; then
  fake_product_image_id "$5"
  exit 0
fi
if [ "$1" = image ] && [ "$2" = pull ]; then
  [ "\${SYNVEDA_FAKE_UPGRADE_PULL_FAIL:-0}" = 0 ] || exit 52
  [ "$3" = "\${SYNVEDA_FAKE_CANDIDATE_PRODUCT_IMAGE:-}" ] || exit 98
  exit 0
fi
case " $* " in
  *" ps "*" --quiet "*" browser-acceptance "*)
    case "\${SYNVEDA_FAKE_BROWSER_ID_MODE:-exact}" in
      missing) exit 0 ;;
      malformed) printf 'not-an-id\n' ;;
      multiple) printf '%064d\n%064d\n' 2 3 ;;
      exact) printf '%064d\n' 2 ;;
    esac
    exit 0
    ;;
  *" ps "*" --quiet "*" gateway "*) fake_restart_identity gateway; exit 0 ;;
  *" ps "*" --quiet "*" postgres "*) fake_restart_identity postgres; exit 0 ;;
  *" ps "*" --quiet "*" keycloak "*) fake_restart_identity keycloak; exit 0 ;;
  *" ps "*" --quiet "*" otel-collector "*) fake_restart_identity otel-collector; exit 0 ;;
  *" ps "*" --quiet "*" apalis-worker "*) fake_restart_identity apalis-worker; exit 0 ;;
  *" ps "*" --quiet "*" worker "*) fake_restart_identity worker; exit 0 ;;
  *" ps "*" --quiet "*" proxy "*) fake_restart_identity proxy; exit 0 ;;
esac
if [ "$1" = container ] && [ "$2" = inspect ]; then
  case "$5" in
    0000000000000000000000000000000000000000000000000000000000000000)
      fake_upgrade_service=gateway
      ;;
    0000000000000000000000000000000000000000000000000000000000000004)
      fake_upgrade_service=worker
      ;;
    *) exit 98 ;;
  esac
  fake_upgrade_reference=$SYNVEDA_PRODUCT_IMAGE
  fake_upgrade_id=$(fake_product_image_id "$fake_upgrade_reference")
  case "\${SYNVEDA_FAKE_UPGRADE_RUNTIME_MODE:-valid}" in
    valid) ;;
    wrong-reference) fake_upgrade_reference=registry.invalid/product@${DIGEST} ;;
    wrong-id) fake_upgrade_id=sha256:$(printf '%064d' 9) ;;
    *) exit 98 ;;
  esac
  printf '%s|%s|%s|%s|%s|False\n' "$5" "$fake_upgrade_id" \
    "$fake_upgrade_reference" "$SYNVEDA_FAKE_PROJECT" "$fake_upgrade_service"
  exit 0
fi
if [ "$1" = container ] && [ "$2" = wait ]; then
  [ "\${SYNVEDA_FAKE_BROWSER_WAIT_ERROR:-0}" = 0 ] || exit 44
  printf '%s\n' "\${SYNVEDA_FAKE_BROWSER_EXIT:-0}"
  exit 0
fi
case " $* " in
  *" run --rm --no-deps --no-TTY --pull never \${SYNVEDA_FAKE_ONE_SHOT_FAIL:-none} "*) exit 53 ;;
  *" stop --timeout 210 gateway worker keycloak-realm-convergence keycloak "*)
    [ "\${SYNVEDA_FAKE_BACKUP_STOP_FAIL:-0}" = 0 ] || exit 46
    ;;
  *" up "*" --force-recreate postgres "*)
    # PostgreSQL stages the installed configuration only when it is created.
    [ -z "\${SYNVEDA_FAKE_PITR_INSTALLED_CONFIG:-}" ] || cp "$SYNVEDA_FAKE_PITR_INSTALLED_CONFIG" "$SYNVEDA_FAKE_PITR_STAGED_CONFIG"
    ;;
  *" run --rm --no-deps kms-rewrap "*)
    [ "\${SYNVEDA_FAKE_REWRAP_FAIL:-0}" = 0 ] || exit 57
    # The rewrapped database names only the replacement reference.
    if [ -n "\${SYNVEDA_FAKE_PITR_METADATA:-}" ]; then
      ${JSON.stringify(process.execPath)} -e 'const fs = require("node:fs"); const [metadata, ref] = process.argv.slice(1); fs.writeFileSync(metadata, fs.readFileSync(metadata, "utf8").replace(/^kek_refs=.*$/m, "kek_refs=" + fs.readFileSync(ref, "utf8").trim()));' "$SYNVEDA_FAKE_PITR_METADATA" "$SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE"
    fi
    ;;
  *" run --rm --no-deps tenant-lifecycle tenant "*|*" run --rm --no-deps tenant-archive tenant "*)
    [ "\${SYNVEDA_FAKE_TENANT_STATUS:-0}" = 0 ] || exit "$SYNVEDA_FAKE_TENANT_STATUS"
    ;;
  *" run --rm --no-deps database-backup "*)
    [ "\${SYNVEDA_FAKE_BACKUP_FAIL:-0}" = 0 ] || exit 47
    ${JSON.stringify(fakeDatabaseBackup)}
    if [ "\${SYNVEDA_FAKE_LATE_DATABASE_FINAL:-0}" = 1 ]; then
      late_final=$SYNVEDA_DATABASE_BACKUP_ROOT/$SYNVEDA_BACKUP_ID
      mkdir -m 700 -- "$late_final"
      printf 'winning recovery set\n' > "$late_final/sentinel"
      chmod 600 "$late_final/sentinel"
    fi
    ;;
  *" run --rm --no-deps --no-TTY "*" product-demo.mjs "*)
    case " $* " in
      *" product-demo.mjs seed "*)
        [ "\${SYNVEDA_FAKE_PRODUCT_SEED_FAIL:-0}" = 0 ] || exit 48
        ;;
      *" product-demo.mjs restored "*) ;;
      *" product-demo.mjs verify "*)
        [ "\${SYNVEDA_FAKE_PRODUCT_VERIFY_FAIL:-0}" = 0 ] || exit 49
        upgrade_transition_count=$(grep -c \
          ' <up> <--no-build> <--pull> <never> <--detach> <--wait> .* <gateway> <worker>' \
          "$SYNVEDA_FAKE_CALL_LOG" || true)
        if [ -n "\${SYNVEDA_FAKE_UPGRADE_VERIFY_FAIL_AT:-}" ] &&
          [ "$SYNVEDA_FAKE_UPGRADE_VERIFY_FAIL_AT" = "$upgrade_transition_count" ]; then
          exit 49
        fi
        ;;
      *) exit 64 ;;
    esac
    ;;
  *" run --rm --no-deps --no-TTY --pull never migrate migration-check "*)
    printf 'compatibility-image <%s>\n' "$SYNVEDA_PRODUCT_IMAGE" >> "$SYNVEDA_FAKE_CALL_LOG"
    [ "\${SYNVEDA_FAKE_UPGRADE_COMPATIBILITY_FAIL:-0}" = 0 ] || exit 50
    ;;
esac
# A switched repository path keeps its own state, read through the
# configuration PostgreSQL staged.
fake_pitr_info=\${SYNVEDA_FAKE_PITR_INFO:-}
if [ -n "\${SYNVEDA_FAKE_PITR_MOVED_PATH:-}" ] &&
  grep -qx "repo1-path=$SYNVEDA_FAKE_PITR_MOVED_PATH" "$SYNVEDA_FAKE_PITR_STAGED_CONFIG"; then
  fake_pitr_info=$SYNVEDA_FAKE_PITR_MOVED_INFO
fi
# A superseded path keeps the state the project read before its move.
fake_superseded_path() {
  [ -n "\${SYNVEDA_FAKE_PITR_SUPERSEDED_PATH:-}" ] &&
    grep -qx "repo1-path=$SYNVEDA_FAKE_PITR_SUPERSEDED_PATH" "$SYNVEDA_PITR_PATH_CONFIG_FILE"
}
case " $* " in
  *" -T pitr-path expire "*)
    fake_superseded_path || exit 64
    fake-pitr-repository expire "$SYNVEDA_FAKE_PITR_INFO" "$@"
    exit 0
    ;;
  *" -T pitr-path archive-list "*)
    fake_superseded_path || exit 64
    cat "$SYNVEDA_FAKE_PITR_LISTING"
    exit 0
    ;;
  *" -T pitr-path remove "*)
    fake_superseded_path || exit 64
    # stanza-delete leaves the path reporting missing stanza data; a stop
    # part way leaves the same report over data files, which stay until a
    # removal completes.
    if [ "\${SYNVEDA_FAKE_PITR_REMOVE_PARTIAL:-0}" = 0 ]; then
      : > "$SYNVEDA_FAKE_PITR_INFO.emptied"
    fi
    printf '%s\n' '[{"archive":[],"backup":[],"cipher":"aes-256-cbc","db":[],"name":"synveda","repo":[{"cipher":"aes-256-cbc","key":1,"status":{"code":3,"message":"missing stanza data"}}],"status":{"code":3,"lock":{"backup":{"held":false},"restore":{"held":false}},"message":"missing stanza data"}}]' > "$SYNVEDA_FAKE_PITR_INFO"
    exit 0
    ;;
  *" -T pitr-path list "*)
    fake_superseded_path || exit 64
    if [ -e "$SYNVEDA_FAKE_PITR_INFO.emptied" ]; then
      printf '%s\n' '{".":{"type":"path"},"archive/synveda/17-1/0000000100000000/":{"type":"file","size":0,"time":1}}'
    else
      printf '%s\n' '{"archive/synveda/17-1/0000000100000000/000000010000000000000004-ab.gz":{"type":"file","size":16512,"time":1}}'
    fi
    exit 0
    ;;
  *" -T pitr-path info "*)
    if [ -n "\${SYNVEDA_FAKE_PITR_PATH_INFO:-}" ]; then
      cat "$SYNVEDA_FAKE_PITR_PATH_INFO"
    elif fake_superseded_path; then
      cat "$SYNVEDA_FAKE_PITR_INFO"
    else
      printf '%s\\n' '[{"archive":[],"backup":[],"cipher":"aes-256-cbc","db":[],"name":"synveda","repo":[{"cipher":"aes-256-cbc","key":1,"status":{"code":1,"message":"missing stanza path"}}],"status":{"code":1,"lock":{"backup":{"held":false},"restore":{"held":false}},"message":"missing stanza path"}}]'
    fi
    exit 0
    ;;
  *" -T pitr-path verify-all "*)
    fake-pitr-repository verify-all "$SYNVEDA_FAKE_PITR_INFO"
    exit "\${SYNVEDA_FAKE_PITR_PATH_VERIFY_STATUS:-0}"
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" stanza-create "*)
    [ "$fake_pitr_info" != "\${SYNVEDA_FAKE_PITR_STANZA_FAIL_INFO:-none}" ] || exit 57
    [ -e "$fake_pitr_info" ] || fake-pitr-repository stanza-create "$SYNVEDA_FAKE_PITR_INFO" "$fake_pitr_info"
    exit 0
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" info "*|*" -T pitr-repository info "*)
    [ "\${SYNVEDA_FAKE_PITR_INFO_FAIL:-0}" = 0 ] || exit 57
    cat "$fake_pitr_info"
    exit 0
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" backup "*)
    [ "\${SYNVEDA_FAKE_PITR_BACKUP_FAIL:-0}" = 0 ] || exit 57
    fake-pitr-repository backup "$fake_pitr_info"
    exit 0
    ;;
  *" exec -T -u postgres postgres sh -c "*" /var/run/postgresql/pgbackrest.conf /var/run/postgresql/pgbackrest-ca.pem "*)
    exec ${JSON.stringify(process.execPath)} -e 'const fs = require("node:fs"); for (const path of process.argv.slice(1)) process.stdout.write((fs.existsSync(path) ? require("node:crypto").createHash("sha256").update(fs.readFileSync(path)).digest("hex") : "absent") + "  " + path + "\\n")' "$SYNVEDA_FAKE_PITR_STAGED_CONFIG" "$SYNVEDA_FAKE_PITR_STAGED_CA"
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" annotate "*)
    [ "\${SYNVEDA_FAKE_PITR_ANNOTATE_FAIL:-0}" = 0 ] || exit 57
    fake-pitr-repository annotate "$fake_pitr_info" "$@"
    exit 0
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" verify "*)
    fake-pitr-repository verify-all "$fake_pitr_info"
    exit "\${SYNVEDA_FAKE_PITR_VERIFY_STATUS:-0}"
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" expire "*)
    [ "\${SYNVEDA_FAKE_PITR_EXPIRE_FAIL:-0}" = 0 ] || exit 59
    fake-pitr-repository expire "$fake_pitr_info" "$@"
    exit 0
    ;;
  *" exec -T -u postgres postgres pgbackrest "*" repo-ls "*)
    cat "$SYNVEDA_FAKE_PITR_LISTING"
    exit 0
    ;;
  *" -T pitr-repository verify "*)
    for verified_set in "$@"; do :; done
    fake-pitr-repository verify "$fake_pitr_info" "$verified_set"
    exit "\${SYNVEDA_FAKE_PITR_VERIFY_STATUS:-0}"
    ;;
  *" -T pitr-repository archive-list "*)
    cat "$SYNVEDA_FAKE_PITR_LISTING"
    exit 0
    ;;
  *" -T database-pitr-restore restore "*)
    [ "\${SYNVEDA_FAKE_PITR_RESTORE_FAIL:-0}" = 0 ] || exit 58
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"system_identifier="*)
    cat "$SYNVEDA_FAKE_PITR_METADATA"
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"pg_is_in_recovery()"*)
    printf 'f\n'
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"pg_create_restore_point"*)
    fake-pitr-repository position "$fake_pitr_info"
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"pg_current_wal_lsn()"*)
    fake-pitr-repository current "$fake_pitr_info"
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"pg_last_wal_replay_lsn()"*)
    printf '%s\n' "\${SYNVEDA_FAKE_REPLAY_LSN:-FF/FF000000}"
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"pg_switch_wal()"*)
    printf '0/50001D8\n'
    exit 0
    ;;
  *" exec -T -u postgres postgres psql "*"pg_stat_archiver"*)
    fake-pitr-repository archived "$fake_pitr_info"
    exit 0
    ;;
  *" -T recovery-custody-seal "*)
    tar -cf "$SYNVEDA_CUSTODY_OUTPUT_DIR/custody.svrc" \
      -C "$SYNVEDA_CUSTODY_HEADER_DIR" header.json -C "$SYNVEDA_CUSTODY_ENTRIES_DIR" .
    exit 0
    ;;
  *" -T recovery-custody-open "*)
    if [ "\${SYNVEDA_FAKE_CUSTODY_OPEN_FAIL:-0}" != 0 ]; then
      echo "synveda: recovery custody bundle did not open under this custodian key" >&2
      exit 59
    fi
    tar -xf "$SYNVEDA_CUSTODY_BUNDLE_DIR/custody.svrc" -C "$SYNVEDA_CUSTODY_OPENED_DIR"
    exit 0
    ;;
esac
volume_key=postgres-data
case " $* " in
  *"browser-acceptance-state"*) volume_key=browser-acceptance-state ;;
  *"prometheus-data"*) volume_key=prometheus-data ;;
  *"apalis-data"*) volume_key=apalis-data ;;
esac
if [ "$1" = volume ] && [ "$2" = ls ]; then
  [ "\${SYNVEDA_FAKE_VOLUME_INVENTORY_ERROR:-0}" = 0 ] || exit 1
  if grep -Fq "docker <volume> <rm> <\${SYNVEDA_FAKE_PROJECT}_\${volume_key}>" \
      "$SYNVEDA_FAKE_CALL_LOG"; then
    [ "\${SYNVEDA_FAKE_POST_REMOVE_INVENTORY_ERROR:-0}" = 0 ] || exit 1
    exit 0
  fi
  case " $* " in
    *"name=^"*) query=named ;;
    *) query=labelled ;;
  esac
  case "\${SYNVEDA_FAKE_VOLUME_MODE:-absent}:$query" in
    exact:named|exact:labelled|named-only:named)
      printf '%s_%s\n' "$SYNVEDA_FAKE_PROJECT" "$volume_key"
      ;;
    labelled-wrong-name:labelled)
      printf '%s_foreign-%s\n' "$SYNVEDA_FAKE_PROJECT" "$volume_key"
      ;;
  esac
  exit 0
fi
if [ "$1" = volume ] && [ "$2" = inspect ]; then
  volume_contract=\${SYNVEDA_FAKE_VOLUME_CONTRACT:-valid}
  if [ -n "\${SYNVEDA_FAKE_VOLUME_CONTRACT_KEY:-}" ] &&
    [ "$SYNVEDA_FAKE_VOLUME_CONTRACT_KEY" != "$volume_key" ]; then
    volume_contract=valid
  fi
  case "$volume_contract" in
    inspect-error) exit 1 ;;
    valid)
      printf '%s_%s|local|local|null|%s|%s|cpr-45|%s\n' \
        "$SYNVEDA_FAKE_PROJECT" "$volume_key" "$SYNVEDA_FAKE_PROJECT" \
        "$volume_key" "$volume_key"
      ;;
    wrong-driver)
      printf '%s_%s|foreign|local|null|%s|%s|cpr-45|%s\n' \
        "$SYNVEDA_FAKE_PROJECT" "$volume_key" "$SYNVEDA_FAKE_PROJECT" \
        "$volume_key" "$volume_key"
      ;;
    wrong-scope)
      printf '%s_%s|local|global|null|%s|%s|cpr-45|%s\n' \
        "$SYNVEDA_FAKE_PROJECT" "$volume_key" "$SYNVEDA_FAKE_PROJECT" \
        "$volume_key" "$volume_key"
      ;;
    wrong-options)
      printf '%s_%s|local|local|{"type":"none"}|%s|%s|cpr-45|%s\n' \
        "$SYNVEDA_FAKE_PROJECT" "$volume_key" "$SYNVEDA_FAKE_PROJECT" \
        "$volume_key" "$volume_key"
      ;;
    drift-after-down)
      if grep -q ' <down>' "$SYNVEDA_FAKE_CALL_LOG"; then
        printf '%s_%s|foreign|local|null|%s|%s|cpr-45|%s\n' \
          "$SYNVEDA_FAKE_PROJECT" "$volume_key" "$SYNVEDA_FAKE_PROJECT" \
          "$volume_key" "$volume_key"
      else
        printf '%s_%s|local|local|null|%s|%s|cpr-45|%s\n' \
          "$SYNVEDA_FAKE_PROJECT" "$volume_key" "$SYNVEDA_FAKE_PROJECT" \
          "$volume_key" "$volume_key"
      fi
      ;;
  esac
  exit 0
fi
case " $* " in
  *" build --builder default "*)
    printf 'buildx <%s>\n' "$BUILDX_CONFIG" >> "$SYNVEDA_FAKE_CALL_LOG"
    : > "$BUILDX_CONFIG/fake-state"
    if [ "\${SYNVEDA_FAKE_BLOCK_BUILD:-0}" = 1 ]; then
      : > "$SYNVEDA_FAKE_BUILD_ENTERED"
      while [ ! -f "$SYNVEDA_FAKE_BUILD_RELEASE" ]; do /bin/sleep 0.02; done
    fi
    [ "\${SYNVEDA_FAKE_BUILD_FAIL:-0}" = 0 ] || exit 42
    ;;
  *" restart "*)
    [ "\${SYNVEDA_FAKE_RESTART_FAIL:-0}" = 0 ] || exit 42
    ;;
  *" up "*)
    case " $* " in
      *" --no-deps --force-recreate browser-acceptance "*)
        [ "\${SYNVEDA_FAKE_BROWSER_UP_FAIL:-0}" = 0 ] || exit 43
        ;;
    esac
    case " $* " in
      *" --pull never "*" --force-recreate gateway worker "*)
        printf 'product-image <%s>\n' "$SYNVEDA_PRODUCT_IMAGE" >> "$SYNVEDA_FAKE_CALL_LOG"
        upgrade_transition_count=$(grep -c \
          ' <up> <--no-build> <--pull> <never> <--detach> <--wait> .* <gateway> <worker>' \
          "$SYNVEDA_FAKE_CALL_LOG" || true)
        [ "\${SYNVEDA_FAKE_UPGRADE_UP_FAIL_AT:-0}" != "$upgrade_transition_count" ] || \
          exit 51
        case "\${SYNVEDA_FAKE_UPGRADE_UP_FAIL_FROM:-0}" in
          0) ;;
          *) [ "$upgrade_transition_count" -lt "$SYNVEDA_FAKE_UPGRADE_UP_FAIL_FROM" ] || exit 51 ;;
        esac
        ;;
    esac
    if [ "\${SYNVEDA_FAKE_BLOCK_UP:-0}" = 1 ]; then
      : > "$SYNVEDA_FAKE_UP_ENTERED"
      while [ ! -f "$SYNVEDA_FAKE_UP_RELEASE" ]; do /bin/sleep 0.02; done
    fi
    ;;
esac
exit 0
`,
  );
  const fakeNode = join(bin, "node");
  executable(
    fakeNode,
    `#!/bin/sh
set -eu
[ "\${1:-}" = --use-bundled-ca ] || exit 96
shift
if [ "\${NODE_OPTIONS+x}" = x ] || [ "\${NODE_EXTRA_CA_CERTS+x}" = x ] ||
  [ "\${NODE_TLS_REJECT_UNAUTHORIZED+x}" = x ] ||
  [ "\${NODE_USE_SYSTEM_CA+x}" = x ] || [ "\${NODE_USE_ENV_PROXY+x}" = x ] ||
  [ "\${SSL_CERT_FILE+x}" = x ] ||
  [ "\${SSL_CERT_DIR+x}" = x ] || [ "\${OPENSSL_CONF+x}" = x ] ||
  [ "\${OPENSSL_CONF_INCLUDE+x}" = x ] || [ "\${OPENSSL_MODULES+x}" = x ] ||
  [ "\${OPENSSL_ENGINES+x}" = x ]; then
  exit 95
fi
case "$1" in
  */monotonic-seconds.mjs)
    if [ -n "\${SYNVEDA_FAKE_CLOCK_FILE:-}" ]; then
      IFS= read -r now < "$SYNVEDA_FAKE_CLOCK_FILE"
      printf '%s\n' "$now"
      printf '%s\n' "$((now + SYNVEDA_FAKE_CLOCK_STEP))" > "$SYNVEDA_FAKE_CLOCK_FILE"
      exit 0
    fi
    exec ${JSON.stringify(process.execPath)} "$@"
    ;;
  */run-with-deadline.mjs)
    printf 'deadline <%s>\n' "$3" >> "$SYNVEDA_FAKE_CALL_LOG"
    if [ -n "\${SYNVEDA_FAKE_RUNNER_PID_FILE:-}" ]; then
      printf '%s\n' "$$" > "$SYNVEDA_FAKE_RUNNER_PID_FILE"
    fi
    if [ "\${SYNVEDA_FAKE_RUNNER_125:-0}" = 1 ]; then exit 125; fi
    if [ "\${SYNVEDA_FAKE_BUILD_TIMEOUT:-0}" = 1 ]; then
      case " $* " in
        *" build --builder default "*)
          runner_path=$1
          shift 3
          exec ${JSON.stringify(process.execPath)} "$runner_path" --seconds 1 "$@"
          ;;
      esac
    fi
    exec ${JSON.stringify(process.execPath)} "$@"
    ;;
  */check-compose-assets.mjs)
    printf 'node' >> "$SYNVEDA_FAKE_CALL_LOG"
    for argument in "$@"; do printf ' <%s>' "$argument" >> "$SYNVEDA_FAKE_CALL_LOG"; done
    printf '\n' >> "$SYNVEDA_FAKE_CALL_LOG"
    case " $* " in
      *" --state absent "*)
        [ "\${SYNVEDA_FAKE_ABSENT_ASSET_STATUS:-0}" = 0 ] ||
          exit "$SYNVEDA_FAKE_ABSENT_ASSET_STATUS"
        ;;
      *" --state converged "*)
        [ "\${SYNVEDA_FAKE_CONVERGED_ASSET_STATUS:-0}" = 0 ] ||
          exit "$SYNVEDA_FAKE_CONVERGED_ASSET_STATUS"
        ;;
    esac
    exit 0
    ;;
  */check-browser-seccomp.mjs)
    printf 'node' >> "$SYNVEDA_FAKE_CALL_LOG"
    for argument in "$@"; do printf ' <%s>' "$argument" >> "$SYNVEDA_FAKE_CALL_LOG"; done
    printf '\n' >> "$SYNVEDA_FAKE_CALL_LOG"
    exec ${JSON.stringify(process.execPath)} "$@"
    ;;
  */check-host-resolution.mjs|*/check-network-preflight.mjs|*/check-runtime-smoke.mjs)
    printf 'node' >> "$SYNVEDA_FAKE_CALL_LOG"
    for argument in "$@"; do printf ' <%s>' "$argument" >> "$SYNVEDA_FAKE_CALL_LOG"; done
    printf '\n' >> "$SYNVEDA_FAKE_CALL_LOG"
    if [ "\${SYNVEDA_FAKE_REAL_HOST_CHECK:-0}" = 1 ]; then
      case "$1" in
        */check-host-resolution.mjs) exec ${JSON.stringify(process.execPath)} "$@" ;;
      esac
    fi
    case " $* " in
      *" --print-docker-endpoint true "*)
        printf '%s\n' "\${SYNVEDA_FAKE_LOCAL_DOCKER_ENDPOINT:-unix:///var/run/docker.sock}"
        ;;
    esac
    exit 0
    ;;
  */manage-hosts-file.mjs)
    case " $* " in
      *" plan "*) exec ${JSON.stringify(process.execPath)} "$@" ;;
    esac
    printf 'node' >> "$SYNVEDA_FAKE_CALL_LOG"
    for argument in "$@"; do printf ' <%s>' "$argument" >> "$SYNVEDA_FAKE_CALL_LOG"; done
    printf '\n' >> "$SYNVEDA_FAKE_CALL_LOG"
    fake_hosts_status=\${SYNVEDA_FAKE_HOSTS_STATUS:-installed}
    case " $* " in
      *" --expect installed "*)
        [ "$fake_hosts_status" = installed ] || {
          printf 'hosts-file: development hosts mapping is absent, expected installed\n' >&2
          exit 78
        }
        ;;
      *" --expect absent "*)
        [ "$fake_hosts_status" = absent ] || {
          printf 'hosts-file: development hosts mapping is installed, expected absent\n' >&2
          exit 78
        }
        ;;
    esac
    printf 'development hosts mapping is %s\n' "$fake_hosts_status"
    exit 0
    ;;
  */check-tls-inputs.mjs)
    printf 'node' >> "$SYNVEDA_FAKE_CALL_LOG"
    for argument in "$@"; do printf ' <%s>' "$argument" >> "$SYNVEDA_FAKE_CALL_LOG"; done
    printf '\n' >> "$SYNVEDA_FAKE_CALL_LOG"
    if [ "\${SYNVEDA_FAKE_FAIL_TLS_CHECK:-0}" = 1 ]; then exit 91; fi
    exec ${JSON.stringify(process.execPath)} "$@"
    ;;
esac
exec ${JSON.stringify(process.execPath)} "$@"
`,
  );
  executable(
    join(bin, "env"),
    `#!/bin/sh
set -eu
if [ -n "\${SYNVEDA_FAKE_AUTHORITY_CHILD_PID_FILE:-}" ]; then
  for argument in "$@"; do
    case "$argument" in
      */generate-secrets.sh)
        printf '%s\n' "$$" > "$SYNVEDA_FAKE_AUTHORITY_CHILD_PID_FILE"
        if [ "\${SYNVEDA_FAKE_BLOCK_AUTHORITY_ENV:-0}" = 1 ]; then
          if [ "\${SYNVEDA_FAKE_AUTHORITY_IGNORE_SIGNALS:-0}" = 1 ]; then
            trap '' HUP INT TERM
          fi
          : > "$SYNVEDA_FAKE_AUTHORITY_ENV_ENTERED"
          while [ ! -f "$SYNVEDA_FAKE_AUTHORITY_ENV_RELEASE" ]; do :; done
        fi
        break
        ;;
    esac
  done
fi
exec ${JSON.stringify(REAL_ENV)} "$@"
`,
  );
  executable(
    join(bin, "openssl"),
    `#!/bin/sh
set -eu
if [ "\${SYNVEDA_FAKE_BLOCK_OPENSSL:-0}" = 1 ]; then
  : > "$SYNVEDA_FAKE_OPENSSL_ENTERED"
  while [ ! -f "$SYNVEDA_FAKE_OPENSSL_RELEASE" ]; do /bin/sleep 0.02; done
fi
exec ${JSON.stringify(REAL_OPENSSL)} "$@"
`,
  );
  const fakeRm = join(bin, "rm");
  executable(
    fakeRm,
    `#!/bin/sh
set -eu
if [ "\${SYNVEDA_FAKE_BLOCK_ASSET_CLEANUP:-0}" = 1 ]; then
  for argument in "$@"; do
    case "$argument" in
      */synveda-compose-assets.*)
        : > "$SYNVEDA_FAKE_CLEANUP_ENTERED"
        while [ ! -f "$SYNVEDA_FAKE_CLEANUP_RELEASE" ]; do /bin/sleep 0.02; done
        ;;
    esac
  done
fi
exec /bin/rm "$@"
`,
  );
  const runtime = join(scratch, project);
  mkdirSync(runtime, { mode: 0o700 });
  const secrets = join(runtime, "secrets");
  const authority = join(runtime, "database-authority");
  const gate = join(runtime, "keycloak-public-gate");
  const issuer = join(runtime, "issuers.json");
  return {
    scratch,
    bin,
    log,
    fakeDocker,
    runtime,
    secrets,
    authority,
    gate,
    issuer,
    project,
    suffix,
    runtimeKind,
  };
}

function environment(state, extra = {}) {
  const clean = { ...process.env };
  for (const name of Object.keys(clean)) {
    if (name.startsWith("SYNVEDA_") || name.startsWith("COMPOSE_")) delete clean[name];
  }
  for (const name of HOST_TRUST_CONTROLS) delete clean[name];
  for (const name of HOST_BUILD_CONTROLS) delete clean[name];
  for (const name of [
    "DATABASE_URL",
    "POSTGRES_PASSWORD",
    "KC_DB_PASSWORD",
    "KC_BOOTSTRAP_ADMIN_USERNAME",
    "KC_BOOTSTRAP_ADMIN_PASSWORD",
    "DOCKER_CONFIG",
    "DOCKER_AUTH_CONFIG",
  ]) {
    delete clean[name];
  }
  return {
    ...clean,
    PATH: `${state.bin}:${clean.PATH}`,
    TMPDIR: state.scratch,
    SYNVEDA_DOCKER_BIN: state.fakeDocker,
    SYNVEDA_FAKE_CALL_LOG: state.log,
    SYNVEDA_FAKE_PROJECT: state.project,
    SYNVEDA_COMPOSE_RUNTIME: state.runtimeKind,
    SYNVEDA_POSTGRES_MODE: "bundled",
    SYNVEDA_OIDC_MODE: "bundled",
    SYNVEDA_COMPOSE_PROFILES: "demo",
    SYNVEDA_COMPOSE_PROJECT_SUFFIX: state.suffix,
    SYNVEDA_COMPOSE_IPV4_POOL: "10.231.44.0/24",
    SYNVEDA_SECRETS_DIR: state.secrets,
    SYNVEDA_DATABASE_AUTHORITY_DIR: state.authority,
    SYNVEDA_KEYCLOAK_PUBLIC_GATE_DIR: state.gate,
    SYNVEDA_OIDC_ISSUERS_FILE: state.issuer,
    ...(state.runtimeKind === "reference"
      ? {
          SYNVEDA_PUBLIC_SCHEME: "https",
          SYNVEDA_APP_HOST: "app.lifecycle.example",
          SYNVEDA_AUTH_HOST: "auth.lifecycle.example",
          SYNVEDA_PRODUCT_IMAGE: `registry.lifecycle.example/synveda/product@${DIGEST}`,
          SYNVEDA_POSTGRES_IMAGE: `registry.lifecycle.example/synveda/postgres@${DIGEST}`,
          SYNVEDA_KEYCLOAK_IMAGE: `registry.lifecycle.example/synveda/keycloak@${DIGEST}`,
          SYNVEDA_CADDY_IMAGE: `registry.lifecycle.example/synveda/proxy@${DIGEST}`,
          SYNVEDA_BROWSER_IMAGE:
            `registry.lifecycle.example/synveda/browser-acceptance@${DIGEST}`,
          SYNVEDA_PROMETHEUS_IMAGE:
            `registry.lifecycle.example/synveda/prometheus@${DIGEST}`,
        }
      : {}),
    ...extra,
  };
}

function run(state, action, extra = {}, args = []) {
  return spawnSync(WRAPPER, [action, ...args], {
    cwd: ROOT,
    env: environment(state, extra),
    encoding: "utf8",
  });
}

function runWithoutEnvironment(state, action, names, extra = {}) {
  const env = environment(state, extra);
  for (const name of names) delete env[name];
  return spawnSync(WRAPPER, [action], { cwd: ROOT, env, encoding: "utf8" });
}

function prepareReferenceFixture(state) {
  assert.equal(state.runtimeKind, "reference");
  const preparedEnvironment = environment(state);
  for (const script of [SECRET_GENERATOR, ISSUER_GENERATOR]) {
    const result = spawnSync(script, ["--if-missing"], {
      cwd: ROOT,
      env: preparedEnvironment,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
  }
  const tls = generateTestTlsChain({
    commonName: "app.lifecycle.example",
    sanHosts: ["app.lifecycle.example", "auth.lifecycle.example"],
  });
  writeFileSync(join(state.secrets, "tls_cert"), tls.certificateChain, { mode: 0o600 });
  writeFileSync(join(state.secrets, "tls_key"), tls.privateKey, { mode: 0o600 });
  chmodSync(join(state.secrets, "tls_cert"), 0o600);
  chmodSync(join(state.secrets, "tls_key"), 0o600);
}

function upgradeEnvironment() {
  const starting = `registry.lifecycle.example/synveda/product-starting@${DIGEST}`;
  const candidate = `registry.lifecycle.example/synveda/product-candidate@${CANDIDATE_DIGEST}`;
  return {
    SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
    SYNVEDA_PRODUCT_STARTING_IMAGE: starting,
    SYNVEDA_PRODUCT_IMAGE: candidate,
    SYNVEDA_FAKE_STARTING_PRODUCT_IMAGE: starting,
    SYNVEDA_FAKE_CANDIDATE_PRODUCT_IMAGE: candidate,
  };
}

function prepareExternalPostgresFixture(state) {
  mkdirSync(state.secrets, { recursive: true, mode: 0o700 });
  chmodSync(state.secrets, 0o700);
  const directorySecrets = join(state.secrets, "oidc-directory");
  mkdirSync(directorySecrets, { mode: 0o700 });
  chmodSync(directorySecrets, 0o700);
  const roleUrls = {
    synveda_migrator_database_url:
      "postgresql://synveda_migrator:migrator-secret@database.lifecycle.example:5432/synveda?sslmode=verify-full&sslrootcert=/run/secrets/postgres_root_ca",
    synveda_gateway_database_url:
      "postgresql://synveda_gateway:gateway-secret@database.lifecycle.example:5432/synveda?sslmode=verify-full&sslrootcert=/run/secrets/postgres_root_ca",
    synveda_worker_database_url:
      "postgresql://synveda_worker:worker-secret@database.lifecycle.example:5432/synveda?sslmode=verify-full&sslrootcert=/run/secrets/postgres_root_ca",
  };
  const inputs = {
    ...roleUrls,
    synveda_kms_key: "11".repeat(32),
    synveda_kms_key_ref: "compose/external",
    postgres_root_ca: "-----BEGIN CERTIFICATE-----\nfixture\n-----END CERTIFICATE-----",
  };
  if (state.runtimeKind === "reference") {
    const tls = generateTestTlsChain({
      commonName: "app.lifecycle.example",
      sanHosts: ["app.lifecycle.example"],
    });
    inputs.tls_cert = tls.certificateChain.trimEnd();
    inputs.tls_key = tls.privateKey.trimEnd();
  }
  for (const [name, value] of Object.entries(inputs)) {
    writeFileSync(join(state.secrets, name), `${value}\n`, { mode: 0o600 });
    chmodSync(join(state.secrets, name), 0o600);
  }
  writeFileSync(
    state.issuer,
    `${JSON.stringify([
      {
        issuer: "https://identity.lifecycle.example/realms/synveda",
        client_id: "synveda",
        audience: "synveda-api",
        tenant: { static: { tenant_id: "019b53c0-7c00-7000-8000-000000000045" } },
        login_scopes: ["openid", "profile", "email"],
      },
    ])}\n`,
    { mode: 0o600 },
  );
  chmodSync(state.issuer, 0o600);
  return {
    SYNVEDA_POSTGRES_MODE: "external",
    SYNVEDA_OIDC_MODE: "external",
    SYNVEDA_COMPOSE_PROFILES: "",
    SYNVEDA_OIDC_ISSUER: "https://identity.lifecycle.example/realms/synveda",
    SYNVEDA_DATABASE_ROLES_FILE: join(
      ROOT,
      "deploy/compose/configs/database/roles.external-oidc.json",
    ),
    SYNVEDA_DATABASE_EXPECTED_HOST: "database.lifecycle.example",
    SYNVEDA_DATABASE_EXPECTED_PORT: "5432",
    SYNVEDA_DATABASE_EXPECTED_NAME: "synveda",
  };
}

function recoveryRoots(state) {
  const database = join(state.scratch, "database-backups");
  const secrets = join(state.scratch, "recovery-secrets");
  for (const directory of [database, secrets]) {
    mkdirSync(directory, { mode: 0o700 });
    chmodSync(directory, 0o700);
  }
  return {
    database,
    secrets,
    environment: {
      SYNVEDA_DATABASE_BACKUP_ROOT: database,
      SYNVEDA_RECOVERY_SECRETS_ROOT: secrets,
    },
  };
}

/** Requires each marker, a literal or a pattern, to appear in `calls` after the one before it. */
function assertCallOrder(calls, markers) {
  const positions = markers.map((marker) => typeof marker === "string" ? calls.indexOf(marker) : calls.search(marker));
  assert.ok(positions.every((index, position) => index >= 0 && (position === 0 || index > positions[position - 1])), calls);
}

function privateDirectoryForLifecycleTest(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  chmodSync(path, 0o700);
}

function ambientHostTrust(sentinel = "cpr45-private-host-trust-sentinel") {
  return Object.fromEntries(HOST_TRUST_CONTROLS.map((name) => [name, sentinel]));
}

function ambientHostBuild(sentinel = "cpr45-private-host-build-sentinel") {
  return Object.fromEntries(HOST_BUILD_CONTROLS.map((name) => [name, sentinel]));
}

const PITR_CIPHER = "c".repeat(48);
const PITR_CONFIG = `[global]
repo1-type=s3
repo1-path=/synveda/test-project
repo1-s3-bucket=backup-bucket
repo1-s3-endpoint=s3.example.test
repo1-s3-region=eu-west-2
repo1-s3-key=access-id
repo1-s3-key-secret=private-key-sentinel
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=${PITR_CIPHER}
repo1-storage-verify-tls=y
[synveda]
pg1-path=/var/lib/postgresql/data
`;
const PITR_SYSTEM_ID = "7699557602753359914";
const PITR_INFO = `[{"archive":[{"database":{"id":1,"repo-key":1},"id":"17-1","max":"000000010000000000000007","min":"000000010000000000000001"}],"backup":[{"archive":{"start":"000000010000000000000004","stop":"000000010000000000000004"},"backrest":{"format":5,"version":"2.59.1"},"database":{"id":1,"repo-key":1},"error":false,"info":{"delta":1,"repository":{"delta":1,"size":1},"size":1},"label":"20261022-181600F","lsn":{"start":"0/4000028","stop":"0/4000120"},"prior":null,"reference":null,"timestamp":{"start":1792692960,"stop":1792692965},"type":"full"}],"cipher":"aes-256-cbc","db":[{"id":1,"repo-key":1,"system-id":${PITR_SYSTEM_ID},"version":"17"}],"name":"synveda","repo":[{"cipher":"aes-256-cbc","key":1,"status":{"code":0,"message":"ok"}}],"status":{"code":0,"lock":{"backup":{"held":false},"restore":{"held":false}},"message":"ok"}}]`;

function pitrListing(numbers) {
  return JSON.stringify(Object.fromEntries(numbers.map((number) => [
    `0000000100000000/0000000100000000${number.toString(16).toUpperCase().padStart(8, "0")}-${"a".repeat(40)}.gz`,
    { type: "file", size: 16512, time: 1 },
  ])));
}

/** Gives a prepared PITR project a private repository CA, returning its path. */
function enablePitrCa(runtime) {
  const ca = join(runtime, "pgbackrest-ca.pem");
  writeFileSync(ca, generateTestTlsChain({ commonName: "s3.example.test", sanHosts: ["s3.example.test"] }).certificateChain, { mode: 0o600 });
  chmodSync(ca, 0o600);
  writeFileSync(join(runtime, "pgbackrest.conf"), PITR_CONFIG.replace(
    "repo1-storage-verify-tls=y\n",
    "repo1-storage-verify-tls=y\nrepo1-storage-ca-file=/var/run/postgresql/pgbackrest-ca.pem\n",
  ));
  return ca;
}

function preparePitrProject(state, { generate = true } = {}) {
  if (generate) {
    const generated = spawnSync(SECRET_GENERATOR, ["--if-missing"], {
      cwd: ROOT,
      env: environment(state),
      encoding: "utf8",
    });
    assert.equal(generated.status, 0, generated.stderr);
  }
  mkdirSync(state.runtime, { recursive: true, mode: 0o700 });
  const config = join(state.runtime, "pgbackrest.conf");
  writeFileSync(config, PITR_CONFIG, { mode: 0o600 });
  chmodSync(config, 0o600);
  return config;
}

function pitrInputs(source, listing = Array.from({ length: 32 }, (_, index) => index + 1)) {
  const root = join(source.scratch, "pitr-inputs");
  privateDirectoryForLifecycleTest(root);
  const custody = join(source.scratch, "pitr-custody");
  const marks = join(source.scratch, "pitr-marks");
  const keyHome = join(source.scratch, "custodian");
  for (const directory of [custody, marks, keyHome]) privateDirectoryForLifecycleTest(directory);
  const key = join(keyHome, "custody.key");
  writeFileSync(key, `${"e".repeat(64)}\n`, { mode: 0o600 });
  chmodSync(key, 0o600);
  const kekRef = readFileSync(join(source.secrets, "synveda_kms_key_ref"), "utf8").trim();
  const files = {
    info: PITR_INFO,
    listing: pitrListing(listing),
    metadata: [
      `system_identifier=${PITR_SYSTEM_ID}`, "server_version_num=170011", "wal_segment_size=16MB",
      "pgvector=0.8.7", "schema_head=12", `migration_ledger_sha256=${"d".repeat(64)}`,
      "databases=keycloak,synveda", `kek_refs=${kekRef}`, "deployment_key_generations=1",
      "tenant_key_generations=1", "",
    ].join("\n"),
  };
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(root, name), value, { mode: 0o600 });
  }
  return {
    custody,
    marks,
    key,
    environment: {
      SYNVEDA_PITR_ENABLED: "true",
      SYNVEDA_RECOVERY_SECRETS_ROOT: custody,
      SYNVEDA_PITR_MARK_ROOT: marks,
      SYNVEDA_RECOVERY_CUSTODY_KEY_FILE: key,
      SYNVEDA_RECOVERY_CUSTODIAN: "ops-escrow-1",
      SYNVEDA_FAKE_PITR_INFO: join(root, "info"),
      SYNVEDA_FAKE_PITR_LISTING: join(root, "listing"),
      SYNVEDA_FAKE_PITR_METADATA: join(root, "metadata"),
      SYNVEDA_FAKE_PITR_STAGED_CONFIG: join(source.runtime, "pgbackrest.conf"),
      SYNVEDA_FAKE_PITR_STAGED_CA: join(source.runtime, "pgbackrest-ca.pem"),
    },
  };
}

function pitrState(inputs, path = inputs.environment.SYNVEDA_FAKE_PITR_INFO) {
  return JSON.parse(readFileSync(path, "utf8").replace(/"system-id":(\d+)/, '"system-id":"$1"'))[0];
}

// A sealed PITR project whose fake keeps a second repository path's state
// apart, with a replacement configuration for it held outside the project.
function prepareRepositoryMove(state) {
  preparePitrProject(state);
  const inputs = pitrInputs(state);
  const installed = join(state.runtime, "pgbackrest.conf");
  const staged = join(state.scratch, "staged-pgbackrest.conf");
  copyFileSync(installed, staged);
  chmodSync(staged, 0o600);
  const original = readFileSync(installed, "utf8");
  const held = join(state.scratch, "replacements");
  privateDirectoryForLifecycleTest(held);
  const replacementConfig = join(held, "pgbackrest.conf");
  const moved = original.replace("/synveda/test-project", "/synveda/test-project-2").replace(PITR_CIPHER, "m".repeat(48));
  writeFileSync(replacementConfig, moved, { mode: 0o600 });
  const environment = {
    ...inputs.environment,
    SYNVEDA_FAKE_PITR_STAGED_CONFIG: staged,
    SYNVEDA_FAKE_PITR_INSTALLED_CONFIG: installed,
    SYNVEDA_FAKE_PITR_MOVED_PATH: "/synveda/test-project-2",
    SYNVEDA_FAKE_PITR_MOVED_INFO: join(state.scratch, "moved-info"),
  };
  const seal = (generation, extra = {}) =>
    run(state, "pitr-seal", { ...environment, SYNVEDA_CUSTODY_GENERATION: generation, ...extra });
  assert.equal(run(state, "up", environment).status, 0);
  assert.equal(seal("gen-1").status, 0);
  return { inputs, installed, staged, original, held, replacementConfig, moved, environment, seal };
}

// A passing pitr-drill.sh record of a generation, finished secondsAgo ago.
function writeDrillRecord(drills, { project, generation, backupLabel, name, secondsAgo, supersededVerify = [] }) {
  const finishedAt = new Date(Date.now() - secondsAgo * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  writeFileSync(join(drills, `${generation}-${name}.json`), `${JSON.stringify({
    format: "synveda-pitr-drill-v4", source_project: project, generation, backup_label: backupLabel,
    target_project: `synveda-development-${name}`, recovery_target: "latest", started_at: finishedAt,
    finished_at: finishedAt, passed_at: finishedAt, duration_seconds: 600, repository_verify: "passed",
    repository_verify_seconds: 30, result: "passed", exit_status: 0, cleanup_status: 0,
    generation_created_at: "2026-10-22T18:15:00Z", generation_age_seconds: 1, superseded_verify: supersededVerify,
  })}\n`);
}

function writePitrState(path, stanza) {
  writeFileSync(path, JSON.stringify([stanza]).replace(/"system-id":"(\d+)"/, '"system-id":$1'), { mode: 0o600 });
  return path;
}

function generationName(custody, generation) {
  return createHash("sha256").update(readFileSync(join(custody, generation, "binding.json"))).digest("hex");
}

test("a custody generation is sealed in a writer-stopped ceremony that binds its first backup", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    const config = preparePitrProject(state);
    const inputs = pitrInputs(state);
    const up = run(state, "up", { SYNVEDA_PITR_ENABLED: "true" });
    assert.equal(up.status, 0, up.stderr);
    const kms = readFileSync(join(state.secrets, "synveda_kms_key"), "utf8").trim();
    const unsealed = run(state, "pitr-backup", inputs.environment);
    assert.equal(unsealed.status, 78, unsealed.stderr);
    assert.match(unsealed.stderr, /no custody generation is sealed for this project; run pitr-seal first/);

    writeFileSync(state.log, "");
    rmSync(inputs.marks, { recursive: true });
    const sealed = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" });
    assert.equal(sealed.status, 0, sealed.stderr);
    assert.match(sealed.stdout, /custody generation gen-1 sealed .* at 0\/8000090; base backup 20261022-181700F is bound to it/);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.postgres\.pitr\.dev\.yaml/);
    assert.match(calls, /compose\.postgres\.pitr\.yaml/);
    assert.match(calls, /compose\.recovery-custody\.yaml/);
    assert.match(calls, /<--pg1-user=synveda_owner> .*<stanza-create>/);
    assertCallOrder(calls, [
      "<stanza-create>",
      "<check>",
      "<stop> <--timeout> <210> <gateway> <worker> <keycloak-realm-convergence> <keycloak>",
      "pg_create_restore_point('synveda.ceremony')",
      "<--start-fast> <--no-expire-auto> <--type=full> <backup>",
      "<recovery-custody-seal>",
      "<recovery-custody-open>",
      "<--repo=1> <--set=20261022-181700F> <--annotation=synveda-generation=",
      "<--no-recreate> <keycloak> <keycloak-realm-convergence> <worker> <gateway>",
    ]);
    assert.doesNotMatch(calls, /<--pg1-path=[^>]*>[^\n]*<annotate>/);
    const generation = join(inputs.custody, "gen-1");
    assert.deepEqual(readdirSync(generation).sort(), ["binding.json", "custody.svrc"]);
    const binding = JSON.parse(readFileSync(join(generation, "binding.json"), "utf8"));
    assert.equal(binding.format, "synveda-pitr-custody-v2");
    assert.equal(binding.generation, "gen-1");
    assert.equal(binding.ceremony_lsn, "0/8000090");
    assert.equal(binding.database.system_identifier, PITR_SYSTEM_ID);
    assert.equal(binding.custodian, "ops-escrow-1");
    const bound = pitrState(inputs).backup.at(-1);
    assert.equal(bound.label, "20261022-181700F");
    assert.equal(bound.annotation["synveda-generation"], generationName(inputs.custody, "gen-1"));
    assert.match(bound.annotation["synveda-binding-mac"], /^[0-9a-f]{64}$/);
    assert.doesNotMatch(
      `${sealed.stdout}${sealed.stderr}${calls}${JSON.stringify(binding)}`,
      new RegExp(`private-key-sentinel|${PITR_CIPHER}|${kms}`),
    );
    assert.deepEqual(
      readdirSync(state.scratch).filter((name) => name.startsWith("synveda-pitr")),
      [],
      "plaintext custody stages must not survive the lifecycle",
    );

    const repeated = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" });
    assert.equal(repeated.status, 73, repeated.stderr);
    assert.match(repeated.stderr, /never overwritten/);
    writeFileSync(state.log, "");
    const unchanged = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-2" });
    assert.equal(unchanged.status, 78, unchanged.stderr);
    assert.match(unchanged.stderr, /escrowed entries and repository are unchanged since custody generation gen-1/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<stop>|<backup>/, "a refused seal never stops writers");
    for (const [name, extra, pattern] of [
      ["generation", { SYNVEDA_CUSTODY_GENERATION: "" }, /SYNVEDA_CUSTODY_GENERATION/],
      ["custodian", { SYNVEDA_RECOVERY_CUSTODIAN: "" }, /SYNVEDA_RECOVERY_CUSTODIAN/],
      ["spaced custodian", { SYNVEDA_RECOVERY_CUSTODIAN: "ops team" }, /SYNVEDA_RECOVERY_CUSTODIAN/],
      ["long custodian", { SYNVEDA_RECOVERY_CUSTODIAN: "o".repeat(65) }, /SYNVEDA_RECOVERY_CUSTODIAN/],
      ["key", { SYNVEDA_RECOVERY_CUSTODY_KEY_FILE: "" }, /SYNVEDA_RECOVERY_CUSTODY_KEY_FILE/],
      ["in-repository key", { SYNVEDA_RECOVERY_CUSTODY_KEY_FILE: join(ROOT, "custody.key") }, /outside the repository/],
    ]) {
      writeFileSync(state.log, "");
      const refused = run(state, "pitr-seal", { SYNVEDA_CUSTODY_GENERATION: "gen-3", ...inputs.environment, ...extra });
      assert.notEqual(refused.status, 0, name);
      assert.match(refused.stderr, pattern, name);
      assert.doesNotMatch(readFileSync(state.log, "utf8"), /<stop>/, name);
    }

    // Scheduled backups never hold the custodian key.
    writeFileSync(state.log, "");
    const scheduled = runWithoutEnvironment(
      state, "pitr-backup", ["SYNVEDA_RECOVERY_CUSTODY_KEY_FILE", "SYNVEDA_RECOVERY_CUSTODIAN"], inputs.environment,
    );
    assert.equal(scheduled.status, 0, scheduled.stderr);
    assert.match(scheduled.stdout, /base backup 20261022-181800F bound to custody generation gen-1/);
    const scheduledCalls = readFileSync(state.log, "utf8");
    assert.doesNotMatch(scheduledCalls, /compose\.recovery-custody\.yaml|recovery-custody-|<stop>|<stanza-create>/);
    assert.ok(scheduledCalls.indexOf("<backup>") < scheduledCalls.indexOf("<annotate>"), scheduledCalls);
    const backups = pitrState(inputs).backup;
    assert.deepEqual(
      backups.map((entry) => entry.annotation?.["synveda-generation"] ?? null),
      [null, generationName(inputs.custody, "gen-1"), generationName(inputs.custody, "gen-1")],
    );
    assert.notEqual(backups[1].annotation["synveda-binding-mac"], backups[2].annotation["synveda-binding-mac"]);

    writeFileSync(join(state.secrets, "keycloak_convergence_admin_password"), `${"a".repeat(64)}\n`, { mode: 0o600 });
    writeFileSync(state.log, "");
    const drifted = run(state, "pitr-backup", inputs.environment);
    assert.equal(drifted.status, 78, drifted.stderr);
    assert.match(drifted.stderr, /escrowed entries changed after custody generation gen-1 was sealed; seal a new generation with pitr-seal/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<check>|<backup>/);

    // A ceremony that fails after the writer stop keeps writers stopped and
    // the lock held, publishes nothing, and stays open: nothing but a rerun
    // of the seal may start writers again.
    writeFileSync(state.log, "");
    const interrupted = run(state, "pitr-seal", {
      ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-2", SYNVEDA_FAKE_CUSTODY_OPEN_FAIL: "1",
    });
    assert.equal(interrupted.status, 59, interrupted.stderr);
    assert.match(interrupted.stderr, /custody ceremony for generation gen-2 stays open with the writers stopped/);
    assert.match(interrupted.stderr, /down or reset takes the lock over/);
    const interruptedCalls = readFileSync(state.log, "utf8");
    assert.match(interruptedCalls, /<stop> <--timeout> <210> <gateway>/);
    assert.doesNotMatch(interruptedCalls, /<--no-recreate> <keycloak>/);
    assert.ok(!existsSync(join(inputs.custody, "gen-2")));
    const record = join(dirname(state.secrets), "pitr-ceremony.json");
    const opened = JSON.parse(readFileSync(record, "utf8"));
    assert.deepEqual(
      {
        format: opened.format, generation: opened.generation, replacement: opened.replacement_kek_ref,
        moved: opened.replacement_config_sha256,
      },
      { format: "synveda-pitr-ceremony-v2", generation: "gen-2", replacement: null, moved: null },
    );
    assert.equal(run(state, "down", inputs.environment).status, 0);
    for (const action of ["up", "pitr-backup"]) {
      const fenced = run(state, action, inputs.environment);
      assert.equal(fenced.status, 78, `${action}: ${fenced.stderr}`);
      assert.match(fenced.stderr, /a custody ceremony is open for .*; finish it by running pitr-seal again/, action);
    }
    const elsewhere = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-3" });
    assert.equal(elsewhere.status, 64, elsewhere.stderr);
    assert.match(elsewhere.stderr, /the open ceremony seals custody generation gen-2/);
    writeFileSync(state.log, "");
    const finished = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-2" });
    assert.equal(finished.status, 0, finished.stderr);
    assert.match(finished.stdout, new RegExp(`custody generation gen-2 sealed .* at ${opened.ceremony_lsn}; base backup 20261022-181900F is bound to it`));
    assert.match(finished.stdout, /leaves the writers stopped; run make compose-up/);
    const finishedCalls = readFileSync(state.log, "utf8");
    assert.match(finishedCalls, /<--no-deps> <--no-recreate> <postgres>/);
    assert.doesNotMatch(finishedCalls, /pg_create_restore_point|<backup>|<keycloak-realm-convergence> <worker> <gateway>\n/,
      "the rerun keeps the ceremony's position and backup and starts no writer");
    assert.ok(!existsSync(record));
    assert.equal(pitrState(inputs).backup.at(-1).annotation["synveda-generation"], generationName(inputs.custody, "gen-2"));
    assert.equal(run(state, "up", inputs.environment).status, 0);

    writeFileSync(config, PITR_CONFIG.replace("repo1-storage-verify-tls=y", "repo1-storage-verify-tls=n"));
    const insecure = run(state, "pitr-backup", inputs.environment);
    assert.equal(insecure.status, 78, insecure.stderr);
    assert.match(insecure.stderr, /pgBackRest S3 configuration was refused/);
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a restore mark needs a backup bound to the newest generation, its root and archived WAL", () => {
  const state = fixture();
  try {
    const config = preparePitrProject(state);
    const inputs = pitrInputs(state);
    assert.equal(run(state, "up", { SYNVEDA_PITR_ENABLED: "true" }).status, 0);
    const unsealed = run(state, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "point-0" });
    assert.equal(unsealed.status, 78, unsealed.stderr);
    assert.match(unsealed.stderr, /run pitr-seal first/);
    assert.equal(run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" }).status, 0);
    rmSync(inputs.marks, { recursive: true });
    const unrooted = run(state, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "point-1" });
    assert.equal(unrooted.status, 73, unrooted.stderr);
    assert.match(unrooted.stderr, /pitr-mark root is unavailable/);
    privateDirectoryForLifecycleTest(inputs.marks);
    const marked = run(state, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "point-1" });
    assert.equal(marked.status, 0, marked.stderr);
    const mark = JSON.parse(readFileSync(join(inputs.marks, "point-1.json"), "utf8"));
    assert.deepEqual(
      { name: mark.name, lsn: mark.lsn, wal: mark.wal },
      { name: "point-1", lsn: "0/B000090", wal: "00000001000000000000000B" },
    );
    const again = run(state, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "point-1" });
    assert.equal(again.status, 73, again.stderr);
    const invalid = run(state, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "Point;drop" });
    assert.equal(invalid.status, 64, invalid.stderr);
    const stanza = pitrState(inputs);
    for (const entry of stanza.backup) delete entry.annotation;
    const unbound = run(state, "pitr-mark", {
      ...inputs.environment,
      SYNVEDA_PITR_MARK: "point-2",
      SYNVEDA_FAKE_PITR_INFO: writePitrState(join(state.scratch, "unbound-info"), stanza),
    });
    assert.equal(unbound.status, 78, unbound.stderr);
    assert.match(unbound.stderr, /no backup is bound to custody generation gen-1 yet; run pitr-backup before marking/);

    // PostgreSQL keeps the configuration staged when it started until up
    // recreates it, and a repository change needs a new generation.
    const ca = enablePitrCa(state.runtime);
    const stagedCa = join(state.scratch, "staged-pgbackrest-ca.pem");
    writeFileSync(stagedCa, "CA staged before rotation\n");
    writeFileSync(state.log, "");
    const staleCa = run(state, "pitr-backup", { ...inputs.environment, SYNVEDA_FAKE_PITR_STAGED_CA: stagedCa });
    assert.notEqual(staleCa.status, 0, staleCa.stderr);
    assert.match(staleCa.stderr, /pgBackRest configuration or CA other than the project's; run make compose-up first/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<check>|<backup>/);
    rmSync(ca);
    writeFileSync(config, PITR_CONFIG);
    const staged = join(state.scratch, "staged-pgbackrest.conf");
    copyFileSync(config, staged);
    writeFileSync(config, PITR_CONFIG.replace("repo1-path=/synveda/test-project", "repo1-path=/synveda/test-project-moved"));
    const actions = [
      ["pitr-backup", {}],
      ["pitr-mark", { SYNVEDA_PITR_MARK: "point-3" }],
      ["pitr-seal", { SYNVEDA_CUSTODY_GENERATION: "gen-2" }],
    ];
    for (const [action, extra] of actions) {
      writeFileSync(state.log, "");
      const stale = run(state, action, { ...inputs.environment, ...extra, SYNVEDA_FAKE_PITR_STAGED_CONFIG: staged });
      assert.notEqual(stale.status, 0, `${action}: ${stale.stderr}`);
      assert.match(stale.stderr, /pgBackRest configuration or CA other than the project's; run make compose-up first/, action);
      assert.doesNotMatch(readFileSync(state.log, "utf8"), /<check>|<backup>|<stop>/, action);
    }
    for (const [action, extra] of actions) {
      writeFileSync(state.log, "");
      const moved = run(state, action, { ...inputs.environment, ...extra });
      assert.equal(moved.status, 78, `${action}: ${moved.stderr}`);
      assert.match(moved.stderr, /path changed after custody generation gen-1; restore that configuration and move the repository/, action);
      assert.doesNotMatch(readFileSync(state.log, "utf8"), /<check>|<backup>|<stop>/, action);
    }
    // A region change keeps the objects, so a seal takes it in place.
    writeFileSync(config, PITR_CONFIG.replace("repo1-s3-region=eu-west-2", "repo1-s3-region=eu-west-1"));
    const resealed = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-2" });
    assert.equal(resealed.status, 0, resealed.stderr);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a PITR seal under experimental Apalis stops and resumes the Apalis worker with the other writers", () => {
  const state = fixture();
  try {
    preparePitrProject(state);
    const inputs = pitrInputs(state);
    const apalis = { ...inputs.environment, SYNVEDA_COMPOSE_PROFILES: "apalis" };
    assert.equal(run(state, "up", apalis).status, 0);
    writeFileSync(state.log, "");
    const sealed = run(state, "pitr-seal", { ...apalis, SYNVEDA_CUSTODY_GENERATION: "gen-1" });
    assert.equal(sealed.status, 0, sealed.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /<stop> <--timeout> <210> <gateway> <worker> <keycloak-realm-convergence> <keycloak> <apalis-worker>/);
    assert.match(calls, /<--no-recreate> <keycloak> <keycloak-realm-convergence> <worker> <gateway> <apalis-worker>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a PITR seal whose binding fails stays open until a rerun binds the ceremony's own backup", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    preparePitrProject(state);
    const inputs = pitrInputs(state);
    assert.equal(run(state, "up", inputs.environment).status, 0);
    writeFileSync(state.log, "");
    const sealed = run(state, "pitr-seal", {
      ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1", SYNVEDA_FAKE_PITR_ANNOTATE_FAIL: "1",
    });
    assert.notEqual(sealed.status, 0, sealed.stderr);
    assert.match(sealed.stderr, /custody ceremony for generation gen-1 stays open/);
    assert.deepEqual(readdirSync(join(inputs.custody, "gen-1")).sort(), ["binding.json", "custody.svrc"]);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /<stop> <--timeout> <210> <gateway>/);
    assert.doesNotMatch(calls, /<--no-recreate> <keycloak>/, "writers stay stopped");
    assert.ok(existsSync(lock), "the seal keeps the project lock");

    const down = run(state, "down", inputs.environment);
    assert.equal(down.status, 0, down.stderr);
    assert.match(down.stderr, /took over the lock PID [0-9]+ kept after a definite Docker failure \(compose-pitr-binding\)/);
    writeFileSync(state.log, "");
    const finished = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" });
    assert.equal(finished.status, 0, finished.stderr);
    const rerun = readFileSync(state.log, "utf8");
    assert.doesNotMatch(rerun, /<backup>|recovery-custody-seal|pg_create_restore_point/);
    assert.match(rerun, /<--set=20261022-181700F> <--annotation=synveda-generation=/);
    assert.equal(pitrState(inputs).backup.at(-1).annotation["synveda-generation"], generationName(inputs.custody, "gen-1"));
    assert.equal(run(state, "up", inputs.environment).status, 0);
    const marked = run(state, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "after-seal" });
    assert.equal(marked.status, 0, marked.stderr);
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a KEK replacement runs inside the seal ceremony, installs the KEK after its rewrap and resumes on a rerun", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    preparePitrProject(state);
    const inputs = pitrInputs(state);
    assert.equal(run(state, "up", inputs.environment).status, 0);
    const held = join(state.scratch, "replacement-kek");
    privateDirectoryForLifecycleTest(held);
    const replacement = {
      SYNVEDA_KMS_REPLACEMENT_KEY_FILE: join(held, "kms_key"),
      SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE: join(held, "kms_key_ref"),
    };
    const replacementKey = `${"c".repeat(64)}\n`;
    writeFileSync(replacement.SYNVEDA_KMS_REPLACEMENT_KEY_FILE, replacementKey, { mode: 0o600 });
    writeFileSync(replacement.SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE, "local:replacement-1\n", { mode: 0o600 });
    const installedKey = readFileSync(join(state.secrets, "synveda_kms_key"), "utf8");
    const replace = (generation, extra = {}) =>
      run(state, "pitr-seal", { ...inputs.environment, ...replacement, SYNVEDA_CUSTODY_GENERATION: generation, ...extra });

    assert.equal(run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" }).status, 0);
    const standalone = run(state, "kek-rewrap", inputs.environment);
    assert.equal(standalone.status, 78, standalone.stderr);
    assert.match(standalone.stderr, /with PITR the KEK is replaced inside its seal ceremony/);
    const flagless = run(state, "kek-rewrap", { ...inputs.environment, SYNVEDA_PITR_ENABLED: "false" });
    assert.equal(flagless.status, 78, flagless.stderr);
    assert.match(flagless.stderr, /with PITR the KEK is replaced inside its seal ceremony/, "a PITR source refuses without the flag");
    writeFileSync(join(held, "same_ref"), readFileSync(join(state.secrets, "synveda_kms_key_ref")), { mode: 0o600 });
    writeFileSync(state.log, "");
    const sameRef = replace("gen-2", { SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE: join(held, "same_ref") });
    assert.equal(sameRef.status, 78, sameRef.stderr);
    assert.match(sameRef.stderr, /must both differ from the installed ones/);
    const inRepository = replace("gen-2", { SYNVEDA_KMS_REPLACEMENT_KEY_FILE: join(state.secrets, "synveda_kms_key") });
    assert.equal(inRepository.status, 78, inRepository.stderr);
    const linkedSecrets = join(state.scratch, "linked-secrets");
    symlinkSync(state.secrets, linkedSecrets);
    const throughLink = replace("gen-2", { SYNVEDA_KMS_REPLACEMENT_KEY_FILE: join(linkedSecrets, "synveda_kms_key") });
    assert.equal(throughLink.status, 78, throughLink.stderr);
    assert.match(throughLink.stderr, /held apart from the project secrets/, "a symlinked parent resolves before the checks");
    const inCustody = join(inputs.custody, "replacement_kms_key");
    copyFileSync(replacement.SYNVEDA_KMS_REPLACEMENT_KEY_FILE, inCustody);
    chmodSync(inCustody, 0o600);
    const custodyHeld = replace("gen-2", { SYNVEDA_KMS_REPLACEMENT_KEY_FILE: inCustody });
    assert.equal(custodyHeld.status, 78, custodyHeld.stderr);
    assert.match(custodyHeld.stderr, /held apart from the custody root/);
    rmSync(inCustody);
    const oversized = join(held, "oversized_key");
    writeFileSync(oversized, "a".repeat(8192), { mode: 0o600 });
    const tooLarge = replace("gen-2", { SYNVEDA_KMS_REPLACEMENT_KEY_FILE: oversized });
    assert.equal(tooLarge.status, 78, tooLarge.stderr);
    assert.match(tooLarge.stderr, /at most 4096 bytes/, "an oversized file is refused before it is staged");
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<stop>|<kms-rewrap>/, "a refused replacement never stops writers");

    // The backup fails after the rewrap and install: the rerun keeps both.
    writeFileSync(state.log, "");
    const failed = replace("gen-2", { SYNVEDA_FAKE_PITR_BACKUP_FAIL: "1" });
    assert.equal(failed.status, 57, failed.stderr);
    const failedCalls = readFileSync(state.log, "utf8");
    assertCallOrder(failedCalls, [
      "<stop> <--timeout> <210> <gateway>",
      "pg_create_restore_point('synveda.ceremony')",
      "<run> <--rm> <--no-deps> <kms-rewrap>",
      "<--start-fast> <--no-expire-auto> <--type=full> <backup>",
    ]);
    assert.equal(readFileSync(join(state.secrets, "synveda_kms_key"), "utf8"), replacementKey);
    assert.equal(readFileSync(join(state.secrets, "synveda_kms_key_ref"), "utf8"), "local:replacement-1\n");
    const record = JSON.parse(readFileSync(join(dirname(state.secrets), "pitr-ceremony.json"), "utf8"));
    assert.equal(record.replacement_kek_ref, "local:replacement-1");
    assert.equal(record.replacement_kek_sha256, createHash("sha256").update(replacementKey.trim()).digest("hex"));
    assert.ok(!JSON.stringify(record).includes(replacementKey.trim()), "the record never holds the key");
    assert.equal(run(state, "down", inputs.environment).status, 0);
    const otherCustodian = replace("gen-2", { SYNVEDA_RECOVERY_CUSTODIAN: "ops-escrow-2" });
    assert.equal(otherCustodian.status, 64, otherCustodian.stderr);
    assert.match(otherCustodian.stderr, new RegExp(`rerun it with SYNVEDA_RECOVERY_CUSTODIAN=${record.custodian}`));
    const withoutReplacement = run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-2" });
    assert.equal(withoutReplacement.status, 64, withoutReplacement.stderr);
    assert.match(withoutReplacement.stderr, /the open ceremony replaces the KEK; rerun it with the same replacement/);

    writeFileSync(state.log, "");
    const finished = replace("gen-2");
    assert.equal(finished.status, 0, finished.stderr);
    const rerun = readFileSync(state.log, "utf8");
    assert.doesNotMatch(rerun, /<kms-rewrap>|pg_create_restore_point/, "an installed replacement means the rewrap finished");
    assert.match(rerun, /<backup>/);
    const binding = JSON.parse(readFileSync(join(inputs.custody, "gen-2", "binding.json"), "utf8"));
    assert.deepEqual(binding.database.kek_refs, ["local:replacement-1"]);
    assert.equal(binding.ceremony_lsn, record.ceremony_lsn);
    assert.equal(run(state, "up", inputs.environment).status, 0);
    assert.equal(run(state, "pitr-backup", inputs.environment).status, 0);
    assert.doesNotMatch(`${failed.stdout}${failed.stderr}${finished.stdout}${finished.stderr}${failedCalls}${rerun}`,
      new RegExp(`${replacementKey.trim()}|${installedKey.trim()}`));

    // Uninterrupted, the ceremony recreates the writers that load the KEK.
    writeFileSync(replacement.SYNVEDA_KMS_REPLACEMENT_KEY_FILE, `${"b".repeat(64)}\n`, { mode: 0o600 });
    writeFileSync(replacement.SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE, "local:replacement-2\n", { mode: 0o600 });
    writeFileSync(state.log, "");
    const uninterrupted = replace("gen-3");
    assert.equal(uninterrupted.status, 0, uninterrupted.stderr);
    const calls = readFileSync(state.log, "utf8");
    const rewrap = calls.indexOf("<run> <--rm> <--no-deps> <kms-rewrap>");
    assert.ok(rewrap > calls.indexOf("pg_create_restore_point('synveda.ceremony')"), calls);
    assert.ok(calls.indexOf("<--force-recreate> <keycloak> <keycloak-realm-convergence> <worker> <gateway>") > rewrap, calls);
    assert.match(calls, /compose\.kms-rewrap\.yaml/);
    assert.ok(!existsSync(join(dirname(state.secrets), "pitr-ceremony.json")));
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("PITR restore selects a bound backup and proves custody and WAL coverage before installing credentials or a volume", () => {
  const source = fixture();
  const target = fixture();
  try {
    preparePitrProject(source);
    const inputs = pitrInputs(source);
    assert.equal(run(source, "up", { SYNVEDA_PITR_ENABLED: "true" }).status, 0);
    assert.equal(run(source, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" }).status, 0);
    assert.equal(run(source, "pitr-mark", { ...inputs.environment, SYNVEDA_PITR_MARK: "point-1" }).status, 0);
    // A backup after the mark cannot serve it; the seal's backup must.
    assert.equal(run(source, "pitr-backup", inputs.environment).status, 0);
    preparePitrProject(target);
    const restore = {
      ...inputs.environment,
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_RESTORE_SOURCE_PROJECT: source.project,
      SYNVEDA_CUSTODY_GENERATION: "gen-1",
      SYNVEDA_PITR_TARGET: "name:point-1",
      SYNVEDA_CONFIRM_RESTORE: `${source.project}:gen-1:${target.project}`,
    };
    const stateWith = (name, change) => {
      const stanza = pitrState(inputs);
      change(stanza);
      return writePitrState(join(target.scratch, name), stanza);
    };
    const targetKms = readFileSync(join(target.secrets, "synveda_kms_key"), "utf8");
    for (const [label, extra, pattern] of [
      ["confirmation", { SYNVEDA_CONFIRM_RESTORE: "wrong" }, /SYNVEDA_CONFIRM_RESTORE/],
      ["generation", { SYNVEDA_CUSTODY_GENERATION: "" }, /SYNVEDA_CUSTODY_GENERATION/],
      ["target", { SYNVEDA_PITR_TARGET: "time:yesterday" }, /latest or name/],
      ["mark root", { SYNVEDA_PITR_MARK_ROOT: join(target.scratch, "no-marks") }, /pitr-mark root is unavailable/],
      ["same project", { SYNVEDA_RESTORE_SOURCE_PROJECT: target.project, SYNVEDA_CONFIRM_RESTORE: `${target.project}:gen-1:${target.project}` }, /must differ/],
      ["disabled", { SYNVEDA_PITR_ENABLED: "false" }, /requires SYNVEDA_PITR_ENABLED=true/],
      ["missing WAL", { SYNVEDA_FAKE_PITR_LISTING: (() => { const path = join(target.scratch, "gap"); writeFileSync(path, pitrListing(Array.from({ length: 10 }, (_, index) => index + 1))); return path; })() }, /segment 00000001000000000000000B is missing/],
      ["repository", { SYNVEDA_FAKE_PITR_INFO: stateWith("denied", (stanza) => { stanza.repo[0].status = { code: 99, message: "[ProtocolError] HTTP request failed with 403 (Forbidden)" }; }) }, /renew the expired or revoked/],
      ["tampered binding", { SYNVEDA_FAKE_PITR_INFO: stateWith("tampered", (stanza) => { stanza.backup[1].annotation["synveda-schema-head"] = "13"; }) }, /backup binding failed its check/],
      ["later generation", { SYNVEDA_FAKE_PITR_INFO: stateWith("later", (stanza) => { stanza.backup[2].annotation["synveda-generation"] = "f".repeat(64); }), SYNVEDA_PITR_TARGET: "latest" }, /later custody generation exists/],
      ["custody", { SYNVEDA_FAKE_CUSTODY_OPEN_FAIL: "1" }, /did not open under this custodian key/],
      ["corrupt", { SYNVEDA_FAKE_PITR_VERIFY_STATUS: "95" }, /corrupt or unreadable/],
    ]) {
      writeFileSync(target.log, "");
      const refused = run(target, "pitr-restore", { ...restore, ...extra });
      assert.notEqual(refused.status, 0, `${label}: ${refused.stdout}`);
      assert.match(refused.stderr, pattern, label);
      const calls = readFileSync(target.log, "utf8");
      assert.doesNotMatch(calls, /database-pitr-restore/, label);
      if (label === "tampered binding") assert.doesNotMatch(calls, /pitr-repository verify/, label);
      assert.equal(readFileSync(join(target.secrets, "synveda_kms_key"), "utf8"), targetKms, label);
      assert.ok(!existsSync(join(target.runtime, "pitr-restored.json")), label);
      assert.doesNotMatch(`${refused.stdout}${refused.stderr}${calls}`, new RegExp(`private-key-sentinel|${PITR_CIPHER}`), label);
    }

    // Teardown may take over the lock a failed restore kept; the restore
    // marker, not the lock, keeps the target from starting.
    const failedTarget = fixture();
    const failedLock = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${failedTarget.project}.lock`,
    );
    try {
      preparePitrProject(failedTarget);
      const failedRestore = {
        ...restore,
        SYNVEDA_PITR_TARGET: "latest",
        SYNVEDA_CONFIRM_RESTORE: `${source.project}:gen-1:${failedTarget.project}`,
      };
      const failed = run(failedTarget, "pitr-restore", {
        ...failedRestore,
        SYNVEDA_FAKE_PITR_RESTORE_FAIL: "1",
      });
      assert.equal(failed.status, 58, failed.stderr);
      assert.match(failed.stderr, /down or reset takes the lock over/);
      assert.match(readFileSync(failedTarget.log, "utf8"), /<database-pitr-restore> <restore> <20261022-181800F> <default>/);
      const down = run(failedTarget, "down", failedRestore);
      assert.equal(down.status, 0, down.stderr);
      assert.match(down.stderr, /took over the lock PID [0-9]+ kept after a definite Docker failure \(compose-pitr-restore\)/);
      assert.equal(existsSync(failedLock), false);
      const restarted = run(failedTarget, "up", { ...failedRestore, SYNVEDA_COMPOSE_PROFILES: "demo" });
      assert.equal(restarted.status, 78, restarted.stderr);
      assert.match(restarted.stderr, /give it its own repository path/);
      const repeated = run(failedTarget, "pitr-restore", failedRestore);
      assert.match(repeated.stderr, /already holds a PITR restore/);
    } finally {
      rmSync(failedLock, { force: true });
      rmSync(failedTarget.scratch, { recursive: true, force: true });
    }

    // Replay that stops short of the planned WAL fails after promotion.
    const shortTarget = fixture();
    const shortLock = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${shortTarget.project}.lock`,
    );
    try {
      preparePitrProject(shortTarget);
      const short = run(shortTarget, "pitr-restore", {
        ...restore,
        SYNVEDA_CONFIRM_RESTORE: `${source.project}:gen-1:${shortTarget.project}`,
        SYNVEDA_FAKE_REPLAY_LSN: "0/A000200",
      });
      assert.equal(short.status, 78, short.stderr);
      assert.match(short.stderr, /replayed WAL only to 0\/A000200/);
      assert.ok(existsSync(join(shortTarget.runtime, "pitr-restored.json")));
      assert.doesNotMatch(readFileSync(shortTarget.log, "utf8"), /recovery-verify/);
    } finally {
      rmSync(shortLock, { force: true });
      rmSync(shortTarget.scratch, { recursive: true, force: true });
    }

    writeFileSync(target.log, "");
    const restored = run(target, "pitr-restore", restore);
    assert.equal(restored.status, 0, restored.stderr);
    assert.match(restored.stdout, /from .*\/gen-1 at name:point-1 \(backup 20261022-181700F, WAL through 00000001000000000000000B\)/);
    for (const name of ["synveda_kms_key", "postgres_owner_password", "synveda_gateway_database_url"]) {
      assert.equal(
        readFileSync(join(target.secrets, name), "utf8"),
        readFileSync(join(source.secrets, name), "utf8"),
        `${name} must be the source credential the physical copy carries`,
      );
    }
    const calls = readFileSync(target.log, "utf8");
    assertCallOrder(calls, [
      "<recovery-custody-open>",
      "<pitr-repository> <info>",
      "<pitr-repository> <verify> <20261022-181700F>",
      "<pitr-repository> <archive-list> <17-1>",
      "<database-pitr-restore> <restore> <20261022-181700F> <name> <point-1>",
      "<--wait-timeout> <3600> <postgres>",
      "pg_last_wal_replay_lsn()",
      "<run> <--rm> <--no-deps> <--no-TTY> <--pull> <never> <database-bootstrap>",
      "<run> <--rm> <--no-deps> <--no-TTY> <--pull> <never> <keycloak-database-bootstrap>",
      "<never> <migrate> <migration-check>",
      "<run> <--rm> <--no-deps> <recovery-verify>",
      "<run> <--rm> <--no-deps> <recovery-key-refusal>",
      "<--no-recreate> <--scale> <browser-acceptance=0>",
      "<--force-recreate> <browser-acceptance>",
    ]);
    assert.doesNotMatch(calls, /<up>[^\n]*<--wait>[^\n]*<(?:keycloak-)?database-bootstrap>/);
    assert.match(calls, /compose\.postgres\.pitr\.restore\.yaml/);
    assert.doesNotMatch(`${restored.stdout}${restored.stderr}${calls}`, new RegExp(`private-key-sentinel|${PITR_CIPHER}`));
    const marker = JSON.parse(readFileSync(join(target.runtime, "pitr-restored.json"), "utf8"));
    assert.deepEqual(
      { format: marker.format, generation: marker.generation, backup_label: marker.backup_label },
      { format: "synveda-pitr-restored-v3", generation: "gen-1", backup_label: "20261022-181700F" },
    );
    const sourceStorage = { endpoint: "s3.example.test", bucket: "backup-bucket", path: "/synveda/test-project" };
    assert.deepEqual(
      { repository: marker.repository, sources: marker.source_repositories },
      { repository: sourceStorage, sources: [sourceStorage] },
    );

    const archived = run(target, "pitr-backup", inputs.environment);
    assert.equal(archived.status, 78, archived.stderr);
    assert.match(archived.stderr, /give it its own repository path/);
    for (const action of ["up", "smoke", "restart-gateway", "backup"]) {
      const restarted = run(target, action, { ...restore, SYNVEDA_COMPOSE_PROFILES: "demo" });
      assert.equal(restarted.status, 78, `${action}: ${restarted.stderr}`);
      assert.match(restarted.stderr, /give it its own repository path/);
    }
    const rendered = run(target, "config", { ...restore });
    assert.equal(rendered.status, 0, rendered.stderr);

    writeFileSync(target.log, "");
    const verifiedTarget = run(target, "pitr-verify", restore);
    assert.equal(verifiedTarget.status, 0, verifiedTarget.stderr);
    assert.match(verifiedTarget.stdout, /the archive and all 3 full backups are valid/);
    assert.doesNotMatch(readFileSync(target.log, "utf8"), /<up>|<restart>|<stop>|<--set=/);
    // The drill verifies a generation's own path from the restored target too.
    const presented = join(target.scratch, "presented");
    privateDirectoryForLifecycleTest(presented);
    copyFileSync(join(source.runtime, "pgbackrest.conf"), join(presented, "gen-1.conf"));
    chmodSync(join(presented, "gen-1.conf"), 0o600);
    writeFileSync(target.log, "");
    const verifiedPath = run(target, "pitr-verify", {
      ...restore, SYNVEDA_PITR_VERIFY_GENERATION: "gen-1", SYNVEDA_PITR_VERIFY_CONFIG_FILE: join(presented, "gen-1.conf"),
      SYNVEDA_FAKE_PITR_SUPERSEDED_PATH: "/synveda/test-project",
    });
    assert.equal(verifiedPath.status, 0, verifiedPath.stderr);
    assert.match(verifiedPath.stdout, new RegExp(
      `repository verify passed for the superseded path of ${source.project}/gen-1: the archive and all 3 full backups are valid`,
    ));
    const pathCalls = readFileSync(target.log, "utf8");
    assert.match(pathCalls, /<recovery-custody-open>[\s\S]*<pitr-path> <info>[\s\S]*<pitr-path> <verify-all>/);
    assert.doesNotMatch(pathCalls, /<up>|<restart>|<stop>|<pitr-repository>/);
    const drillRoot = join(target.scratch, "drills");
    privateDirectoryForLifecycleTest(drillRoot);
    const expired = run(target, "pitr-expire", { ...restore, SYNVEDA_PITR_DRILL_RESULT_ROOT: drillRoot });
    assert.equal(expired.status, 78, expired.stderr);
    assert.match(expired.stderr, /give it its own repository path/);

    writeFileSync(target.log, "");
    const accepted = run(target, "restore-acceptance", restore);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /restored-target acceptance passed/);
    const acceptanceCalls = readFileSync(target.log, "utf8");
    assert.ok(
      acceptanceCalls.includes(
        "<run> <--rm> <--no-deps> <--no-TTY> <--entrypoint> <node> " +
          "<browser-acceptance> <product-demo.mjs> <restored>",
      ),
      acceptanceCalls,
    );
    assert.doesNotMatch(acceptanceCalls, /<up>|<restart>|<stop>|<postgres>|<pitr-repository>/);
    const unprofiled = run(target, "restore-acceptance", { ...restore, SYNVEDA_COMPOSE_PROFILES: "demo" });
    assert.equal(unprofiled.status, 64, unprofiled.stderr);
    assert.match(unprofiled.stderr, /restore-acceptance requires exactly the demo,browser-acceptance profiles/);

    const repeated = run(target, "pitr-restore", restore);
    assert.notEqual(repeated.status, 0);
    assert.match(repeated.stderr, /already holds a PITR restore/);
  } finally {
    rmSync(target.scratch, { recursive: true, force: true });
    rmSync(source.scratch, { recursive: true, force: true });
  }
});

test("pitr-verify checks every backup, and pitr-expire spends one fresh drill pass on time retention", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    preparePitrProject(state);
    const inputs = pitrInputs(state);
    assert.equal(run(state, "up", { SYNVEDA_PITR_ENABLED: "true" }).status, 0);
    assert.equal(run(state, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "gen-1" }).status, 0);
    assert.equal(run(state, "pitr-backup", inputs.environment).status, 0);

    writeFileSync(state.log, "");
    const verified = run(state, "pitr-verify", inputs.environment);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /repository verify passed for .*: the archive and all 3 full backups are valid/);
    assert.match(readFileSync(state.log, "utf8"), /<pgbackrest>.*<--output=text> <--verbose> <verify>/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<--set=/);
    const corrupt = run(state, "pitr-verify", { ...inputs.environment, SYNVEDA_FAKE_PITR_VERIFY_STATUS: "1" });
    assert.equal(corrupt.status, 78, corrupt.stderr);
    assert.match(corrupt.stderr, /repository verification found corrupt or unreadable backup material/);

    const unset = run(state, "pitr-expire", inputs.environment);
    assert.equal(unset.status, 64, unset.stderr);
    assert.match(unset.stderr, /pitr-expire requires SYNVEDA_PITR_DRILL_RESULT_ROOT/);
    const relative = run(state, "pitr-expire", { ...inputs.environment, SYNVEDA_PITR_DRILL_RESULT_ROOT: "drills" });
    assert.equal(relative.status, 64, relative.stderr);
    assert.match(relative.stderr, /drill result root must be an absolute path/);
    const drills = join(state.scratch, "drills");
    mkdirSync(drills, { mode: 0o755 });
    chmodSync(drills, 0o755);
    const expiry = { ...inputs.environment, SYNVEDA_PITR_DRILL_RESULT_ROOT: drills };
    const open = run(state, "pitr-expire", expiry);
    assert.equal(open.status, 78, open.stderr);
    assert.match(open.stderr, /pitr-drill-results directory must have mode 0700/);
    chmodSync(drills, 0o700);
    writeFileSync(state.log, "");
    const waiting = run(state, "pitr-expire", expiry);
    assert.equal(waiting.status, 75, waiting.stderr);
    assert.match(waiting.stderr, /no drill record for .*; expiry waits for a passing pitr-drill.sh/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<expire>/);
    assert.ok(!existsSync(lock), "a waiting expiry frees the project lock");

    const backups = pitrState(inputs).backup.map((entry) => entry.label);
    const drillRecord = (name, secondsAgo) => writeDrillRecord(drills, {
      project: state.project, generation: "gen-1", backupLabel: backups.at(-1), name, secondsAgo,
    });
    drillRecord("acceptance-drill-1", 3600);
    writeFileSync(state.log, "");
    const expired = run(state, "pitr-expire", expiry);
    assert.equal(expired.status, 0, expired.stderr);
    // Every fake backup is older than the window, so only the newest remains.
    assert.match(expired.stdout, new RegExp(
      `authorised by drill synveda-development-acceptance-drill-1 of ${backups.at(-1)}: removed ${backups.slice(0, -1).join(", ")}; ${backups.at(-1)} through ${backups.at(-1)} remain with contiguous WAL`,
    ));
    const expireCall = readFileSync(state.log, "utf8").split("\n").find((line) => line.includes("<expire>"));
    assert.match(expireCall, /<--repo1-retention-full-type=time> <--repo1-retention-full=14> <expire>/);
    assert.doesNotMatch(expireCall, /--set/);
    assert.deepEqual(pitrState(inputs).backup.map((entry) => entry.label), [backups.at(-1)]);
    const claimFile = join(state.runtime, "pitr-expiry.json");
    const claim = () => JSON.parse(readFileSync(claimFile, "utf8"));
    const claimedDrill = () => claim().drill_target_project;
    assert.equal(claimedDrill(), "synveda-development-acceptance-drill-1");
    assert.deepEqual(claim().backups_before, backups);
    assert.notEqual(claim().checked_at, null);
    const again = run(state, "pitr-expire", expiry);
    assert.equal(again.status, 75, again.stderr);
    assert.match(again.stderr, /since drill synveda-development-acceptance-drill-1 authorised the last expiry/);

    drillRecord("acceptance-drill-2", 1800);
    const gap = join(state.scratch, "gap");
    writeFileSync(gap, pitrListing([1, 2, 3]));
    const broken = run(state, "pitr-expire", { ...expiry, SYNVEDA_FAKE_PITR_LISTING: gap });
    assert.equal(broken.status, 65, broken.stderr);
    assert.match(broken.stderr, /archived WAL is incomplete/);
    assert.ok(!existsSync(lock), "a broken window alerts without blocking the next backup");
    drillRecord("acceptance-drill-3", 900);
    const unsettled = run(state, "pitr-expire", expiry);
    assert.equal(unsettled.status, 78, unsettled.stderr);
    assert.match(unsettled.stderr, /drill synveda-development-acceptance-drill-2 authorised did not pass its checks/);
    // The operator compared the listed backups with info.
    rmSync(claimFile);

    const failed = run(state, "pitr-expire", { ...expiry, SYNVEDA_FAKE_PITR_EXPIRE_FAIL: "1" });
    assert.equal(failed.status, 59, failed.stderr);
    assert.ok(!existsSync(lock), "a failed expiry frees the project lock");
    assert.equal(claimedDrill(), "synveda-development-acceptance-drill-3", "the pass is spent before pgBackRest runs");
    assert.equal(claim().checked_at, null);
    assert.equal(run(state, "pitr-backup", inputs.environment).status, 0);
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a seal ceremony moves the repository inside the writer stop and resumes on either side of the switch", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    const { inputs, installed, staged, original, held, replacementConfig, moved, environment, seal } =
      prepareRepositoryMove(state);
    const move = (generation, extra = {}) => seal(generation, { SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: replacementConfig, ...extra });

    // Refusals before any writer stops.
    writeFileSync(state.log, "");
    const edited = original.replace("/synveda/test-project", "/synveda/test-project-edited");
    writeFileSync(installed, edited);
    writeFileSync(staged, edited);
    const inPlace = seal("gen-2");
    assert.equal(inPlace.status, 78, inPlace.stderr);
    assert.match(inPlace.stderr, /endpoint, port, bucket or path changed after custody generation gen-1; restore that configuration and move the repository with SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE/);
    writeFileSync(installed, original);
    writeFileSync(staged, original);
    const refusedMove = (extra, status, pattern) => {
      const refused = move("gen-2", extra);
      assert.equal(refused.status, status, refused.stderr);
      assert.match(refused.stderr, pattern);
    };
    const refusedAt = (path, text, status, pattern) => {
      writeFileSync(path, text, { mode: 0o600 });
      chmodSync(path, 0o600);
      refusedMove({ SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: path }, status, pattern);
      rmSync(path);
    };
    refusedMove({ SYNVEDA_FAKE_PITR_PATH_INFO: inputs.environment.SYNVEDA_FAKE_PITR_INFO }, 73,
      /already holds pgBackRest files; give the replacement a new path/);
    refusedAt(join(state.runtime, "replacement.conf"), moved, 78, /held outside the project runtime/);
    refusedAt(join(held, "oversized.conf"), `${moved}#${"x".repeat(16384)}\n`, 78, /pgBackRest S3 configuration was refused/);
    refusedAt(join(inputs.custody, "replacement.conf"), moved, 78, /held apart from the custody root/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<stop>/, "a refused move never stops writers");

    // The marker fails before the switch: the installed configuration stays.
    writeFileSync(state.log, "");
    const markerFailed = move("gen-2", { SYNVEDA_FAKE_PITR_ANNOTATE_FAIL: "1" });
    assert.equal(markerFailed.status, 57, markerFailed.stderr);
    assert.equal(readFileSync(installed, "utf8"), original);
    const recordPath = join(dirname(state.secrets), "pitr-ceremony.json");
    const record = JSON.parse(readFileSync(recordPath, "utf8"));
    assert.equal(record.replacement_config_sha256, createHash("sha256").update(moved).digest("hex"));
    assert.equal(record.superseded_config_sha256, createHash("sha256").update(original).digest("hex"));
    assert.ok(!JSON.stringify(record).includes("m".repeat(48)), "the record never holds the passphrase");
    const markerCalls = readFileSync(state.log, "utf8");
    assert.ok(markerCalls.indexOf("<run> <--rm> <--no-deps> <-T> <pitr-path> <info>") < markerCalls.indexOf("<stop> <--timeout> <210> <gateway>"), markerCalls);
    assert.equal(run(state, "down", environment).status, 0);

    // The new path's stanza fails after the switch: the rerun starts there.
    const stanzaFailed = move("gen-2", { SYNVEDA_FAKE_PITR_STANZA_FAIL_INFO: environment.SYNVEDA_FAKE_PITR_MOVED_INFO });
    assert.equal(stanzaFailed.status, 57, stanzaFailed.stderr);
    assert.equal(readFileSync(installed, "utf8"), moved);
    assert.equal(readFileSync(staged, "utf8"), moved, "PostgreSQL was recreated with the replacement");
    const supersededDir = join(dirname(state.secrets), "pitr-superseded", "gen-1");
    assert.equal(readFileSync(join(supersededDir, "pgbackrest.conf"), "utf8"), original);
    const superseded = JSON.parse(readFileSync(join(supersededDir, "path.json"), "utf8"));
    const oldNewest = pitrState(inputs).backup.at(-1);
    assert.deepEqual(
      { generation: superseded.generation, successor: superseded.successor_generation, marked: superseded.marker_backup_label },
      { generation: "gen-1", successor: "gen-2", marked: oldNewest.label },
    );
    assert.equal(oldNewest.annotation["synveda-successor-lsn"], record.ceremony_lsn);
    assert.equal(run(state, "down", environment).status, 0);
    const withoutConfig = seal("gen-2");
    assert.equal(withoutConfig.status, 64, withoutConfig.stderr);
    assert.match(withoutConfig.stderr, /the open ceremony moves the repository; rerun it with the same replacement repository configuration/);
    const otherPath = join(held, "other-path.conf");
    writeFileSync(otherPath, moved.replace("/synveda/test-project-2", "/synveda/test-project-3"), { mode: 0o600 });
    const otherConfig = move("gen-2", { SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: otherPath });
    assert.equal(otherConfig.status, 64, otherConfig.stderr);
    assert.match(otherConfig.stderr, /rerun it with the same replacement repository configuration/);

    const finished = move("gen-2");
    assert.equal(finished.status, 0, finished.stderr);
    assert.match(finished.stdout, /the superseded repository path keeps the earlier generations' backups/);
    assert.ok(!existsSync(recordPath));
    const header = JSON.parse(readFileSync(join(inputs.custody, "gen-2", "binding.json"), "utf8"));
    assert.equal(header.repository.path, "/synveda/test-project-2");
    const bound = pitrState(inputs, environment.SYNVEDA_FAKE_PITR_MOVED_INFO).backup.at(-1);
    assert.equal(bound.annotation["synveda-generation"], generationName(inputs.custody, "gen-2"));
    const closed = JSON.parse(readFileSync(join(supersededDir, "path.json"), "utf8"));
    assert.equal(closed.successor_backup_label, bound.label);
    assert.match(closed.successor_backup_stopped_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.equal(pitrState(inputs).backup.at(-1).label, superseded.marker_backup_label, "the superseded path keeps its backups");
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a superseded path is verified through its generation's custody bundle, holds expiry on every path until a drill verifies it, and is trimmed with the current one", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    const { inputs, held, replacementConfig, environment: sealed, seal } = prepareRepositoryMove(state);
    // Backups from the move on are an hour old, so the current path does not cover the window yet.
    const environment = { ...sealed, SYNVEDA_FAKE_PITR_BACKUP_EPOCH: String(Math.floor(Date.now() / 1000) - 3600) };
    assert.equal(seal("gen-2", { ...environment, SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: replacementConfig }).status, 0);
    const supersededRoot = join(dirname(state.secrets), "pitr-superseded");
    // The drill host holds a copy of the configuration the source kept.
    const presented = join(held, "gen-1.conf");
    copyFileSync(join(supersededRoot, "gen-1", "pgbackrest.conf"), presented);
    chmodSync(presented, 0o600);
    const pathEnvironment = { ...environment, SYNVEDA_FAKE_PITR_SUPERSEDED_PATH: "/synveda/test-project" };
    const verify = (extra = {}) => run(state, "pitr-verify", {
      ...pathEnvironment, SYNVEDA_PITR_VERIFY_GENERATION: "gen-1", SYNVEDA_PITR_VERIFY_CONFIG_FILE: presented, ...extra,
    });

    writeFileSync(state.log, "");
    const verified = verify();
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /repository verify passed for the superseded path of .*\/gen-1: the archive and all 2 full backups are valid/);
    const calls = readFileSync(state.log, "utf8");
    assert.ok(calls.indexOf("<recovery-custody-open>") < calls.indexOf("<pitr-path> <info>"), calls);
    assert.match(calls, /<run> <--rm> <--no-deps> <-T> <pitr-path> <verify-all>/);
    assert.doesNotMatch(calls, /<pgbackrest>.*<verify>/, "the installed path is not verified");
    const corrupt = verify({ SYNVEDA_FAKE_PITR_PATH_VERIFY_STATUS: "1" });
    assert.equal(corrupt.status, 78, corrupt.stderr);
    assert.match(corrupt.stderr, /repository verification found corrupt or unreadable backup material/);
    writeFileSync(state.log, "");
    const mismatched = verify({ SYNVEDA_PITR_VERIFY_CONFIG_FILE: replacementConfig });
    assert.equal(mismatched.status, 78, mismatched.stderr);
    assert.match(mismatched.stderr, /names a different repository than the custody set/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<pitr-path>/);
    const half = run(state, "pitr-verify", { ...pathEnvironment, SYNVEDA_PITR_VERIFY_GENERATION: "gen-1" });
    assert.equal(half.status, 64, half.stderr);
    assert.match(half.stderr, /sets SYNVEDA_PITR_VERIFY_GENERATION .* and SYNVEDA_PITR_VERIFY_CONFIG_FILE together/);

    assert.equal(run(state, "pitr-backup", environment).status, 0);
    const drills = join(state.scratch, "drills");
    privateDirectoryForLifecycleTest(drills);
    const expiry = { ...pathEnvironment, SYNVEDA_PITR_DRILL_RESULT_ROOT: drills };
    const label = pitrState(inputs, environment.SYNVEDA_FAKE_PITR_MOVED_INFO).backup.at(-1).label;
    const drillRecord = (name, secondsAgo, supersededVerify) => writeDrillRecord(drills, {
      project: state.project, generation: "gen-2", backupLabel: label, name, secondsAgo, supersededVerify,
    });
    drillRecord("acceptance-drill-1", 3600, []);
    writeFileSync(state.log, "");
    const held75 = run(state, "pitr-expire", expiry);
    assert.equal(held75.status, 75, held75.stderr);
    assert.match(held75.stderr, /did not verify the superseded repository path of gen-1 \(not presented\); expiry on every path waits/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<expire>/);
    assert.ok(!existsSync(lock), "a held expiry frees the project lock");

    drillRecord("acceptance-drill-2", 1800, [{ generation: "gen-1", result: "passed", seconds: 12 }]);
    writeFileSync(state.log, "");
    const expired = run(state, "pitr-expire", expiry);
    assert.equal(expired.status, 0, expired.stderr);
    // Both backups on the superseded path ended before the window; the newer anchors it.
    assert.match(expired.stdout, /authorised by drill synveda-development-acceptance-drill-2 of .*; superseded path of gen-1: removed 20261022-181600F; 20261022-181700F through 20261022-181700F remain with contiguous WAL\n/);
    const expiryCalls = readFileSync(state.log, "utf8");
    assertCallOrder(expiryCalls, ["<pitr-path> <info>", /<pgbackrest> .*<expire>/,
      "<pitr-path> <expire> <--repo1-retention-full-type=time> <--repo1-retention-full=14>", "<pitr-path> <archive-list> <17-1>"]);
    assert.doesNotMatch(expiryCalls, /<pitr-path> <remove>/);
    assert.match(expiryCalls, /compose\.postgres\.pitr\.path\.yaml/);
    const claim = JSON.parse(readFileSync(join(state.runtime, "pitr-expiry.json"), "utf8"));
    assert.deepEqual(claim.superseded.map(({ generation, checked_at: checkedAt }) => [generation, typeof checkedAt]), [["gen-1", "string"]]);
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a superseded path is removed once the current path covers the window, and a removal that stops short is retried", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    // Every fake backup ended long before the window, so the moved path covers it at once.
    const { inputs, replacementConfig, environment, seal } = prepareRepositoryMove(state);
    assert.equal(seal("gen-2", { SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: replacementConfig }).status, 0);
    assert.equal(run(state, "pitr-backup", environment).status, 0);
    const supersededPath = join(dirname(state.secrets), "pitr-superseded", "gen-1");
    const drills = join(state.scratch, "drills");
    privateDirectoryForLifecycleTest(drills);
    const expiry = {
      ...environment, SYNVEDA_PITR_DRILL_RESULT_ROOT: drills, SYNVEDA_FAKE_PITR_SUPERSEDED_PATH: "/synveda/test-project",
    };
    const label = pitrState(inputs, environment.SYNVEDA_FAKE_PITR_MOVED_INFO).backup.at(-1).label;
    // A path due for removal needs no verify from the drill.
    const drillRecord = (name, secondsAgo) => writeDrillRecord(drills, {
      project: state.project, generation: "gen-2", backupLabel: label, name, secondsAgo,
    });
    const record = () => JSON.parse(readFileSync(join(supersededPath, "path.json"), "utf8"));

    drillRecord("acceptance-drill-1", 3600);
    writeFileSync(state.log, "");
    const partial = run(state, "pitr-expire", { ...expiry, SYNVEDA_FAKE_PITR_REMOVE_PARTIAL: "1" });
    assert.equal(partial.status, 74, partial.stderr);
    assert.match(partial.stderr, /removal of the superseded path of gen-1 is incomplete; the next authorised pitr-expire retries it/);
    const calls = readFileSync(state.log, "utf8");
    assertCallOrder(calls, [/<pgbackrest> .*<expire>/, "<pitr-path> <remove>", "<pitr-path> <info>", "<pitr-path> <list>"]);
    assert.doesNotMatch(calls, /<pitr-path> <(expire|verify-all)>/);
    assert.notEqual(record().removal_started_at, null);
    assert.equal(record().removed_at, null);
    assert.deepEqual(readdirSync(supersededPath).sort(), ["path.json", "pgbackrest.conf"]);
    assert.ok(!existsSync(lock), "an incomplete removal frees the project lock");
    const claim = JSON.parse(readFileSync(join(state.runtime, "pitr-expiry.json"), "utf8"));
    assert.equal(typeof claim.checked_at, "string", "the current path's expiry settled before the removal");
    assert.deepEqual(claim.superseded, []);

    const spent = run(state, "pitr-expire", expiry);
    assert.equal(spent.status, 75, spent.stderr);
    drillRecord("acceptance-drill-2", 1800);
    writeFileSync(state.log, "");
    const removed = run(state, "pitr-expire", expiry);
    assert.equal(removed.status, 0, removed.stderr);
    assertCallOrder(readFileSync(state.log, "utf8"), ["<pitr-path> <remove>", "<pitr-path> <list>"]);
    assert.match(removed.stdout, /remain with contiguous WAL; superseded path of gen-1 removed\n/);
    assert.deepEqual(readdirSync(supersededPath), ["path.json"]);
    assert.notEqual(record().removed_at, null);

    // A removed path is left alone; expiry no longer reaches it.
    drillRecord("acceptance-drill-3", 900);
    writeFileSync(state.log, "");
    const after = run(state, "pitr-expire", expiry);
    assert.equal(after.status, 0, after.stderr);
    assert.doesNotMatch(after.stdout, /superseded/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /pitr-path|compose\.postgres\.pitr\.path\.yaml/);
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("one seal ceremony moves the repository and replaces the KEK, resuming between the switch and the rewrap", () => {
  const state = fixture();
  const lock = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`, `${state.project}.lock`);
  try {
    const { inputs, staged, held, replacementConfig, environment, seal } = prepareRepositoryMove(state);
    const replacements = {
      SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: replacementConfig,
      SYNVEDA_KMS_REPLACEMENT_KEY_FILE: join(held, "kms_key"),
      SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE: join(held, "kms_key_ref"),
    };
    writeFileSync(replacements.SYNVEDA_KMS_REPLACEMENT_KEY_FILE, `${"d".repeat(64)}\n`, { mode: 0o600 });
    writeFileSync(replacements.SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE, "local:replacement-2\n", { mode: 0o600 });

    writeFileSync(state.log, "");
    const rewrapFailed = seal("gen-2", { ...replacements, SYNVEDA_FAKE_REWRAP_FAIL: "1" });
    assert.equal(rewrapFailed.status, 57, rewrapFailed.stderr);
    const calls = readFileSync(state.log, "utf8");
    const recreated = calls.indexOf("<--force-recreate> <postgres>");
    assert.ok(recreated > 0 && recreated < calls.indexOf("<run> <--rm> <--no-deps> <kms-rewrap>"), calls);
    assert.equal(readFileSync(staged, "utf8"), readFileSync(replacementConfig, "utf8"));
    assert.notEqual(readFileSync(join(state.secrets, "synveda_kms_key"), "utf8"), `${"d".repeat(64)}\n`, "the KEK installs only after its rewrap");
    assert.equal(run(state, "down", environment).status, 0);

    writeFileSync(state.log, "");
    const finished = seal("gen-2", replacements);
    assert.equal(finished.status, 0, finished.stderr);
    const rerun = readFileSync(state.log, "utf8");
    assert.doesNotMatch(rerun, /<pitr-path> <info>/, "the rerun does not preflight a path it already switched to");
    assert.doesNotMatch(rerun, /synveda-successor-lsn/, "the superseded path is marked once");
    assert.equal(readFileSync(join(state.secrets, "synveda_kms_key"), "utf8"), `${"d".repeat(64)}\n`);
    const header = JSON.parse(readFileSync(join(inputs.custody, "gen-2", "binding.json"), "utf8"));
    assert.equal(header.repository.path, "/synveda/test-project-2");
    assert.ok(!existsSync(join(dirname(state.secrets), "pitr-ceremony.json")));
  } finally {
    rmSync(lock, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("KEK replacement stops writers, rewraps through one one-shot and resumes them", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    const retiring = join(state.scratch, "retiring-kek");
    privateDirectoryForLifecycleTest(retiring);
    const previousKey = join(retiring, "kms_key");
    const previousRef = join(retiring, "kms_key_ref");
    for (const [path, name] of [[previousKey, "synveda_kms_key"], [previousRef, "synveda_kms_key_ref"]]) {
      writeFileSync(path, readFileSync(join(state.secrets, name)), { mode: 0o600 });
      chmodSync(path, 0o600);
    }
    const inputs = {
      SYNVEDA_KMS_PREVIOUS_KEY_FILE: previousKey,
      SYNVEDA_KMS_PREVIOUS_KEY_REF_FILE: previousRef,
    };
    const unchanged = run(state, "kek-rewrap", inputs);
    assert.equal(unchanged.status, 78, unchanged.stderr);
    assert.match(unchanged.stderr, /install the replacement KEK/);
    const missing = run(state, "kek-rewrap");
    assert.equal(missing.status, 64, missing.stderr);
    writeFileSync(join(state.secrets, "synveda_kms_key"), `${"f".repeat(64)}\n`);
    writeFileSync(join(state.secrets, "synveda_kms_key_ref"), "local:replacement\n");
    writeFileSync(state.log, "");
    const rewrapped = run(state, "kek-rewrap", inputs);
    assert.equal(rewrapped.status, 0, rewrapped.stderr);
    const calls = readFileSync(state.log, "utf8");
    const stop = calls.indexOf("<stop> <--timeout> <210> <gateway> <worker>");
    const job = calls.indexOf("<run> <--rm> <--no-deps> <kms-rewrap>", stop);
    const resume = calls.indexOf("<--force-recreate> <worker> <gateway>", job);
    assert.ok(stop >= 0 && job > stop && resume > job, calls);
    assert.match(calls, /compose\.kms-rewrap\.yaml/);
    const previous = readFileSync(previousKey, "utf8").trim();
    assert.doesNotMatch(`${rewrapped.stdout}${rewrapped.stderr}${calls}`, new RegExp(previous));
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("tenant lifecycle forwards one validated command to its one-shot", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    const tenant = "0198f7c4-1c55-7a52-b7c1-6c1f0e2a7d10";
    writeFileSync(state.log, "");
    const suspended = run(state, "tenant", {}, [
      "suspend", "--tenant", tenant, "--reason", "incident",
    ]);
    assert.equal(suspended.status, 0, suspended.stderr);
    let calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.tenant-lifecycle\.yaml/);
    assert.doesNotMatch(calls, /compose\.tenant-archive\.yaml/);
    assert.ok(calls.includes(
      `<run> <--rm> <--no-deps> <tenant-lifecycle> <tenant> <suspend> <--tenant> <${tenant}> <--reason> <incident>`,
    ), calls);
    assert.doesNotMatch(calls, /<stop>/);

    for (const args of [
      [],
      ["reset", "--tenant", tenant],
      ["archive", "open"],
      ["suspend", "--tenant", `${tenant};true`],
      ["suspend", "--tenant", "*"],
    ]) {
      const refused = run(state, "tenant", {}, args);
      assert.equal(refused.status, 64, `${args.join(" ")}: ${refused.stderr}`);
    }
    const unconfigured = run(state, "tenant", {}, ["archive", "export", "--tenant", tenant]);
    assert.equal(unconfigured.status, 64, unconfigured.stderr);
    assert.match(unconfigured.stderr, /SYNVEDA_TENANT_ARCHIVE_DIR/);

    const archives = join(state.scratch, "tenant-archives");
    privateDirectoryForLifecycleTest(archives);
    const credentials = join(state.scratch, "tenant-archive-credential");
    privateDirectoryForLifecycleTest(credentials);
    const administrator = join(credentials, "database_url");
    writeFileSync(administrator, "postgres://synveda_owner:fixture@postgres:5432/synveda\n", { mode: 0o600 });
    chmodSync(administrator, 0o600);
    const inputs = {
      SYNVEDA_TENANT_ARCHIVE_DIR: archives,
      SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE: administrator,
    };
    writeFileSync(state.log, "");
    const imported = run(state, "tenant", inputs, [
      "archive", "import", "--archive", "/var/lib/synveda/archives/tenant.svarc",
    ]);
    assert.equal(imported.status, 0, imported.stderr);
    calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.tenant-archive\.yaml/);
    const stop = calls.indexOf("<stop> <--timeout> <210> <gateway> <worker>");
    const job = calls.indexOf(
      "<run> <--rm> <--no-deps> <tenant-archive> <tenant> <archive> <import>", stop,
    );
    const resume = calls.indexOf("<--force-recreate> <worker> <gateway>", job);
    assert.ok(stop >= 0 && job > stop && resume > job, calls);
    assert.ok(calls.indexOf("check-runtime-smoke.mjs", resume) > resume, calls);
    assert.doesNotMatch(`${imported.stdout}${imported.stderr}${calls}`, /synveda_owner:fixture/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a refused tenant command releases the lock and a refused import resumes the writers first", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    assert.equal(run(state, "up").status, 0);
    const tenant = "0198f7c4-1c55-7a52-b7c1-6c1f0e2a7d10";
    writeFileSync(state.log, "");
    const suspend = run(state, "tenant", { SYNVEDA_FAKE_TENANT_STATUS: "53" }, [
      "suspend", "--tenant", tenant, "--reason", "incident",
    ]);
    assert.equal(suspend.status, 53, suspend.stderr);
    assert.equal(existsSync(lockFile), false);
    let calls = readFileSync(state.log, "utf8");
    assert.ok(calls.includes("<run> <--rm> <--no-deps> <tenant-lifecycle> <tenant> <suspend>"), calls);
    assert.doesNotMatch(calls, /<stop>|<--force-recreate>/);

    const archives = join(state.scratch, "tenant-archives");
    privateDirectoryForLifecycleTest(archives);
    const credentials = join(state.scratch, "tenant-archive-credential");
    privateDirectoryForLifecycleTest(credentials);
    const administrator = join(credentials, "database_url");
    writeFileSync(administrator, "postgres://synveda_owner:fixture@postgres:5432/synveda\n", { mode: 0o600 });
    chmodSync(administrator, 0o600);
    const inputs = {
      SYNVEDA_TENANT_ARCHIVE_DIR: archives,
      SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE: administrator,
    };
    const importArgs = ["archive", "import", "--archive", "/var/lib/synveda/archives/tenant.svarc"];
    writeFileSync(state.log, "");
    const refused = run(state, "tenant", { ...inputs, SYNVEDA_FAKE_TENANT_STATUS: "53" }, importArgs);
    assert.equal(refused.status, 53, refused.stderr);
    assert.match(refused.stderr, /import did not complete; gateway and worker were resumed/);
    assert.equal(existsSync(lockFile), false);
    calls = readFileSync(state.log, "utf8");
    const stop = calls.indexOf("<stop> <--timeout> <210> <gateway> <worker>");
    const job = calls.indexOf("<run> <--rm> <--no-deps> <tenant-archive> <tenant> <archive> <import>", stop);
    const resume = calls.indexOf("<--force-recreate> <worker> <gateway>", job);
    assert.ok(stop >= 0 && job > stop && resume > job, calls);
    assert.doesNotMatch(calls.slice(resume), /check-runtime-smoke\.mjs/);

    writeFileSync(state.log, "");
    const expired = run(state, "tenant", { ...inputs, SYNVEDA_FAKE_TENANT_STATUS: "124" }, importArgs);
    assert.equal(expired.status, 124, expired.stderr);
    assert.match(expired.stderr, /retained exact-project lock .*compose-tenant-lifecycle/);
    assert.equal(existsSync(lockFile), true);
    calls = readFileSync(state.log, "utf8");
    assert.ok(calls.includes("<tenant-archive> <tenant> <archive> <import>"), calls);
    assert.doesNotMatch(calls, /<--force-recreate>/);
  } finally {
    if (existsSync(lockFile)) rmSync(lockFile);
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("PITR, custody and KEK rewrap overlays render with real Compose in their exact shapes", { skip: !REAL_DOCKER }, () => {
  const source = fixture();
  const target = fixture();
  const caTarget = fixture();
  const plain = fixture();
  try {
    preparePitrProject(source);
    const inputs = pitrInputs(source);
    assert.equal(run(source, "up", { SYNVEDA_PITR_ENABLED: "true" }).status, 0);
    const sealedConfig = readFileSync(join(source.runtime, "pgbackrest.conf"), "utf8");
    const render = (state, action, extra, args = []) => {
      const capture = join(state.scratch, `render-${action}-${randomBytes(3).toString("hex")}`);
      privateDirectoryForLifecycleTest(capture);
      const result = run(state, action, {
        ...extra,
        SYNVEDA_FAKE_REAL_DOCKER: REAL_DOCKER,
        SYNVEDA_FAKE_CONFIG_CAPTURE: capture,
      }, args);
      assert.equal(result.status, 0, `${action}: ${result.stderr}`);
      return JSON.parse(readFileSync(join(capture, "render-0.json"), "utf8"));
    };
    const sources = (service) => (service.secrets ?? []).map((secret) => secret.source).sort();

    const seal = render(source, "pitr-seal", { ...inputs.environment, SYNVEDA_CUSTODY_GENERATION: "render-1" });
    for (const name of ["recovery-custody-seal", "recovery-custody-open"]) {
      const utility = seal.services[name];
      assert.equal(utility.network_mode, "none", name);
      assert.equal(utility.networks, undefined, name);
      assert.deepEqual(sources(utility), ["recovery_custody_key"], name);
      assert.equal(utility.read_only, true, name);
    }
    assert.equal(seal.services["pitr-repository"], undefined);
    const backup = render(source, "pitr-backup", inputs.environment);
    assert.equal(backup.services["recovery-custody-seal"], undefined);
    assert.equal(backup.services["recovery-custody-open"], undefined);

    preparePitrProject(target);
    const restore = {
      ...inputs.environment,
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_RESTORE_SOURCE_PROJECT: source.project,
      SYNVEDA_CUSTODY_GENERATION: "render-1",
      SYNVEDA_PITR_TARGET: "latest",
      SYNVEDA_PITR_MARK_ROOT: join(target.scratch, "no-marks"),
      SYNVEDA_CONFIRM_RESTORE: `${source.project}:render-1:${target.project}`,
    };
    const restored = render(target, "pitr-restore", restore);
    const services = restored.services;
    assert.deepEqual(services.postgres.command, ["postgres", "-c", "archive_mode=off"]);
    assert.deepEqual(services.postgres.entrypoint, ["/usr/local/bin/synveda-pgbackrest-entrypoint"]);
    assert.ok(!(services.proxy.ports ?? []).length, "the restored edge publishes no port");
    assert.ok(services["database-pitr-restore"].volumes.some((volume) =>
      volume.source === "postgres-data" && volume.target === "/var/lib/postgresql/data"));
    for (const name of ["pitr-repository", "database-pitr-restore"]) {
      assert.deepEqual(Object.keys(services[name].networks), ["application-egress"], name);
      assert.deepEqual(sources(services[name]), ["pgbackrest_conf"], name);
      assert.deepEqual(services[name].cap_drop, ["ALL"], name);
      assert.equal(services[name].read_only, true, name);
    }
    assert.deepEqual(sources(services["recovery-verify"]),
      ["synveda_gateway_database_url", "synveda_kms_key", "synveda_kms_key_ref"]);
    assert.deepEqual(sources(services["recovery-key-refusal"]),
      ["synveda_gateway_database_url", "synveda_kms_key_ref", "synveda_wrong_kms_key"]);
    assert.equal(services["recovery-custody-open"].network_mode, "none");
    for (const [name, service] of Object.entries(services)) {
      if (!["postgres", "pitr-repository", "database-pitr-restore"].includes(name)) {
        assert.ok(!sources(service).includes("pgbackrest_conf"), `${name} received repository credentials`);
      }
    }

    preparePitrProject(caTarget);
    enablePitrCa(caTarget.runtime);
    const withCa = render(caTarget, "pitr-restore", {
      ...restore,
      SYNVEDA_CONFIRM_RESTORE: `${source.project}:render-1:${caTarget.project}`,
    }).services;
    for (const name of ["postgres", "pitr-repository", "database-pitr-restore"]) {
      assert.ok(sources(withCa[name]).includes("pgbackrest_ca"), name);
      assert.ok(sources(withCa[name]).includes("pgbackrest_conf"), name);
    }
    assert.deepEqual(sources(withCa["pitr-repository"]), ["pgbackrest_ca", "pgbackrest_conf"]);

    const retiring = join(source.scratch, "render-retiring");
    privateDirectoryForLifecycleTest(retiring);
    for (const [name, value] of [["kms_key", `${"9".repeat(64)}\n`], ["kms_key_ref", "local:render-retiring\n"]]) {
      writeFileSync(join(retiring, name), value, { mode: 0o600 });
      chmodSync(join(retiring, name), 0o600);
    }
    // A PITR source refuses kek-rewrap, so the standalone shape renders apart.
    assert.equal(run(plain, "up").status, 0);
    const standalone = render(plain, "kek-rewrap", {
      SYNVEDA_KMS_PREVIOUS_KEY_FILE: join(retiring, "kms_key"),
      SYNVEDA_KMS_PREVIOUS_KEY_REF_FILE: join(retiring, "kms_key_ref"),
    });
    const rewrap = standalone.services["kms-rewrap"];
    assert.deepEqual(rewrap.command, ["kms", "rewrap"]);
    assert.deepEqual(sources(rewrap), [
      "previous_kms_key", "previous_kms_key_ref", "replacement_kms_key", "replacement_kms_key_ref",
      "synveda_gateway_database_url",
    ]);
    assert.deepEqual(Object.keys(rewrap.networks), ["synveda-data"]);
    const rewrapSecrets = (rendered) => Object.fromEntries(
      ["previous_kms_key", "replacement_kms_key"].map((name) => [name, rendered.secrets[name].file]),
    );
    assert.deepEqual(rewrapSecrets(standalone), {
      previous_kms_key: join(retiring, "kms_key"), replacement_kms_key: join(plain.secrets, "synveda_kms_key"),
    });

    // Inside a seal ceremony the installed KEK is the one retired.
    const replacing = join(source.scratch, "render-replacement");
    privateDirectoryForLifecycleTest(replacing);
    for (const [name, value] of [["kms_key", `${"8".repeat(64)}\n`], ["kms_key_ref", "local:render-replacement\n"]]) {
      writeFileSync(join(replacing, name), value, { mode: 0o600 });
      chmodSync(join(replacing, name), 0o600);
    }
    const ceremony = render(source, "pitr-seal", {
      ...inputs.environment,
      SYNVEDA_CUSTODY_GENERATION: "render-2",
      SYNVEDA_KMS_REPLACEMENT_KEY_FILE: join(replacing, "kms_key"),
      SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE: join(replacing, "kms_key_ref"),
    });
    assert.deepEqual(sources(ceremony.services["kms-rewrap"]), sources(rewrap));
    const ceremonySecrets = rewrapSecrets(ceremony);
    assert.equal(ceremonySecrets.previous_kms_key, join(source.secrets, "synveda_kms_key"));
    // The rewrap mounts the run's private copy, never the operator's file.
    assert.match(ceremonySecrets.replacement_kms_key, /\/synveda-pitr\.[^/]+\/replacement-kek\/synveda_kms_key$/);
    assert.deepEqual(sources(ceremony.services["recovery-custody-seal"]), ["recovery_custody_key"]);
    assert.equal(ceremony.services["pitr-path"], undefined);

    // A ceremony that moves the repository reaches the replacement through a
    // one-shot shaped as the restore host's, while the source keeps archiving.
    const moving = join(source.scratch, "render-replacement-config");
    privateDirectoryForLifecycleTest(moving);
    writeFileSync(join(moving, "pgbackrest.conf"),
      readFileSync(join(source.runtime, "pgbackrest.conf"), "utf8").replace(/^repo1-path=.*$/m, "repo1-path=/synveda/render-moved"),
      { mode: 0o600 });
    const move = render(source, "pitr-seal", {
      ...inputs.environment,
      SYNVEDA_CUSTODY_GENERATION: "render-3",
      SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE: join(moving, "pgbackrest.conf"),
    });
    const path = move.services["pitr-path"];
    assert.deepEqual(sources(path), ["pgbackrest_path_conf"]);
    assert.deepEqual(path.secrets.map((secret) => secret.target), ["pgbackrest_conf"]);
    assert.deepEqual(Object.keys(path.networks), ["application-egress"]);
    for (const key of ["entrypoint", "environment", "read_only", "init", "cap_drop", "cap_add", "security_opt",
      "pids_limit", "restart", "mem_limit", "cpus", "tmpfs", "labels", "profiles"]) {
      assert.deepEqual(path[key], services["pitr-repository"][key], key);
    }
    assert.match(move.secrets.pgbackrest_path_conf.file, /\/synveda-pitr\.[^/]+\/replacement-config\/pgbackrest\.conf$/);
    assert.deepEqual(move.services.postgres.command, seal.services.postgres.command);

    // A drill verifies a superseded path through the same one-shot, beside the
    // custody opener for the generation that names it.
    const presenting = join(source.scratch, "render-superseded");
    privateDirectoryForLifecycleTest(presenting);
    writeFileSync(join(presenting, "render-1.conf"), sealedConfig, { mode: 0o600 });
    const verifying = render(source, "pitr-verify", {
      ...inputs.environment,
      SYNVEDA_PITR_VERIFY_GENERATION: "render-1",
      SYNVEDA_PITR_VERIFY_CONFIG_FILE: join(presenting, "render-1.conf"),
      SYNVEDA_FAKE_PITR_SUPERSEDED_PATH: /^repo1-path=(.*)$/m.exec(sealedConfig)[1],
    });
    assert.deepEqual(sources(verifying.services["pitr-path"]), ["pgbackrest_path_conf"]);
    assert.match(verifying.secrets.pgbackrest_path_conf.file, /\/synveda-pitr\.[^/]+\/superseded-config\/pgbackrest\.conf$/);
    assert.deepEqual(sources(verifying.services["recovery-custody-open"]), sources(seal.services["recovery-custody-open"]));

    const tenant = "0198f7c4-1c55-7a52-b7c1-6c1f0e2a7d10";
    const lifecycle = render(source, "tenant", {}, ["inventory", "--tenant", tenant]);
    const operator = lifecycle.services["tenant-lifecycle"];
    assert.deepEqual(sources(operator), [
      "synveda_kms_key", "synveda_kms_key_ref", "synveda_migrator_database_url",
    ]);
    assert.deepEqual(Object.keys(operator.networks), ["synveda-data"]);
    assert.equal(operator.read_only, true);
    assert.equal(lifecycle.services["tenant-archive"], undefined);
    const archives = join(source.scratch, "render-tenant-archives");
    privateDirectoryForLifecycleTest(archives);
    const credentials = join(source.scratch, "render-tenant-credential");
    privateDirectoryForLifecycleTest(credentials);
    const administrator = join(credentials, "database_url");
    writeFileSync(administrator, "postgres://synveda_owner:render@postgres:5432/synveda\n", { mode: 0o600 });
    chmodSync(administrator, 0o600);
    const archived = render(source, "tenant", {
      SYNVEDA_TENANT_ARCHIVE_DIR: archives,
      SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE: administrator,
    }, ["archive", "verify", "--archive", "/var/lib/synveda/archives/tenant.svarc"]);
    const archive = archived.services["tenant-archive"];
    assert.deepEqual(sources(archive), [
      "synveda_kms_key", "synveda_kms_key_ref", "tenant_archive_database_url",
    ]);
    assert.ok(archive.volumes.some((volume) => volume.target === "/var/lib/synveda/archives"));
    for (const name of ["gateway", "worker", "migrate"]) {
      assert.ok(!sources(archived.services[name]).includes("tenant_archive_database_url"), name);
    }
  } finally {
    rmSync(caTarget.scratch, { recursive: true, force: true });
    rmSync(plain.scratch, { recursive: true, force: true });
    rmSync(target.scratch, { recursive: true, force: true });
    rmSync(source.scratch, { recursive: true, force: true });
  }
});

test("reference evidence refuses ambient host trust before Node or project locking", () => {
  const actions = ["config", "up", "smoke", "restart-gateway"];
  for (const [index, name] of HOST_TRUST_CONTROLS.entries()) {
    const state = fixture("reference");
    const lockFile = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${state.project}.lock`,
    );
    const sentinel = `cpr45-private-host-trust-sentinel-${index}`;
    try {
      const refused = run(state, actions[index % actions.length], {
        [name]: sentinel,
      });
      assert.equal(refused.status, 78, `${name}: ${refused.stderr}`);
      assert.match(refused.stderr, /ambient host trust configuration is not accepted/);
      assert.ok(!`${refused.stdout}${refused.stderr}`.includes(sentinel));
      assert.equal(existsSync(state.log), false, `${name} reached a child process`);
      assert.equal(existsSync(lockFile), false, `${name} acquired the project lock`);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("development scrubs ambient host trust before every lifecycle child", () => {
  const state = fixture();
  try {
    const result = run(state, "up", ambientHostTrust());
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(state.log, "utf8"), / <up>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("development build refuses ambient host build controls before children or locking", () => {
  for (const [index, name] of HOST_BUILD_CONTROLS.entries()) {
    for (const value of ["", `cpr45-private-host-build-sentinel-${index}`]) {
      const state = fixture();
      const lockFile = join(
        "/tmp",
        `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
        `${state.project}.lock`,
      );
      try {
        const refused = run(state, "up", { [name]: value });
        assert.equal(refused.status, 78, `${name}: ${refused.stderr}`);
        assert.match(
          refused.stderr,
          /ambient host build configuration is not accepted for development builds/,
        );
        assert.ok(!`${refused.stdout}${refused.stderr}`.includes(value) || value === "");
        assert.equal(existsSync(state.log), false, `${name} reached a child process`);
        assert.equal(existsSync(lockFile), false, `${name} acquired the project lock`);
      } finally {
        rmSync(state.scratch, { recursive: true, force: true });
      }
    }
  }
});

test("development build keeps temporary and Docker config roots outside the source context", () => {
  const cases = [
    {
      extra: { TMPDIR: ROOT },
      diagnostic: /temporary root is not accepted inside the build context/,
    },
    {
      extra: { DOCKER_CONFIG: ROOT },
      diagnostic: /Docker registry configuration is not accepted inside the build context/,
    },
    {
      extra: { DOCKER_CONFIG: "" },
      diagnostic: /Docker registry configuration path was refused/,
    },
    {
      extra: { HOME: ROOT },
      diagnostic: /Docker registry configuration is not accepted inside the build context/,
    },
    {
      extra(state) {
        const fakeHome = join(state.scratch, "home");
        mkdirSync(fakeHome, { mode: 0o700 });
        symlinkSync(ROOT, join(fakeHome, ".docker"), "dir");
        return { HOME: fakeHome };
      },
      diagnostic: /Docker registry configuration is not accepted inside the build context/,
    },
  ];

  for (const testCase of cases) {
    const state = fixture();
    const lockFile = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${state.project}.lock`,
    );
    try {
      const extra =
        typeof testCase.extra === "function" ? testCase.extra(state) : testCase.extra;
      const refused = run(state, "up", extra);
      assert.equal(refused.status, 78, refused.stderr);
      assert.match(refused.stderr, testCase.diagnostic);
      assert.equal(existsSync(state.log), false, "a refused path reached Docker");
      assert.equal(existsSync(lockFile), false, "a refused path acquired the project lock");
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }

  const unsetHome = fixture();
  try {
    const refused = runWithoutEnvironment(unsetHome, "up", ["HOME"]);
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /Docker registry configuration path was refused/);
    assert.equal(existsSync(unsetHome.log), false);
  } finally {
    rmSync(unsetHome.scratch, { recursive: true, force: true });
  }

  const linkedConfig = fixture();
  try {
    const dockerConfig = join(linkedConfig.scratch, "linked-docker-config");
    mkdirSync(dockerConfig, { mode: 0o700 });
    symlinkSync(join(ROOT, "README.md"), join(dockerConfig, "config.json"));
    const refused = run(linkedConfig, "up", { DOCKER_CONFIG: dockerConfig });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /Docker registry configuration file was refused/);
    assert.equal(existsSync(linkedConfig.log), false);
  } finally {
    rmSync(linkedConfig.scratch, { recursive: true, force: true });
  }
});

test("non-build actions scrub host build controls and preserve opaque registry auth", () => {
  const state = fixture();
  const dockerConfig = join(state.scratch, "opaque-docker-config");
  const dockerAuth = '{"auths":{"registry.invalid":{"auth":"cpr45-auth-sentinel"}}}';
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const result = run(state, "down", {
      ...ambientHostBuild(),
      DOCKER_CONFIG: dockerConfig,
      DOCKER_AUTH_CONFIG: dockerAuth,
      SYNVEDA_FAKE_EXPECT_DOCKER_CONFIG: dockerConfig,
      SYNVEDA_FAKE_EXPECT_DOCKER_AUTH_CONFIG: dockerAuth,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(state.log, "utf8"), / <down>/);
    assert.doesNotMatch(`${result.stdout}${result.stderr}`, /cpr45-auth-sentinel/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }

  const reference = fixture("reference");
  try {
    prepareReferenceFixture(reference);
    const result = run(reference, "config", ambientHostBuild());
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(reference.log, "utf8"), / <config> <--quiet>/);
  } finally {
    rmSync(reference.scratch, { recursive: true, force: true });
  }
});

test("development build preserves opaque registry authentication outside the source", () => {
  const state = fixture();
  const dockerConfig = join(state.scratch, "opaque-docker-config");
  const dockerAuth = '{"auths":{"registry.invalid":{"auth":"cpr45-build-auth-sentinel"}}}';
  mkdirSync(dockerConfig, { mode: 0o700 });
  writeFileSync(join(dockerConfig, "config.json"), '{"auths":{}}\n', { mode: 0o600 });
  try {
    const result = run(state, "up", {
      DOCKER_CONFIG: dockerConfig,
      DOCKER_AUTH_CONFIG: dockerAuth,
      SYNVEDA_FAKE_EXPECT_DOCKER_CONFIG: dockerConfig,
      SYNVEDA_FAKE_EXPECT_DOCKER_AUTH_CONFIG: dockerAuth,
    });
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <build> <--builder> <default>/);
    assert.match(calls, / <up> <--no-build>/);
    assert.doesNotMatch(`${result.stdout}${result.stderr}`, /cpr45-build-auth-sentinel/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("invalid reference TLS blocks startup actions and releases the exact-project lock", () => {
  const state = fixture("reference");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    prepareReferenceFixture(state);
    writeFileSync(join(state.secrets, "tls_key"), "invalid-reference-key\n", {
      mode: 0o600,
    });
    for (const action of ["up", "smoke", "restart-gateway"]) {
      writeFileSync(state.log, "");
      const refused = run(state, action);
      assert.equal(refused.status, 78, `${action}: ${refused.stderr}`);
      assert.match(refused.stderr, /compose-tls: PEM structure was refused/);
      assert.equal(existsSync(lockFile), false, `${action} retained its lock`);
      const calls = readFileSync(state.log, "utf8");
      assert.match(calls, /check-tls-inputs\.mjs/);
      assert.doesNotMatch(
        calls,
        /^docker(?: |$)| <up>| <restart>| <down>| <volume>/m,
        `${action} reached Docker after TLS refusal`,
      );
    }
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("reference config preserves output and passes a non-replenishing TLS runway", () => {
  for (const { step, expected } of [
    { step: "10", expected: "230" },
    { step: "-10", expected: "240" },
  ]) {
    const state = fixture("reference");
    const clock = join(state.scratch, "clock");
    const output = join(state.scratch, `render-${expected}.json`);
    try {
      prepareReferenceFixture(state);
      writeFileSync(clock, "1000\n", { mode: 0o600 });
      writeFileSync(state.log, "");
      const result = spawnSync(WRAPPER, ["config", "--output", output], {
        cwd: ROOT,
        env: environment(state, {
          SYNVEDA_COMPOSE_LIFECYCLE_TIMEOUT_SECONDS: "240",
          SYNVEDA_FAKE_CLOCK_FILE: clock,
          SYNVEDA_FAKE_CLOCK_STEP: step,
        }),
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
      const calls = readFileSync(state.log, "utf8");
      assert.match(
        calls,
        new RegExp(`check-tls-inputs\\.mjs[^\\n]*<--valid-for-seconds> <${expected}>`),
      );
      assert.ok(calls.includes(`<--output> <${output}>`), calls);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("reference teardown and confirmed reset exclude semantic TLS validation", () => {
  const state = fixture("reference");
  try {
    prepareReferenceFixture(state);
    writeFileSync(join(state.secrets, "tls_cert"), "semantically-invalid-certificate\n", {
      mode: 0o600,
    });
    writeFileSync(join(state.secrets, "tls_key"), "semantically-invalid-key\n", {
      mode: 0o600,
    });

    writeFileSync(state.log, "");
    const down = run(state, "down", {
      ...ambientHostTrust(),
      SYNVEDA_FAKE_FAIL_TLS_CHECK: "1",
    });
    assert.equal(down.status, 0, down.stderr);
    let calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <down>/);
    assert.doesNotMatch(calls, /check-tls-inputs\.mjs/);

    writeFileSync(state.log, "");
    const reset = run(state, "reset", {
      ...ambientHostTrust(),
      SYNVEDA_CONFIRM_RESET: state.project,
      SYNVEDA_FAKE_FAIL_TLS_CHECK: "1",
    });
    assert.equal(reset.status, 0, reset.stderr);
    calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <down>/);
    assert.doesNotMatch(calls, /check-tls-inputs\.mjs|docker <volume> <rm>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("canonical up prepares once, reruns convergence, and keeps credentials stable", () => {
  const state = fixture();
  try {
    const first = run(state, "up");
    assert.equal(first.status, 0, first.stderr);
    const password = readFileSync(join(state.secrets, "keycloak_demo_admin_password"), "utf8");
    const issuer = readFileSync(state.issuer, "utf8");
    assert.doesNotMatch(`${first.stdout}${first.stderr}${readFileSync(state.log, "utf8")}`, new RegExp(password.trim()));
    assert.match(first.stdout, /Compose preflight for synveda-development-/);
    assert.match(first.stdout, /Docker Engine 28\.0\.0\+/);
    assert.match(first.stdout, /Docker Compose 2\.33\.1\+/);
    assert.match(first.stdout, /required public binding: 127\.0\.0\.1:8080\/tcp/);
    assert.match(first.stdout, /browser URL: http:\/\/app\.synveda\.test:8080\/console\//);
    assert.match(
      first.stdout,
      /login accounts: synveda-demo-admin \(author\), synveda-demo-member \(reviewer\), synveda-demo-approver \(second approver\), synveda-demo-viewer \(restricted viewer\)/,
    );
    assert.ok(
      first.stdout.includes(
        `author password file: ${join(state.secrets, "keycloak_demo_admin_password")}`,
      ),
      first.stdout,
    );
    assert.ok(
      first.stdout.includes(
        `reviewer password file: ${join(state.secrets, "keycloak_demo_member_password")}`,
      ),
      first.stdout,
    );
    assert.ok(
      first.stdout.includes(
        `approver password file: ${join(state.secrets, "keycloak_demo_approver_password")}`,
      ),
      first.stdout,
    );
    assert.ok(
      first.stdout.includes(
        `viewer password file: ${join(state.secrets, "keycloak_demo_viewer_password")}`,
      ),
      first.stdout,
    );
    assert.match(first.stdout, /status: .*make compose-smoke/);
    assert.ok(
      first.stdout.includes(`gateway logs: docker logs --tail 200 ${state.project}-gateway-1`),
      first.stdout,
    );
    assert.match(first.stdout, /stop: .*make compose-down/);

    const second = run(state, "up");
    assert.equal(second.status, 0, second.stderr);
    assert.equal(readFileSync(join(state.secrets, "keycloak_demo_admin_password"), "utf8"), password);
    assert.equal(readFileSync(state.issuer, "utf8"), issuer);
    assert.match(second.stdout, /existing secret set validated/);
    assert.match(second.stdout, /existing project-scoped issuer configuration validated/);

    const calls = readFileSync(state.log, "utf8");
    const resolver = calls.indexOf("check-host-resolution.mjs");
    const network = calls.indexOf("check-network-preflight.mjs");
    const existingAssets = calls.indexOf("<--state> <existing>");
    const build = calls.indexOf(" <build> <--builder> <default>", existingAssets);
    const up = calls.indexOf(" <up>", build);
    const convergedAssets = calls.indexOf("<--state> <converged>");
    assert.ok(
      resolver >= 0 && network > resolver && existingAssets > network &&
        build > existingAssets && up > build && convergedAssets > up,
      calls,
    );
    assert.match(
      calls,
      / <up> <--no-build> <--detach> <--wait> <--wait-timeout> <900> <--force-recreate>/,
    );
    assert.doesNotMatch(calls, / <up> <--build>/);
    const buildxDirectories = [...calls.matchAll(/^buildx <(.+)>$/gm)].map(
      (match) => match[1],
    );
    assert.equal(buildxDirectories.length, 2, calls);
    for (const directory of buildxDirectories) {
      assert.ok(!directory.startsWith(`${ROOT}/`), directory);
      assert.equal(existsSync(directory), false, `${directory} was not cleaned`);
    }
    assert.doesNotMatch(calls, /--remove-orphans/);
    assert.match(calls, /compose\.demo\.yaml/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("acceptance up proves initial absence atomically and ordinary up stays rerunnable", () => {
  const state = fixture();
  try {
    const accepted = run(state, "up", {}, ["--initial-assets", "absent"]);
    assert.equal(accepted.status, 0, accepted.stderr);
    let calls = readFileSync(state.log, "utf8");
    const absent = calls.indexOf("<--state> <absent>");
    const build = calls.indexOf(" <build> <--builder> <default>");
    const up = calls.indexOf(" <up> <--no-build>");
    assert.ok(absent >= 0 && build > absent && up > build, calls);

    writeFileSync(state.log, "");
    const rerun = run(state, "up");
    assert.equal(rerun.status, 0, rerun.stderr);
    calls = readFileSync(state.log, "utf8");
    assert.match(calls, /<--state> <existing>/);
    assert.doesNotMatch(calls, /<--state> <absent>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("acceptance up refuses present assets and reference absence remains browser-scoped", () => {
  const state = fixture();
  try {
    const present = run(
      state,
      "up",
      { SYNVEDA_FAKE_ABSENT_ASSET_STATUS: "78" },
      ["--initial-assets", "absent"],
    );
    assert.equal(present.status, 78, present.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /<--state> <absent>/);
    assert.doesNotMatch(calls, / <build>| <up>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }

  const reference = fixture("reference");
  try {
    prepareReferenceFixture(reference);
    const refused = run(reference, "up", {}, ["--initial-assets", "absent"]);
    assert.equal(refused.status, 64, refused.stderr);
    assert.match(
      refused.stderr,
      /initial absence requires a suffixed development or reference browser-acceptance project/,
    );
    assert.equal(existsSync(reference.log), false);
  } finally {
    rmSync(reference.scratch, { recursive: true, force: true });
  }
});

test("browser acceptance is a clean one-shot whose exact result gates startup", () => {
  const state = fixture();
  try {
    const result = run(
      state,
      "up",
      { SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance" },
      ["--initial-assets", "absent"],
    );
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    const seccomp = calls.indexOf("check-browser-seccomp.mjs");
    const absent = calls.indexOf("<--state> <absent>");
    const build = calls.indexOf(" <build> <--builder> <default>");
    const up = calls.indexOf(" <up> <--no-build>");
    const browserUp = calls.indexOf(" <up> <--no-build>", up + 1);
    const identity = calls.indexOf("<ps> <--all> <--quiet> <--no-trunc> <browser-acceptance>");
    const wait = calls.indexOf("docker <container> <wait>");
    const converged = calls.indexOf("<--state> <converged>", wait);
    const smoke = calls.indexOf("check-runtime-smoke.mjs", converged);
    assert.ok(
      seccomp >= 0 && absent > seccomp && build > absent && up > build &&
        browserUp > up && identity > browserUp && wait > identity &&
        converged > wait && smoke > converged,
      calls,
    );
    assert.match(
      calls,
      / <up> <--no-build> <--detach> <--wait> <--wait-timeout> <900> <--force-recreate> <--scale> <browser-acceptance=0>/,
    );
    assert.match(
      calls,
      / <up> <--no-build> <--detach> <--no-deps> <--force-recreate> <browser-acceptance>/,
    );
    assert.match(calls, /compose\.browser-acceptance\.yaml/);
    assert.match(calls, /<--profile> <browser-acceptance>/);
    assert.match(calls, /<--browser> <true>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("reference browser acceptance is pull-only and gates smoke after exact success", () => {
  const state = fixture("reference");
  try {
    prepareReferenceFixture(state);
    const result = run(
      state,
      "up",
      { SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance" },
      ["--initial-assets", "absent"],
    );
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    const absent = calls.indexOf("<--state> <absent>");
    const up = calls.indexOf(" <up> <--no-build>");
    const browserUp = calls.indexOf(" <up> <--no-build>", up + 1);
    const wait = calls.indexOf("docker <container> <wait>", browserUp);
    const converged = calls.indexOf("<--state> <converged>", wait);
    const smoke = calls.indexOf("check-runtime-smoke.mjs", converged);
    assert.ok(
      absent >= 0 && up > absent && browserUp > up && wait > browserUp &&
        converged > wait && smoke > converged,
      calls,
    );
    assert.match(calls, /compose\.browser-acceptance\.yaml/);
    assert.doesNotMatch(calls, /compose\.browser-acceptance\.dev\.yaml/);
    assert.doesNotMatch(calls, / <build>|docker <context> <show>|docker <buildx>/);
    assert.match(calls, /<--runtime> <reference>/);
    assert.match(calls, /<--browser> <true>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("browser acceptance rejects unsafe selectors before Docker mutation", () => {
  const cases = [
    {
      extra: { SYNVEDA_COMPOSE_PROFILES: "browser-acceptance" },
      diagnostic: /requires demo,browser-acceptance and optional apalis only/,
    },
    {
      extra: { SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance,semantic" },
      diagnostic: /unsupported profile; allowed: demo,browser-acceptance/,
    },
    {
      extra: { SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance,demo" },
      diagnostic: /duplicate profile was refused/,
    },
    {
      extra: {
        SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
        SYNVEDA_COMPOSE_PROJECT_SUFFIX: "",
      },
      diagnostic:
        /initial absence requires a suffixed development or reference browser-acceptance project/,
    },
    {
      extra: {
        SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
        SYNVEDA_POSTGRES_MODE: "external",
      },
      diagnostic: /demo profile requires bundled PostgreSQL and bundled OIDC/,
    },
    {
      extra: {
        SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
        SYNVEDA_OIDC_MODE: "external",
      },
      diagnostic: /demo profile requires bundled PostgreSQL and bundled OIDC/,
    },
  ];
  for (const testCase of cases) {
    const state = fixture();
    try {
      const refused = run(state, "up", testCase.extra, ["--initial-assets", "absent"]);
      assert.equal(refused.status, 64, refused.stderr);
      assert.match(refused.stderr, testCase.diagnostic);
      assert.equal(existsSync(state.log), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }

  const missingAbsence = fixture();
  try {
    const refused = run(missingAbsence, "up", {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
    });
    assert.equal(refused.status, 64, refused.stderr);
    assert.match(refused.stderr, /requires --initial-assets absent/);
    assert.equal(existsSync(missingAbsence.log), false);
  } finally {
    rmSync(missingAbsence.scratch, { recursive: true, force: true });
  }

  const reference = fixture("reference");
  try {
    prepareReferenceFixture(reference);
    const refused = run(
      reference,
      "up",
      {
        SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
        SYNVEDA_BROWSER_IMAGE: "synveda/browser-acceptance:1.62.1-dev",
      },
      ["--initial-assets", "absent"],
    );
    assert.equal(refused.status, 64, refused.stderr);
    assert.match(refused.stderr, /reference browser acceptance image must use an OCI sha256 digest/);
    const calls = readFileSync(reference.log, "utf8");
    assert.doesNotMatch(calls, / <build>| <up>| <down>|docker <volume> <rm>/);
  } finally {
    rmSync(reference.scratch, { recursive: true, force: true });
  }
});

test("a known browser acceptance failure releases the project lock and never claims success", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const refused = run(
      state,
      "up",
      {
        SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
        SYNVEDA_FAKE_BROWSER_EXIT: "78",
      },
      ["--initial-assets", "absent"],
    );
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /browser acceptance failed/);
    assert.doesNotMatch(refused.stdout, /services converged/);
    assert.equal(existsSync(lockFile), false);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /docker <container> <wait>/);
    assert.doesNotMatch(calls, /<--state> <converged>|check-runtime-smoke\.mjs/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("an uncertain browser container start retains the exact project lock", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const refused = run(
      state,
      "up",
      {
        SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
        SYNVEDA_FAKE_BROWSER_UP_FAIL: "1",
      },
      ["--initial-assets", "absent"],
    );
    assert.equal(refused.status, 43, refused.stderr);
    assert.equal(existsSync(lockFile), true);
    const calls = readFileSync(state.log, "utf8");
    assert.match(
      calls,
      / <up> <--no-build> <--detach> <--no-deps> <--force-recreate> <browser-acceptance>/,
    );
    assert.doesNotMatch(calls, /docker <container> <wait>|<--state> <converged>/);
  } finally {
    if (existsSync(lockFile)) rmSync(lockFile);
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("failed build retains its exact lock and removes only private Buildx state", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const failed = run(state, "up", { SYNVEDA_FAKE_BUILD_FAIL: "1" });
    assert.equal(failed.status, 42, failed.stderr);
    assert.match(failed.stderr, /Docker mutation state is uncertain \(compose-build\)/);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <build> <--builder> <default>/);
    assert.doesNotMatch(calls, / <up>|<--state> <converged>/);
    const directory = calls.match(/^buildx <(.+)>$/m)?.[1];
    assert.ok(directory, calls);
    assert.equal(existsSync(directory), false, `${directory} was not cleaned`);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(
      marker,
      `${state.project}:${failed.pid}\nretained-after-definite-docker-failure compose-build unix:///var/run/docker.sock\n`,
    );
    assert.match(failed.stderr, /once this process exits, down or reset takes the lock over/);

    writeFileSync(state.log, "");
    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);
    assert.equal(readFileSync(state.log, "utf8"), "");

    const down = run(state, "down");
    assert.equal(down.status, 0, down.stderr);
    assert.match(
      down.stderr,
      new RegExp(`took over the lock PID ${failed.pid} kept after a definite Docker failure \\(compose-build\\)`),
    );
    assert.match(readFileSync(state.log, "utf8"), / <down>/);
    assert.equal(existsSync(lockFile), false);
    assert.equal(existsSync(`${dirname(lockFile)}/.${state.project}.takeover`), false);
  } finally {
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("timed-out build retains its exact lock and removes private Buildx state", () => {
  const state = fixture();
  const entered = join(state.scratch, "build-entered");
  const release = join(state.scratch, "build-release");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const timedOut = run(state, "up", {
      SYNVEDA_FAKE_BLOCK_BUILD: "1",
      SYNVEDA_FAKE_BUILD_ENTERED: entered,
      SYNVEDA_FAKE_BUILD_RELEASE: release,
      SYNVEDA_FAKE_BUILD_TIMEOUT: "1",
    });
    assert.equal(timedOut.status, 124, timedOut.stderr);
    assert.match(timedOut.stderr, /command exceeded 1 seconds/);
    assert.match(timedOut.stderr, /Docker mutation state is uncertain \(compose-build\)/);
    assert.equal(existsSync(entered), true);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <build> <--builder> <default>/);
    assert.doesNotMatch(calls, / <up>|<--state> <converged>/);
    const directory = calls.match(/^buildx <(.+)>$/m)?.[1];
    assert.ok(directory, calls);
    assert.equal(existsSync(directory), false, `${directory} was not cleaned`);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${timedOut.pid}\n`);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);
  } finally {
    writeFileSync(release, "continue\n", { mode: 0o600 });
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("interrupted build retains its exact lock and removes private Buildx state", async () => {
  const state = fixture();
  const entered = join(state.scratch, "build-entered");
  const release = join(state.scratch, "build-release");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const wrapper = spawn(WRAPPER, ["up"], {
      cwd: ROOT,
      env: environment(state, {
        SYNVEDA_FAKE_BLOCK_BUILD: "1",
        SYNVEDA_FAKE_BUILD_ENTERED: entered,
        SYNVEDA_FAKE_BUILD_RELEASE: release,
      }),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let errorOutput = "";
    wrapper.stderr.setEncoding("utf8");
    wrapper.stderr.on("data", (chunk) => { errorOutput += chunk; });
    wrapper.stdout.resume();
    const deadline = Date.now() + 8_000;
    while (!existsSync(entered)) {
      assert.ok(Date.now() < deadline, `timed out waiting for ${entered}`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    }
    process.kill(wrapper.pid, "SIGTERM");
    const [status, signal] = await once(wrapper, "close");
    assert.equal(signal, null);
    assert.equal(status, 143, errorOutput);
    assert.match(errorOutput, /Docker mutation state is uncertain \(compose-build\)/);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <build> <--builder> <default>/);
    assert.doesNotMatch(calls, / <up>|<--state> <converged>/);
    const directory = calls.match(/^buildx <(.+)>$/m)?.[1];
    assert.ok(directory, calls);
    assert.equal(existsSync(directory), false, `${directory} was not cleaned`);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${wrapper.pid}\n`);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);
  } finally {
    writeFileSync(release, "continue\n", { mode: 0o600 });
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("development build refuses a non-default context after endpoint pinning", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const refused = run(state, "up", {
      SYNVEDA_FAKE_CONTEXT_NAME: "remote-builder-context",
    });
    assert.equal(refused.status, 69, refused.stderr);
    assert.match(refused.stderr, /pinned Docker build context was refused/);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /docker <context> <show>/);
    assert.doesNotMatch(calls, / <build>| <up>/);
    assert.equal(existsSync(lockFile), false);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("development build requires one running embedded default builder before mutation", () => {
  for (const mode of ["remote", "stopped", "extra-node"]) {
    const state = fixture();
    const lockFile = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${state.project}.lock`,
    );
    try {
      const refused = run(state, "up", { SYNVEDA_FAKE_BUILDER_MODE: mode });
      assert.equal(refused.status, 78, `${mode}: ${refused.stderr}`);
      assert.match(refused.stderr, /^compose-builder: /m);
      assert.doesNotMatch(refused.stderr, /remote|stopped|foreign|tcp/);
      const calls = readFileSync(state.log, "utf8");
      assert.match(calls, /docker <buildx> <inspect> <--timeout> <20s> <default>/);
      assert.doesNotMatch(calls, / <build>| <up>/);
      assert.equal(existsSync(lockFile), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("reference startup is pull-only and never enters the source-build boundary", () => {
  const state = fixture("reference");
  try {
    prepareReferenceFixture(state);
    const result = run(state, "up");
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.match(
      calls,
      / <up> <--no-build> <--detach> <--wait> <--wait-timeout> <900> <--force-recreate>/,
    );
    assert.doesNotMatch(calls, / <build>| <--build>|docker <context> <show>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("up proves created proxy closure and keeps deterministic refusal recoverable", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const refused = run(state, "up", {
      SYNVEDA_FAKE_CONVERGED_ASSET_STATUS: "78",
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.doesNotMatch(refused.stdout, /canonical Compose services converged/);
    const calls = readFileSync(state.log, "utf8");
    const existing = calls.indexOf("<--state> <existing>");
    const up = calls.indexOf(" <up>", existing);
    const converged = calls.indexOf("<--state> <converged>", up);
    assert.ok(existing >= 0 && up > existing && converged > up, calls);
    assert.equal(existsSync(lockFile), false);

    writeFileSync(state.log, "");
    const down = run(state, "down");
    assert.equal(down.status, 0, down.stderr);
    const recoveryCalls = readFileSync(state.log, "utf8");
    assert.match(recoveryCalls, /<--state> <existing>/);
    assert.match(recoveryCalls, /<--state> <stopped>/);
    assert.doesNotMatch(recoveryCalls, /<--state> <converged>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("teardown takes over only a kept lock whose owner exited after a definite Docker failure", () => {
  const state = fixture();
  const lockRoot = join("/tmp", `.synveda-compose-locks-${process.getuid?.() ?? 0}`);
  const lockFile = join(lockRoot, `${state.project}.lock`);
  const takeoverFile = join(lockRoot, `.${state.project}.takeover`);
  const exited = spawnSync("true").pid;
  const definite = "retained-after-definite-docker-failure compose-up unix:///var/run/docker.sock\n";
  const keep = (content) => {
    privateDirectoryForLifecycleTest(lockRoot);
    writeFileSync(lockFile, content, { mode: 0o600 });
    chmodSync(lockFile, 0o600);
  };
  try {
    for (const script of [SECRET_GENERATOR, ISSUER_GENERATOR]) {
      const prepared = spawnSync(script, ["--if-missing"], {
        cwd: ROOT,
        env: environment(state),
        encoding: "utf8",
      });
      assert.equal(prepared.status, 0, prepared.stderr);
    }
    for (const [label, content, action, reason] of [
      ["a running owner", `${state.project}:${process.pid}\n${definite}`, "down", /that kept the lock is still running/],
      ["no recorded failure", `${state.project}:${exited}\n`, "down", undefined],
      ["an unsafe phase", `${state.project}:${exited}\nretained-after-definite-docker-failure Compose_Up unix:///var/run/docker.sock\n`, "down", undefined],
      ["no recorded endpoint", `${state.project}:${exited}\nretained-after-definite-docker-failure compose-up\n`, "down", undefined],
      ["a remote endpoint", `${state.project}:${exited}\nretained-after-definite-docker-failure compose-up tcp://remote.example:2376\n`, "down", undefined],
      ["another project's owner", `other-project:${exited}\n${definite}`, "down", undefined],
      ["a non-teardown action", `${state.project}:${exited}\n${definite}`, "up", undefined],
    ]) {
      keep(content);
      writeFileSync(state.log, "");
      const refused = run(state, action);
      assert.equal(refused.status, 75, `${label}: ${refused.stderr}`);
      assert.match(refused.stderr, /another lifecycle or authority action owns/, label);
      if (reason) assert.match(refused.stderr, reason, label);
      assert.equal(readFileSync(lockFile, "utf8"), content, label);
      assert.doesNotMatch(readFileSync(state.log, "utf8"), / <down>| <up>/, label);
      rmSync(lockFile);
    }

    keep(`${state.project}:${exited}\n${definite}`);
    writeFileSync(takeoverFile, `${state.project}:${exited}\n`, { mode: 0o600 });
    const interrupted = run(state, "down");
    assert.equal(interrupted.status, 75, interrupted.stderr);
    assert.match(interrupted.stderr, /another takeover of .* is running or was interrupted/);
    assert.equal(existsSync(takeoverFile), true);
    rmSync(takeoverFile);

    // A teardown refused before its own mutation leaves the lock for the next one.
    const unconfirmed = run(state, "reset");
    assert.equal(unconfirmed.status, 64, unconfirmed.stderr);
    assert.equal(
      readFileSync(lockFile, "utf8"),
      `${state.project}:${unconfirmed.pid}\n${definite}`,
    );
    // Teardown on another daemon must not discharge the failed one's lock.
    writeFileSync(state.log, "");
    const elsewhere = run(state, "down", { SYNVEDA_FAKE_LOCAL_DOCKER_ENDPOINT: "unix:///run/other-daemon.sock" });
    assert.equal(elsewhere.status, 78, elsewhere.stderr);
    assert.match(elsewhere.stderr, /kept lock failed on Docker endpoint unix:\/\/\/var\/run\/docker\.sock/);
    assert.equal(readFileSync(lockFile, "utf8"), `${state.project}:${elsewhere.pid}\n${definite}`);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), / <down>/);
    const reset = run(state, "reset", { SYNVEDA_CONFIRM_RESET: state.project });
    assert.equal(reset.status, 0, reset.stderr);
    assert.match(reset.stderr, new RegExp(`took over the lock PID ${elsewhere.pid} kept`));
    assert.equal(existsSync(lockFile), false);
  } finally {
    rmSync(lockFile, { force: true });
    rmSync(takeoverFile, { force: true });
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("unavailable post-create asset evidence retains the exact project lock", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const refused = run(state, "up", {
      SYNVEDA_FAKE_CONVERGED_ASSET_STATUS: "69",
    });
    assert.equal(refused.status, 69, refused.stderr);
    assert.match(refused.stderr, /Docker mutation state is uncertain \(compose-up\)/);
    marker = readFileSync(lockFile, "utf8");
    assert.match(marker, new RegExp(`^${state.project}:[1-9][0-9]*\\n$`));
  } finally {
    if (
      marker !== undefined && existsSync(lockFile) &&
      readFileSync(lockFile, "utf8") === marker
    ) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("down retains data and reset requires exact confirmation", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    const secret = readFileSync(join(state.secrets, "synveda_kms_key"), "utf8");
    const issuer = readFileSync(state.issuer, "utf8");

    const down = run(state, "down");
    assert.equal(down.status, 0, down.stderr);
    assert.equal(existsSync(state.secrets), true);
    assert.equal(readFileSync(join(state.secrets, "synveda_kms_key"), "utf8"), secret);

    // Reset removes the cluster an open ceremony's position belongs to.
    const ceremony = join(dirname(state.secrets), "pitr-ceremony.json");
    writeFileSync(ceremony, "{}\n", { mode: 0o600 });
    const refused = run(state, "reset", { SYNVEDA_FAKE_VOLUME_MODE: "exact" });
    assert.equal(refused.status, 64);
    assert.match(refused.stderr, new RegExp(`SYNVEDA_CONFIRM_RESET=${state.project}`));
    assert.ok(existsSync(ceremony), "a refused reset keeps the ceremony record");

    const reset = run(state, "reset", {
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_CONFIRM_RESET: state.project,
    });
    assert.equal(reset.status, 0, reset.stderr);
    assert.ok(!existsSync(ceremony));
    assert.equal(readFileSync(join(state.secrets, "synveda_kms_key"), "utf8"), secret);
    assert.equal(readFileSync(state.issuer, "utf8"), issuer);
    const calls = readFileSync(state.log, "utf8");
    assert.match(
      calls,
      new RegExp(`docker <volume> <rm> <${state.project}_postgres-data>`),
    );
    assert.doesNotMatch(calls, /down> <-v>|prune|system/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("observability selects one private overlay and routes exact smoke evidence", () => {
  const state = fixture();
  const profile = { SYNVEDA_COMPOSE_PROFILES: "observability" };
  try {
    const up = run(state, "up", profile);
    assert.equal(up.status, 0, up.stderr);
    let calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.observability\.yaml>/);
    assert.match(calls, /<--profile> <observability>/);

    writeFileSync(state.log, "");
    const smoke = run(state, "smoke", profile);
    assert.equal(smoke.status, 0, smoke.stderr);
    calls = readFileSync(state.log, "utf8");
    assert.match(
      calls,
      /check-runtime-smoke\.mjs>.*<--observability> <true>.*<--prometheus-url> <http:\/\/127\.0\.0\.1:9090>/,
    );
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("experimental Apalis selects only its private process overlay and exact smoke evidence", () => {
  const state = fixture();
  const profile = { SYNVEDA_COMPOSE_PROFILES: "apalis" };
  try {
    const up = run(state, "up", profile);
    assert.equal(up.status, 0, up.stderr);
    let calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.apalis\.yaml>/);
    assert.match(calls, /compose\.apalis\.dev\.yaml>/);
    assert.match(calls, /<--profile> <apalis>/);
    assert.doesNotMatch(calls, /compose\.observability\.yaml>|compose\.external\.yaml>/);

    writeFileSync(state.log, "");
    const smoke = run(state, "smoke", profile);
    assert.equal(smoke.status, 0, smoke.stderr);
    calls = readFileSync(state.log, "utf8");
    assert.match(calls, /check-runtime-smoke\.mjs>.*<--apalis> <true>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("experimental Apalis refuses external providers and unproved lifecycle actions", () => {
  for (const extra of [
    { SYNVEDA_COMPOSE_PROFILES: "apalis", SYNVEDA_POSTGRES_MODE: "external" },
    { SYNVEDA_COMPOSE_PROFILES: "apalis", SYNVEDA_OIDC_MODE: "external" },
  ]) {
    const state = fixture();
    try {
      const refused = run(state, "config", extra);
      assert.equal(refused.status, 64, refused.stderr);
      assert.match(refused.stderr, /experimental Apalis requires bundled PostgreSQL and bundled OIDC/);
      assert.equal(existsSync(state.log), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }

  for (const action of [
    "backup",
    "restore-smoke",
    "upgrade-smoke",
    "restart-gateway",
  ]) {
    const state = fixture();
    try {
      const refused = run(state, action, { SYNVEDA_COMPOSE_PROFILES: "apalis" });
      assert.equal(refused.status, 69, `${action}: ${refused.stderr}`);
      assert.match(refused.stderr, /experimental Apalis is unavailable for this lifecycle action/);
      assert.equal(existsSync(state.log), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("experimental Apalis down retains its queue and confirmed reset removes it before product data", () => {
  const state = fixture();
  const profile = { SYNVEDA_COMPOSE_PROFILES: "apalis" };
  try {
    assert.equal(run(state, "up", profile).status, 0);
    writeFileSync(state.log, "");
    const down = run(state, "down", {
      ...profile,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
    });
    assert.equal(down.status, 0, down.stderr);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<volume> <rm>/);

    writeFileSync(state.log, "");
    const reset = run(state, "reset", {
      ...profile,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_CONFIRM_RESET: state.project,
    });
    assert.equal(reset.status, 0, reset.stderr);
    const calls = readFileSync(state.log, "utf8");
    const queueRemoval = calls.indexOf(
      `docker <volume> <rm> <${state.project}_apalis-data>`,
    );
    const productRemoval = calls.indexOf(
      `docker <volume> <rm> <${state.project}_postgres-data>`,
    );
    assert.ok(queueRemoval >= 0 && productRemoval > queueRemoval, calls);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("external OTLP selects one TLS exporter overlay and composes with local metrics", () => {
  for (const [profiles, configName] of [
    ["demo", "collector.external.yaml"],
    ["observability", "collector.external.observability.yaml"],
  ]) {
    const state = fixture();
    const collectorConfig = join(ROOT, "deploy/compose/configs/otel", configName);
    try {
      const up = run(state, "up", {
        SYNVEDA_COMPOSE_PROFILES: profiles,
        SYNVEDA_OTLP_MODE: "external",
        SYNVEDA_OTLP_EXPORT_ENDPOINT: "telemetry.lifecycle.example:4317",
        SYNVEDA_RENDER_OTEL_COLLECTOR_CONFIG: "/tmp/ambient-injection.yaml",
        SYNVEDA_FAKE_EXPECT_COLLECTOR_CONFIG: collectorConfig,
      });
      assert.equal(up.status, 0, up.stderr);
      const calls = readFileSync(state.log, "utf8");
      assert.equal(calls.match(/compose\.otlp-external\.yaml>/g)?.length, 3, calls);
      assert.doesNotMatch(calls, /ambient-injection/);
      if (profiles === "observability") {
        assert.match(calls, /compose\.observability\.yaml>/);
      }
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("external OTLP refuses ambiguous selectors and endpoints before Docker", () => {
  const cases = [
    [{ SYNVEDA_OTLP_MODE: "remote" }, /SYNVEDA_OTLP_MODE must be discard\|external/],
    [
      { SYNVEDA_OTLP_MODE: "external" },
      /SYNVEDA_OTLP_EXPORT_ENDPOINT must be a lower-case DNS name and canonical TCP port/,
    ],
    [
      { SYNVEDA_OTLP_EXPORT_ENDPOINT: "telemetry.lifecycle.example:4317" },
      /accepted only when SYNVEDA_OTLP_MODE=external/,
    ],
    ...[
      "https://telemetry.lifecycle.example:4317",
      "TELEMETRY.lifecycle.example:4317",
      "127.0.0.1:4317",
      "telemetry.lifecycle.example",
      "telemetry.lifecycle.example:04317",
      "telemetry.lifecycle.example:0",
      "telemetry.lifecycle.example:65536",
      "user@telemetry.lifecycle.example:4317",
      "telemetry.lifecycle.example:4317/path",
    ].map((endpoint) => [
      { SYNVEDA_OTLP_MODE: "external", SYNVEDA_OTLP_EXPORT_ENDPOINT: endpoint },
      /SYNVEDA_OTLP_EXPORT_ENDPOINT must be a lower-case DNS name and canonical TCP port/,
    ]),
  ];
  for (const [extra, diagnostic] of cases) {
    const state = fixture();
    try {
      const refused = run(state, "config", extra);
      assert.equal(refused.status, 64, refused.stderr);
      assert.match(refused.stderr, diagnostic);
      assert.equal(existsSync(state.log), false, "refused input reached Docker");
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("external PostgreSQL and OIDC start through the same product graph with strict TLS inputs", () => {
  const state = fixture();
  try {
    const external = prepareExternalPostgresFixture(state);
    const before = Object.fromEntries(
      [
        "synveda_migrator_database_url",
        "synveda_gateway_database_url",
        "synveda_worker_database_url",
        "synveda_kms_key",
        "postgres_root_ca",
      ].map((name) => [name, readFileSync(join(state.secrets, name), "utf8")]),
    );
    const up = run(state, "up", external);
    assert.equal(up.status, 0, up.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.external-postgres\.yaml>/);
    assert.match(calls, /compose\.external\.yaml>/);
    assert.doesNotMatch(calls, /compose\.postgres\.yaml>|compose\.keycloak\.yaml>/);
    assert.match(calls, / <up> <--no-build> <--detach> <--wait>/);
    for (const [name, value] of Object.entries(before)) {
      assert.equal(readFileSync(join(state.secrets, name), "utf8"), value, name);
    }
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("external PostgreSQL refuses unsafe CA files before Compose mutation", () => {
  const mutations = [
    ["missing", (path) => rmSync(path)],
    ["empty", (path) => writeFileSync(path, "", { mode: 0o600 })],
    ["public", (path) => chmodSync(path, 0o644)],
    [
      "symlink",
      (path, state) => {
        const target = join(state.runtime, "root-ca-target");
        writeFileSync(target, "fixture\n", { mode: 0o600 });
        rmSync(path);
        symlinkSync(target, path);
      },
    ],
  ];
  for (const [name, mutate] of mutations) {
    const state = fixture();
    try {
      const external = prepareExternalPostgresFixture(state);
      mutate(join(state.secrets, "postgres_root_ca"), state);
      const refused = run(state, "up", external);
      assert.equal(refused.status, 78, `${name}: ${refused.stderr}`);
      assert.match(refused.stderr, /required postgres_root_ca file/);
      const calls = existsSync(state.log) ? readFileSync(state.log, "utf8") : "";
      assert.doesNotMatch(calls, / <build>| <up>/, name);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("external PostgreSQL keeps bundled identity and owned-data actions out of scope", () => {
  for (const [action, extra, diagnostic] of [
    [
      "up",
      { SYNVEDA_POSTGRES_MODE: "external", SYNVEDA_COMPOSE_PROFILES: "" },
      /executable external PostgreSQL currently requires external OIDC/,
    ],
    [
      "reset",
      {
        SYNVEDA_POSTGRES_MODE: "external",
        SYNVEDA_OIDC_MODE: "external",
        SYNVEDA_COMPOSE_PROFILES: "",
      },
      /acceptance, restore and reset are unavailable/,
    ],
  ]) {
    const state = fixture();
    try {
      const refused = run(state, action, extra);
      assert.equal(refused.status, 69, refused.stderr);
      assert.match(refused.stderr, diagnostic);
      assert.equal(existsSync(state.log), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }

  const state = fixture();
  try {
    const refused = spawnSync(SECRET_GENERATOR, ["--if-missing"], {
      cwd: ROOT,
      env: environment(state, { SYNVEDA_POSTGRES_MODE: "external" }),
      encoding: "utf8",
    });
    assert.equal(refused.status, 69, refused.stderr);
    assert.match(refused.stderr, /credentials and CA are operator-owned/);
    assert.equal(existsSync(state.secrets), false);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("observability refuses an unpinned image and unsafe operator ports", () => {
  for (const [extra, diagnostic] of [
    [
      { SYNVEDA_PROMETHEUS_IMAGE: "prom/prometheus:v3.13.3-distroless" },
      /Prometheus image must use an OCI sha256 digest/,
    ],
    [{ SYNVEDA_PROMETHEUS_PORT: "80" }, /1024 through 65535 distinct/],
    [{ SYNVEDA_PROMETHEUS_PORT: "08080" }, /canonical integer/],
    [{ SYNVEDA_PROMETHEUS_PORT: "8080" }, /1024 through 65535 distinct/],
    [{ SYNVEDA_PROMETHEUS_PORT: "65536" }, /1024 through 65535 distinct/],
  ]) {
    const state = fixture();
    try {
      const preparedEnvironment = environment(state, {
        SYNVEDA_COMPOSE_PROFILES: "observability",
      });
      for (const script of [SECRET_GENERATOR, ISSUER_GENERATOR]) {
        const prepared = spawnSync(script, ["--if-missing"], {
          cwd: ROOT,
          env: preparedEnvironment,
          encoding: "utf8",
        });
        assert.equal(prepared.status, 0, prepared.stderr);
      }
      const refused = run(state, "config", {
        SYNVEDA_COMPOSE_PROFILES: "observability",
        ...extra,
      });
      assert.equal(refused.status, 64, refused.stderr);
      assert.match(refused.stderr, diagnostic);
      assert.equal(existsSync(state.log), false, "refused input reached Docker");
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("observability down retains metrics and confirmed reset removes them before data", () => {
  const state = fixture();
  const profile = { SYNVEDA_COMPOSE_PROFILES: "observability" };
  try {
    assert.equal(run(state, "up", profile).status, 0);
    writeFileSync(state.log, "");
    const down = run(state, "down", {
      ...profile,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
    });
    assert.equal(down.status, 0, down.stderr);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<volume> <rm>/);

    writeFileSync(state.log, "");
    const reset = run(state, "reset", {
      ...profile,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_CONFIRM_RESET: state.project,
    });
    assert.equal(reset.status, 0, reset.stderr);
    const calls = readFileSync(state.log, "utf8");
    const metricsRemoval = calls.indexOf(
      `docker <volume> <rm> <${state.project}_prometheus-data>`,
    );
    const dataRemoval = calls.indexOf(
      `docker <volume> <rm> <${state.project}_postgres-data>`,
    );
    assert.ok(metricsRemoval >= 0 && dataRemoval > metricsRemoval, calls);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("observability down refuses post-stop metrics-volume drift", () => {
  const state = fixture();
  const profile = { SYNVEDA_COMPOSE_PROFILES: "observability" };
  try {
    assert.equal(run(state, "up", profile).status, 0);
    writeFileSync(state.log, "");
    const refused = run(state, "down", {
      ...profile,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_FAKE_VOLUME_CONTRACT: "drift-after-down",
      SYNVEDA_FAKE_VOLUME_CONTRACT_KEY: "prometheus-data",
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /exact project prometheus-data volume contract was refused/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /<volume> <rm>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("browser acceptance reset removes its private receipt and credential volume first", () => {
  const state = fixture();
  const profiles = {
    SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
  };
  try {
    assert.equal(
      run(state, "up", profiles, ["--initial-assets", "absent"]).status,
      0,
    );
    writeFileSync(state.log, "");
    const reset = run(state, "reset", {
      ...profiles,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_CONFIRM_RESET: state.project,
    });
    assert.equal(reset.status, 0, reset.stderr);
    const calls = readFileSync(state.log, "utf8");
    const browserRemoval = calls.indexOf(
      `docker <volume> <rm> <${state.project}_browser-acceptance-state>`,
    );
    const dataRemoval = calls.indexOf(
      `docker <volume> <rm> <${state.project}_postgres-data>`,
    );
    assert.ok(browserRemoval >= 0 && dataRemoval > browserRemoval, calls);
    assert.doesNotMatch(calls, /down> <-v>|prune|system/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("browser acceptance reset refuses a foreign fixture-state volume before shutdown", () => {
  const state = fixture();
  const profiles = {
    SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
  };
  try {
    assert.equal(
      run(state, "up", profiles, ["--initial-assets", "absent"]).status,
      0,
    );
    writeFileSync(state.log, "");
    const refused = run(state, "reset", {
      ...profiles,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_FAKE_VOLUME_CONTRACT: "wrong-driver",
      SYNVEDA_FAKE_VOLUME_CONTRACT_KEY: "browser-acceptance-state",
      SYNVEDA_CONFIRM_RESET: state.project,
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(
      refused.stderr,
      /exact project browser-acceptance-state volume contract was refused/,
    );
    assert.doesNotMatch(readFileSync(state.log, "utf8"), / <down>|<volume> <rm>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("browser-profile down refuses a foreign fixture-state volume before shutdown", () => {
  const state = fixture();
  const profiles = {
    SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
  };
  try {
    assert.equal(
      run(state, "up", profiles, ["--initial-assets", "absent"]).status,
      0,
    );
    writeFileSync(state.log, "");
    const refused = run(state, "down", {
      ...profiles,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_FAKE_VOLUME_CONTRACT: "wrong-driver",
      SYNVEDA_FAKE_VOLUME_CONTRACT_KEY: "browser-acceptance-state",
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(
      refused.stderr,
      /exact project browser-acceptance-state volume contract was refused/,
    );
    assert.doesNotMatch(readFileSync(state.log, "utf8"), / <down>|<volume> <rm>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("reset refuses unavailable, ambiguous, or drifted volume authority before mutation", () => {
  const cases = [
    {
      extra: { SYNVEDA_FAKE_VOLUME_INVENTORY_ERROR: "1" },
      status: 69,
      error: /volume inventory was unavailable/,
    },
    {
      extra: { SYNVEDA_FAKE_VOLUME_MODE: "named-only" },
      status: 78,
      error: /exact project postgres-data volume inventory was refused/,
    },
    {
      extra: { SYNVEDA_FAKE_VOLUME_MODE: "labelled-wrong-name" },
      status: 78,
      error: /exact project postgres-data volume inventory was refused/,
    },
    ...["wrong-driver", "wrong-scope", "wrong-options"].map((contract) => ({
      extra: {
        SYNVEDA_FAKE_VOLUME_MODE: "exact",
        SYNVEDA_FAKE_VOLUME_CONTRACT: contract,
      },
      status: 78,
      error: /exact project postgres-data volume contract was refused/,
    })),
    {
      extra: {
        SYNVEDA_FAKE_VOLUME_MODE: "exact",
        SYNVEDA_FAKE_VOLUME_CONTRACT: "inspect-error",
      },
      status: 69,
      error: /exact project postgres-data volume inspection failed/,
    },
  ];

  for (const item of cases) {
    const state = fixture();
    try {
      assert.equal(run(state, "up").status, 0);
      writeFileSync(state.log, "");
      const refused = run(state, "reset", {
        SYNVEDA_CONFIRM_RESET: state.project,
        ...item.extra,
      });
      assert.equal(refused.status, item.status, refused.stderr);
      assert.match(refused.stderr, item.error);
      const calls = readFileSync(state.log, "utf8");
      assert.doesNotMatch(calls, / <down>|docker <volume> <rm>/, calls);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("reset preserves authority state when the volume contract changes after shutdown", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const refused = run(state, "reset", {
      SYNVEDA_CONFIRM_RESET: state.project,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_FAKE_VOLUME_CONTRACT: "drift-after-down",
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(
      refused.stderr,
      /exact project postgres-data volume contract was refused/,
    );
    assert.equal(existsSync(state.authority), true);
    assert.equal(existsSync(state.gate), true);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <down>/);
    assert.doesNotMatch(calls, /docker <volume> <rm>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("reset refuses an unavailable post-removal inventory before authority deletion", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const refused = run(state, "reset", {
      SYNVEDA_CONFIRM_RESET: state.project,
      SYNVEDA_FAKE_VOLUME_MODE: "exact",
      SYNVEDA_FAKE_POST_REMOVE_INVENTORY_ERROR: "1",
    });
    assert.equal(refused.status, 69, refused.stderr);
    assert.match(
      refused.stderr,
      /named project postgres-data volume inventory was unavailable/,
    );
    assert.equal(existsSync(state.authority), true);
    assert.equal(existsSync(state.gate), true);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("hosts plan is content-free and smoke is routed through bounded checkers", () => {
  const state = fixture();
  try {
    const plan = run(state, "hosts-plan");
    assert.equal(plan.status, 0, plan.stderr);
    assert.equal(
      plan.stdout,
      `# BEGIN SYNVEDA ${state.project}\n127.0.0.1 app.synveda.test auth.synveda.test\n# END SYNVEDA ${state.project}\n`,
    );
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const smoke = run(state, "smoke");
    assert.equal(smoke.status, 0, smoke.stderr);
    const calls = readFileSync(state.log, "utf8");
    const existingAssets = calls.indexOf("<--state> <existing>");
    const convergedAssets = calls.indexOf("<--state> <converged>");
    const runtimeSmoke = calls.indexOf("check-runtime-smoke.mjs");
    assert.ok(
      existingAssets >= 0 && convergedAssets > existingAssets &&
        runtimeSmoke > convergedAssets,
      calls,
    );
    assert.match(calls, /docker .* <ps> <--all> <--format> <json>/);
    assert.match(calls, /node <.*check-runtime-smoke\.mjs>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("owned development host state precedes every Docker prerequisite", () => {
  for (const action of ["resolver-check", "up", "smoke", "restart-gateway"]) {
    const state = fixture();
    const lockFile = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${state.project}.lock`,
    );
    try {
      const refused = run(state, action, { SYNVEDA_FAKE_HOSTS_STATUS: "absent" });
      assert.equal(refused.status, 78, `${action}: ${refused.stderr}`);
      assert.match(refused.stderr, /hosts mapping is absent, expected installed/);
      assert.match(refused.stderr, /development hostname prerequisite failed/);
      assert.match(refused.stderr, /make compose-hosts-status and make compose-hosts-plan/);
      assert.match(refused.stderr, /SYNVEDA_CONFIRM_HOSTS_INSTALL=install:127\.0\.0\.1:/);
      assert.match(refused.stderr, /make compose-resolver-check/);
      const calls = readFileSync(state.log, "utf8");
      assert.match(
        calls,
        /manage-hosts-file\.mjs> <status>[^\n]*<--expect> <installed>/,
      );
      assert.doesNotMatch(
        calls,
        /check-host-resolution\.mjs|check-network-preflight\.mjs|check-compose-assets\.mjs|check-runtime-smoke\.mjs|^docker/m,
      );
      assert.equal(existsSync(lockFile), false, `${action} retained a certain preflight lock`);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("up distinguishes owned status, endpoint pin, full resolution, and mutation order", () => {
  const state = fixture();
  try {
    const result = run(state, "up");
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.equal(
      [...calls.matchAll(/manage-hosts-file\.mjs> <status>[^\n]*<--expect> <installed>/g)]
        .length,
      2,
      calls,
    );
    const firstStatus = calls.indexOf("manage-hosts-file.mjs> <status>");
    const endpointPin = calls.indexOf(
      "check-host-resolution.mjs> <--docker-only> <true> <--print-docker-endpoint> <true>",
    );
    const repeatedStatus = calls.indexOf("manage-hosts-file.mjs> <status>", firstStatus + 1);
    const fullResolver = calls.indexOf(
      "check-host-resolution.mjs> <--runtime> <development>",
      endpointPin + 1,
    );
    const network = calls.indexOf("check-network-preflight.mjs>", fullResolver + 1);
    const build = calls.indexOf(" <build> <--builder> <default>", network + 1);
    const up = calls.indexOf(" <up> <--no-build>", build + 1);
    assert.ok(
      firstStatus >= 0 &&
        endpointPin > firstStatus &&
        repeatedStatus > endpointPin &&
        fullResolver > repeatedStatus &&
        network > fullResolver &&
        build > network &&
        up > build,
      calls,
    );
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("logical backup stops writers, publishes a linked recovery set, resumes, and smokes", () => {
  const state = fixture();
  const roots = recoveryRoots(state);
  const backupId = "lifecycle-success";
  try {
    assert.equal(run(state, "up").status, 0);
    const kms = readFileSync(join(state.secrets, "synveda_kms_key"), "utf8").trim();
    const convergence = readFileSync(
      join(state.secrets, "keycloak_convergence_admin_password"),
      "utf8",
    ).trim();
    writeFileSync(state.log, "");
    const result = run(state, "backup", {
      ...roots.environment,
      SYNVEDA_BACKUP_ID: backupId,
    });
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    const preflight = calls.indexOf("check-runtime-smoke.mjs");
    const stop = calls.indexOf(
      " <stop> <--timeout> <210> <gateway> <worker> <keycloak-realm-convergence> <keycloak>",
    );
    const dump = calls.indexOf(" <run> <--rm> <--no-deps> <database-backup>", stop);
    const resume = calls.indexOf(
      " <up> <--no-build> <--detach> <--wait> <--wait-timeout>",
      dump,
    );
    const postflight = calls.indexOf("check-runtime-smoke.mjs", resume);
    assert.ok(
      preflight >= 0 && stop > preflight && dump > stop && resume > dump && postflight > resume,
      calls,
    );
    assert.deepEqual(
      readdirSync(join(roots.database, backupId)).sort(),
      ["keycloak.dump", "manifest.json", "synveda.dump"],
    );
    assert.deepEqual(
      readdirSync(join(roots.secrets, backupId)).sort(),
      [
        "keycloak_convergence_admin_password",
        "manifest.json",
        "synveda_kms_key",
        "synveda_kms_key_ref",
      ],
    );
    assert.doesNotMatch(`${result.stdout}${result.stderr}${calls}`, new RegExp(`${kms}|${convergence}`));
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("logical backup always attempts writer resumption after ordinary stop or dump failure", () => {
  for (const failure of ["stop", "dump"]) {
    const state = fixture();
    const roots = recoveryRoots(state);
    try {
      assert.equal(run(state, "up").status, 0);
      writeFileSync(state.log, "");
      const result = run(state, "backup", {
        ...roots.environment,
        SYNVEDA_BACKUP_ID: `lifecycle-${failure}-failure`,
        ...(failure === "stop"
          ? { SYNVEDA_FAKE_BACKUP_STOP_FAIL: "1" }
          : { SYNVEDA_FAKE_BACKUP_FAIL: "1" }),
      });
      assert.equal(result.status, failure === "stop" ? 46 : 47, result.stderr);
      assert.match(result.stderr, /publication did not complete/);
      const calls = readFileSync(state.log, "utf8");
      const stop = calls.indexOf(" <stop> <--timeout> <210>");
      const dump = calls.indexOf(" <run> <--rm> <--no-deps> <database-backup>");
      const resume = calls.indexOf(
        " <up> <--no-build> <--detach> <--wait> <--wait-timeout>",
        stop,
      );
      assert.ok(stop >= 0 && resume > stop, calls);
      if (failure === "stop") assert.equal(dump, -1, calls);
      else assert.ok(dump > stop && resume > dump, calls);
      assert.equal(existsSync(join(roots.database, `lifecycle-${failure}-failure`)), false);
      assert.equal(existsSync(join(roots.secrets, `lifecycle-${failure}-failure`)), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("logical backup never nests into a destination that appears during publication", () => {
  const state = fixture();
  const roots = recoveryRoots(state);
  const backupId = "late-destination";
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const result = run(state, "backup", {
      ...roots.environment,
      SYNVEDA_BACKUP_ID: backupId,
      SYNVEDA_FAKE_LATE_DATABASE_FINAL: "1",
    });
    assert.equal(result.status, 73, result.stderr);
    assert.match(result.stderr, /destination appeared before publication/);
    assert.match(result.stderr, /publication did not complete/);
    assert.deepEqual(
      readdirSync(join(roots.database, backupId)),
      ["sentinel"],
      "the winning destination was modified or received a nested stage",
    );
    assert.equal(
      readFileSync(join(roots.database, backupId, "sentinel"), "utf8"),
      "winning recovery set\n",
    );
    assert.equal(existsSync(join(roots.secrets, backupId)), true);
    const calls = readFileSync(state.log, "utf8");
    assert.match(
      calls,
      / <up> <--no-build> <--detach> <--wait> <--wait-timeout> <3600> <--no-recreate> <keycloak> <keycloak-realm-convergence> <worker> <gateway>/,
    );
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("restore confirmation is refused before target generation, locking, or Docker", () => {
  const state = fixture();
  const roots = recoveryRoots(state);
  try {
    const result = run(state, "restore-smoke", {
      ...roots.environment,
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_RESTORE_SOURCE_PROJECT: "synveda-development-acceptance-source",
      SYNVEDA_BACKUP_ID: "refused-restore",
    });
    assert.equal(result.status, 64, result.stderr);
    assert.match(result.stderr, /requires SYNVEDA_CONFIRM_RESTORE=/);
    assert.equal(existsSync(state.log), false);
    assert.equal(existsSync(state.secrets), false);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("restore refuses a target tenant that is not the backed-up source tenant", () => {
  const source = fixture();
  const target = fixture();
  const roots = recoveryRoots(source);
  const backupId = "tenant-mismatch";
  try {
    assert.equal(run(source, "up").status, 0);
    const backedUp = run(source, "backup", {
      ...roots.environment,
      SYNVEDA_BACKUP_ID: backupId,
    });
    assert.equal(backedUp.status, 0, backedUp.stderr);
    const refused = run(target, "restore-smoke", {
      ...roots.environment,
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_RESTORE_SOURCE_PROJECT: source.project,
      SYNVEDA_BACKUP_ID: backupId,
      SYNVEDA_BOOTSTRAP_TENANT_ID: "019b53c0-7c00-7000-8000-000000000046",
      SYNVEDA_CONFIRM_RESTORE: `${source.project}:${backupId}:${target.project}`,
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /database manifest values were refused/);
    const calls = existsSync(target.log) ? readFileSync(target.log, "utf8") : "";
    assert.doesNotMatch(calls, / <config>| <build>| <up>| <run>/);
  } finally {
    rmSync(target.scratch, { recursive: true, force: true });
    rmSync(source.scratch, { recursive: true, force: true });
  }
});

test("restore refusal preserves every existing target recovery credential", () => {
  const source = fixture();
  const target = fixture();
  const roots = recoveryRoots(source);
  const backupId = "existing-target-refusal";
  try {
    assert.equal(run(source, "up").status, 0);
    const backedUp = run(source, "backup", {
      ...roots.environment,
      SYNVEDA_BACKUP_ID: backupId,
    });
    assert.equal(backedUp.status, 0, backedUp.stderr);
    assert.equal(run(target, "up").status, 0);
    const names = [
      "synveda_kms_key",
      "synveda_kms_key_ref",
      "keycloak_convergence_admin_password",
    ];
    const before = new Map(
      names.map((name) => [name, readFileSync(join(target.secrets, name))]),
    );
    writeFileSync(target.log, "");

    const refused = run(target, "restore-smoke", {
      ...roots.environment,
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_RESTORE_SOURCE_PROJECT: source.project,
      SYNVEDA_BACKUP_ID: backupId,
      SYNVEDA_CONFIRM_RESTORE: `${source.project}:${backupId}:${target.project}`,
      SYNVEDA_FAKE_ABSENT_ASSET_STATUS: "78",
    });
    assert.equal(refused.status, 78, refused.stderr);
    for (const name of names) {
      assert.deepEqual(
        readFileSync(join(target.secrets, name)),
        before.get(name),
        `${name} changed before target absence was proved`,
      );
    }
    const calls = readFileSync(target.log, "utf8");
    assert.match(calls, /check-compose-assets\.mjs>.*<--state> <absent>/);
    assert.doesNotMatch(calls, / <build>| <up>| <run>/);
  } finally {
    rmSync(target.scratch, { recursive: true, force: true });
    rmSync(source.scratch, { recursive: true, force: true });
  }
});

test("recovery roots are separated and repository-safe after physical canonicalization", () => {
  for (const scenario of ["overlap", "repository"]) {
    const state = fixture();
    const physical = join(state.scratch, "physical-recovery");
    const aliasA = join(state.scratch, "alias-a");
    const aliasB = join(state.scratch, "alias-b");
    const repositoryDirectory = join(
      ROOT,
      `.cpr45-recovery-root-${randomBytes(8).toString("hex")}`,
    );
    try {
      assert.equal(run(state, "up").status, 0);
      writeFileSync(state.log, "");
      privateDirectoryForLifecycleTest(physical);
      privateDirectoryForLifecycleTest(join(physical, "database"));
      privateDirectoryForLifecycleTest(join(physical, "database", "secrets"));
      symlinkSync(physical, aliasA);
      let databaseRoot = join(aliasA, "database");
      let secretRoot;
      if (scenario === "overlap") {
        symlinkSync(physical, aliasB);
        secretRoot = join(aliasB, "database", "secrets");
      } else {
        privateDirectoryForLifecycleTest(repositoryDirectory);
        symlinkSync(ROOT, aliasB);
        secretRoot = join(aliasB, repositoryDirectory.slice(ROOT.length + 1));
      }
      const refused = run(state, "backup", {
        SYNVEDA_DATABASE_BACKUP_ROOT: databaseRoot,
        SYNVEDA_RECOVERY_SECRETS_ROOT: secretRoot,
        SYNVEDA_BACKUP_ID: `canonical-${scenario}`,
      });
      assert.equal(refused.status, 78, `${scenario}: ${refused.stderr}`);
      assert.match(
        refused.stderr,
        scenario === "overlap"
          ? /canonical database and recovery-secret roots must not overlap/
          : /canonical recovery roots inside the repository must use deploy\/compose\/backups/,
      );
      const calls = existsSync(state.log) ? readFileSync(state.log, "utf8") : "";
      assert.doesNotMatch(calls, / <stop>|database-backup/);
    } finally {
      rmSync(repositoryDirectory, { recursive: true, force: true });
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("logical recovery fails closed for external PostgreSQL or OIDC", () => {
  for (const action of ["backup", "restore-smoke"]) {
    for (const [name, value] of [
      ["SYNVEDA_POSTGRES_MODE", "external"],
      ["SYNVEDA_OIDC_MODE", "external"],
    ]) {
      const state = fixture();
      try {
        const result = run(state, action, {
          SYNVEDA_COMPOSE_PROFILES:
            action === "restore-smoke" ? "demo,browser-acceptance" : "",
          [name]: value,
        });
        assert.equal(
          result.status,
          69,
          `${action}/${name}: ${result.stderr}`,
        );
        assert.match(
          result.stderr,
          /logical recovery currently requires bundled/,
        );
        assert.equal(existsSync(state.log), false);
      } finally {
        rmSync(state.scratch, { recursive: true, force: true });
      }
    }
  }
});

test("isolated restore verifies recovered state before graph convergence and browser login", () => {
  const source = fixture();
  const target = fixture();
  const roots = recoveryRoots(source);
  const backupId = "lifecycle-restore";
  try {
    assert.equal(run(source, "up").status, 0);
    const backedUp = run(source, "backup", {
      ...roots.environment,
      SYNVEDA_BACKUP_ID: backupId,
    });
    assert.equal(backedUp.status, 0, backedUp.stderr);
    const recoveredSecrets = join(roots.secrets, backupId);
    writeFileSync(target.log, "");
    const restored = run(target, "restore-smoke", {
      ...roots.environment,
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_RESTORE_SOURCE_PROJECT: source.project,
      SYNVEDA_BACKUP_ID: backupId,
      SYNVEDA_CONFIRM_RESTORE: `${source.project}:${backupId}:${target.project}`,
    });
    assert.equal(restored.status, 0, restored.stderr);
    for (const name of [
      "synveda_kms_key",
      "synveda_kms_key_ref",
      "keycloak_convergence_admin_password",
    ]) {
      assert.equal(
        readFileSync(join(target.secrets, name), "utf8"),
        readFileSync(join(recoveredSecrets, name), "utf8"),
        `${name} was not installed into the restored target`,
      );
    }
    const calls = readFileSync(target.log, "utf8");
    const synvedaBootstrap = " <run> <--rm> <--no-deps> <--no-TTY> <--pull> <never> <database-bootstrap>";
    const keycloakBootstrap = " <run> <--rm> <--no-deps> <--no-TTY> <--pull> <never> <keycloak-database-bootstrap>";
    const firstSynvedaBootstrap = calls.indexOf(synvedaBootstrap);
    const firstKeycloakBootstrap = calls.indexOf(keycloakBootstrap, firstSynvedaBootstrap);
    const databaseRestore = calls.indexOf(
      " <run> <--rm> <--no-deps> <database-restore>",
      firstKeycloakBootstrap,
    );
    const secondSynvedaBootstrap = calls.indexOf(synvedaBootstrap, firstSynvedaBootstrap + 1);
    const secondKeycloakBootstrap = calls.indexOf(keycloakBootstrap, firstKeycloakBootstrap + 1);
    const correctKey = calls.indexOf(
      " <run> <--rm> <--no-deps> <recovery-verify>",
      secondKeycloakBootstrap,
    );
    const wrongKey = calls.indexOf(
      " <run> <--rm> <--no-deps> <recovery-key-refusal>",
      correctKey,
    );
    const graph = calls.indexOf(
      " <up> <--no-build> <--detach> <--wait> <--wait-timeout> <3600> <--no-recreate> <--scale> <browser-acceptance=0>",
      wrongKey,
    );
    const browser = calls.indexOf(
      " <up> <--no-build> <--detach> <--no-deps> <--force-recreate> <browser-acceptance>",
      graph,
    );
    assert.ok(
      firstSynvedaBootstrap >= 0 && firstKeycloakBootstrap > firstSynvedaBootstrap &&
        databaseRestore > firstKeycloakBootstrap &&
        secondSynvedaBootstrap > databaseRestore &&
        secondKeycloakBootstrap > secondSynvedaBootstrap &&
        correctKey > secondKeycloakBootstrap && wrongKey > correctKey &&
        graph > wrongKey && browser > graph,
      calls,
    );
    assert.match(calls, /compose\.restore\.yaml/);
    assert.doesNotMatch(calls, /<up>[^\n]*<--wait>[^\n]*<(?:keycloak-)?database-bootstrap>/);
    const secretSentinels = [
      "synveda_kms_key",
      "keycloak_convergence_admin_password",
    ].map((name) => readFileSync(join(recoveredSecrets, name), "utf8").trim());
    assert.doesNotMatch(
      `${restored.stdout}${restored.stderr}${calls}`,
      new RegExp(secretSentinels.join("|")),
    );
  } finally {
    rmSync(target.scratch, { recursive: true, force: true });
    rmSync(source.scratch, { recursive: true, force: true });
  }
});

test("a failed authority one-shot stops a restore before its next step", () => {
  const source = fixture();
  const roots = recoveryRoots(source);
  const backupId = "lifecycle-one-shot";
  try {
    assert.equal(run(source, "up").status, 0);
    const backedUp = run(source, "backup", { ...roots.environment, SYNVEDA_BACKUP_ID: backupId });
    assert.equal(backedUp.status, 0, backedUp.stderr);
    for (const service of ["database-bootstrap", "keycloak-database-bootstrap"]) {
      const target = fixture();
      try {
        const restored = run(target, "restore-smoke", {
          ...roots.environment,
          SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
          SYNVEDA_RESTORE_SOURCE_PROJECT: source.project,
          SYNVEDA_BACKUP_ID: backupId,
          SYNVEDA_CONFIRM_RESTORE: `${source.project}:${backupId}:${target.project}`,
          SYNVEDA_FAKE_ONE_SHOT_FAIL: service,
        });
        assert.equal(restored.status, 53, `${service}: ${restored.stderr}`);
        const calls = readFileSync(target.log, "utf8");
        assert.match(calls, new RegExp(` <--pull> <never> <${service}>\\n`), service);
        assert.doesNotMatch(calls, /<database-restore>|<recovery-verify>/, service);
      } finally {
        rmSync(target.scratch, { recursive: true, force: true });
      }
    }
  } finally {
    rmSync(source.scratch, { recursive: true, force: true });
  }
});

test("recovery actions never require or remove development host ownership", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const down = run(state, "down", { SYNVEDA_FAKE_HOSTS_STATUS: "absent" });
    assert.equal(down.status, 0, down.stderr);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /manage-hosts-file\.mjs/);
    writeFileSync(state.log, "");
    const reset = run(state, "reset", {
      SYNVEDA_FAKE_HOSTS_STATUS: "absent",
      SYNVEDA_CONFIRM_RESET: state.project,
    });
    assert.equal(reset.status, 0, reset.stderr);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /manage-hosts-file\.mjs/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("an acceptance project can recover by preserving data and dropping only the browser one-shot", () => {
  const state = fixture();
  const browserProfiles = {
    SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
    SYNVEDA_FAKE_VOLUME_MODE: "exact",
  };
  try {
    const started = run(state, "up", browserProfiles, ["--initial-assets", "absent"]);
    assert.equal(started.status, 0, started.stderr);
    writeFileSync(state.log, "");
    const stopped = run(state, "down", browserProfiles);
    assert.equal(stopped.status, 0, stopped.stderr);
    const resumed = run(state, "up", { SYNVEDA_COMPOSE_PROFILES: "demo" });
    assert.equal(resumed.status, 0, resumed.stderr);
    const smoke = run(state, "smoke", { SYNVEDA_COMPOSE_PROFILES: "demo" });
    assert.equal(smoke.status, 0, smoke.stderr);
    const calls = readFileSync(state.log, "utf8");
    const down = calls.indexOf(" <down> <--timeout> <900>");
    const up = calls.indexOf(" <up> <--no-build>", down);
    const runtimeSmoke = calls.lastIndexOf("check-runtime-smoke.mjs");
    assert.ok(down >= 0 && up > down && runtimeSmoke > up, calls);
    assert.match(
      calls,
      new RegExp(`docker <volume> <rm> <${state.project}_browser-acceptance-state>`),
    );
    assert.doesNotMatch(
      calls,
      new RegExp(`docker <volume> <rm> <${state.project}_postgres-data>`),
    );
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("external OIDC owns only the selected development application hostname", () => {
  const state = fixture();
  try {
    const result = run(state, "hosts-status", {
      SYNVEDA_OIDC_MODE: "external",
      SYNVEDA_COMPOSE_PROFILES: "",
      SYNVEDA_APP_HOST: "external-app.synveda.test",
    });
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.match(
      calls,
      /manage-hosts-file\.mjs> <status> <--runtime> <development> <--project> <[^>]+> <--oidc> <external> <--app-host> <external-app\.synveda\.test>/,
    );
    assert.doesNotMatch(calls, /--auth-host/);

    const refused = run(state, "hosts-install", {
      SYNVEDA_OIDC_MODE: "external",
      SYNVEDA_COMPOSE_PROFILES: "",
      SYNVEDA_APP_HOST: "external-app.synveda.test",
      auth_host: "ambient.injected.test",
    });
    assert.equal(refused.status, 64, refused.stderr);
    assert.match(
      refused.stderr,
      new RegExp(`install:127\\.0\\.0\\.1:${state.project}:external-app\\.synveda\\.test:-`),
    );
    assert.doesNotMatch(refused.stderr, /ambient\.injected/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("reference mode never reads or mutates managed hosts-file state", () => {
  const state = fixture("reference");
  try {
    const status = run(state, "hosts-status");
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /operator DNS and has no managed hosts-file state/);
    assert.equal(existsSync(state.log), false);

    const install = run(state, "hosts-install", {
      SYNVEDA_CONFIRM_HOSTS_INSTALL: "irrelevant",
    });
    assert.equal(install.status, 64, install.stderr);
    assert.match(install.stderr, /reference mode never manages \/etc\/hosts/);
    assert.equal(existsSync(state.log), false);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("host mutation actions require exact configuration-bound confirmation before elevation", () => {
  for (const action of ["hosts-install", "hosts-remove"]) {
    const state = fixture();
    try {
      const refused = run(state, action);
      assert.equal(refused.status, 64, refused.stderr);
      assert.match(
        refused.stderr,
        new RegExp(
          `${action === "hosts-install" ? "install" : "remove"}:127\\.0\\.0\\.1:` +
            `${state.project}:app\\.synveda\\.test:auth\\.synveda\\.test`,
        ),
      );
      assert.equal(existsSync(state.log), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("host elevation argv uses only a fixed root-controlled Node candidate and terminal confirmation", () => {
  const source = readFileSync(WRAPPER, "utf8");
  const start = source.indexOf('if [ "$action" = hosts-install ] || [ "$action" = hosts-remove ]; then');
  const end = source.indexOf("run_hosts_ownership_preflight()", start);
  assert.ok(start >= 0 && end > start);
  const elevation = source.slice(start, end);
  const candidateLine = elevation
    .split("\n")
    .find((line) => line.includes("for node_candidate in"));
  assert.equal(candidateLine?.trim(), "for node_candidate in /usr/bin/node /usr/local/bin/node; do");
  assert.match(
    elevation,
    /\/usr\/bin\/node\) node_components='\/ \/usr \/usr\/bin \/usr\/bin\/node'/,
  );
  assert.match(
    elevation,
    /\/usr\/local\/bin\/node\) node_components='\/ \/usr \/usr\/local \/usr\/local\/bin \/usr\/local\/bin\/node'/,
  );
  assert.match(elevation, /\[ ! -L "\$node_candidate" \]/);
  assert.match(elevation, /\/usr\/bin\/find/);
  assert.match(elevation, /\/usr\/bin\/uname/);
  assert.match(elevation, /\/usr\/bin\/awk/);
  assert.match(elevation, /node_component_acl_free\(\)/);
  assert.match(elevation, /\/bin\/ls -lde "\$node_acl_component"/);
  assert.match(elevation, /getfacl/);
  assert.match(elevation, /\/usr\/bin\/env -i LC_ALL=C PATH=\/usr\/bin:\/bin/);
  assert.match(elevation, /!\/\^\(user\|group\|other\)::\[rwx-\]\[rwx-\]\[rwx-\]\$\//);
  assert.match(
    elevation,
    /-type "\$node_component_type" -user root[\s\\]+! -perm -0020 ! -perm -0002 -print/,
  );
  assert.doesNotMatch(elevation, /process\.execPath|\$node_runner/);
  assert.match(
    elevation,
    /set -- \/usr\/bin\/sudo -- \/usr\/bin\/env -i "\$node_executable"[\s\\]+"\$hosts_manager" "\$hosts_mutation"[\s\\]+--runtime development --project "\$project" --oidc "\$oidc_mode"[\s\\]+--app-host "\$app_host"/,
  );
  const authAppend = elevation.indexOf('set -- "$@" --auth-host "$auth_host"');
  const confirmationAppend = elevation.indexOf('set -- "$@" --confirm "$expected_hosts_confirmation"');
  const execution = elevation.indexOf('exec "$@"');
  assert.ok(authAppend >= 0 && confirmationAppend > authAppend && execution > confirmationAppend);
});

test("gateway restart is locked, health-gated, and smoke-checked on both sides", () => {
  const state = fixture();
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");

    const restarted = run(state, "restart-gateway");
    assert.equal(restarted.status, 0, restarted.stderr);
    assert.match(restarted.stdout, /canonical Compose gateway restart passed/);

    const calls = readFileSync(state.log, "utf8");
    const initialAssets = calls.indexOf("<--state> <existing>");
    const preflightAssets = calls.indexOf("<--state> <converged>", initialAssets);
    const preflightResolver = calls.indexOf("check-host-resolution.mjs", preflightAssets + 1);
    const preflightSmoke = calls.indexOf("check-runtime-smoke.mjs");
    const restart = calls.indexOf(" <restart> <--no-deps> <--timeout> <30> <gateway>");
    const healthWait = calls.indexOf(
      " <up> <--no-build> <--detach> <--wait> <--wait-timeout> <120> <--no-deps> <--no-recreate> <gateway>",
    );
    const postflightAssets = calls.indexOf("<--state> <converged>", preflightAssets + 1);
    const postflightResolver = calls.indexOf("check-host-resolution.mjs", postflightAssets + 1);
    const postflightSmoke = calls.indexOf("check-runtime-smoke.mjs", preflightSmoke + 1);
    assert.ok(initialAssets >= 0 && preflightAssets > initialAssets, calls);
    assert.ok(preflightResolver > preflightAssets, calls);
    assert.ok(preflightSmoke > preflightResolver, calls);
    assert.ok(restart > preflightSmoke, calls);
    assert.ok(healthWait > restart, calls);
    assert.ok(postflightAssets > healthWait, calls);
    assert.ok(postflightResolver > postflightAssets, calls);
    assert.ok(postflightSmoke > postflightResolver, calls);
    assert.equal((calls.match(/<ps> <--all> <--quiet> <--no-trunc> <gateway>/g) ?? []).length, 2);
    assert.match(calls, /deadline <45>[\s\S]*<restart>/);
    assert.match(calls, /deadline <125>[\s\S]*<up> <--no-build> <--detach> <--wait>/);
    assert.doesNotMatch(calls, /<restart>[^\n]*<900>/);
    assert.doesNotMatch(calls, /<restart>[^\n]*<(postgres|keycloak|worker|proxy|otel-collector)>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("reference upgrade smoke checks and leaves starting to candidate to starting to candidate", () => {
  const state = fixture("reference");
  prepareReferenceFixture(state);
  const upgrade = upgradeEnvironment();
  try {
    const result = run(state, "upgrade-smoke", upgrade);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /same-schema product upgrade smoke passed/);
    assert.match(result.stdout, /candidate gateway and worker remain running/);

    const calls = readFileSync(state.log, "utf8");
    assert.equal(
      (calls.match(/<image> <pull>/g) ?? []).length,
      1,
      calls,
    );
    assert.match(
      calls,
      new RegExp(`compatibility-image <${upgrade.SYNVEDA_PRODUCT_IMAGE}>`),
    );
    assert.equal((calls.match(/<migration-check>/g) ?? []).length, 1, calls);
    const transitions = [...calls.matchAll(/^product-image <([^>]+)>$/gm)].map(
      (match) => match[1],
    );
    assert.deepEqual(transitions, [
      upgrade.SYNVEDA_PRODUCT_IMAGE,
      upgrade.SYNVEDA_PRODUCT_STARTING_IMAGE,
      upgrade.SYNVEDA_PRODUCT_IMAGE,
    ]);
    assert.equal((calls.match(/<product-demo\.mjs> <verify>/g) ?? []).length, 4, calls);
    assert.equal(
      (calls.match(/<--force-recreate> <browser-acceptance>/g) ?? []).length,
      4,
      calls,
    );
    assert.equal(
      (calls.match(
        /<up> <--no-build> <--pull> <never> <--detach> <--wait> <--wait-timeout> <3600> <--no-deps> <--force-recreate> <gateway> <worker>/g,
      ) ?? []).length,
      3,
      calls,
    );
    assert.doesNotMatch(calls, / <restart>| <down>|<volume> <rm>/);
    assert.doesNotMatch(
      calls,
      /<--force-recreate> <(?:postgres|keycloak|otel-collector|proxy|migrate|tenant-convergence)>/,
    );
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("upgrade compatibility refusal leaves the starting product and releases the lock", () => {
  const state = fixture("reference");
  prepareReferenceFixture(state);
  const upgrade = upgradeEnvironment();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const refused = run(state, "upgrade-smoke", {
      ...upgrade,
      SYNVEDA_FAKE_UPGRADE_COMPATIBILITY_FAIL: "1",
    });
    assert.equal(refused.status, 50, refused.stderr);
    assert.equal(existsSync(lockFile), false);
    const calls = readFileSync(state.log, "utf8");
    assert.equal((calls.match(/compatibility-image/g) ?? []).length, 1, calls);
    assert.doesNotMatch(calls, /^product-image/m);
    assert.doesNotMatch(calls, /<force-recreate> <gateway> <worker>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("upgrade smoke refuses two digest references resolving to one image before transition", () => {
  const state = fixture("reference");
  prepareReferenceFixture(state);
  const upgrade = upgradeEnvironment();
  try {
    const refused = run(state, "upgrade-smoke", {
      ...upgrade,
      SYNVEDA_FAKE_SAME_PRODUCT_IMAGE_ID: "1",
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /resolve to one image/);
    const calls = readFileSync(state.log, "utf8");
    assert.doesNotMatch(calls, /<migration-check>|^product-image/m);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a failed rollback transition restores the last verified candidate", () => {
  const state = fixture("reference");
  prepareReferenceFixture(state);
  const upgrade = upgradeEnvironment();
  try {
    const failed = run(state, "upgrade-smoke", {
      ...upgrade,
      SYNVEDA_FAKE_UPGRADE_UP_FAIL_AT: "2",
    });
    assert.equal(failed.status, 51, failed.stderr);
    assert.match(failed.stderr, /restored the last verified product image/);
    const transitions = [
      ...readFileSync(state.log, "utf8").matchAll(/^product-image <([^>]+)>$/gm),
    ].map((match) => match[1]);
    assert.deepEqual(transitions, [
      upgrade.SYNVEDA_PRODUCT_IMAGE,
      upgrade.SYNVEDA_PRODUCT_STARTING_IMAGE,
      upgrade.SYNVEDA_PRODUCT_IMAGE,
    ]);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("failed upgrade recovery retains the exact project lock", () => {
  const state = fixture("reference");
  prepareReferenceFixture(state);
  const upgrade = upgradeEnvironment();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const failed = run(state, "upgrade-smoke", {
      ...upgrade,
      SYNVEDA_FAKE_UPGRADE_UP_FAIL_FROM: "1",
    });
    assert.equal(failed.status, 51, failed.stderr);
    assert.match(failed.stderr, /recovery to the last verified product image failed/);
    assert.match(failed.stderr, /Docker mutation state is uncertain/);
    marker = readFileSync(lockFile, "utf8");
    assert.match(
      marker,
      new RegExp(
        `^${state.project}:${failed.pid}\\nretained-after-definite-docker-failure compose-upgrade-[a-z0-9-]+-recovery unix:///var/run/docker\\.sock\\n$`,
      ),
    );
  } finally {
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("gateway restart refuses an exhausted postflight budget before mutation", () => {
  const state = fixture();
  const clock = join(state.scratch, "clock");
  writeFileSync(clock, "1000\n", { mode: 0o600 });
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");
    const refused = run(state, "restart-gateway", {
      SYNVEDA_COMPOSE_LIFECYCLE_TIMEOUT_SECONDS: "240",
      SYNVEDA_FAKE_CLOCK_FILE: clock,
      SYNVEDA_FAKE_CLOCK_STEP: "10",
    });
    assert.equal(refused.status, 124, refused.stderr);
    assert.match(refused.stderr, /insufficient lifecycle budget remains/);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), / <restart>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("gateway restart refuses a missing or replaced exact container identity", () => {
  for (const mode of ["missing", "post-missing", "replaced"]) {
    const state = fixture();
    const lockFile = join(
      "/tmp",
      `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
      `${state.project}.lock`,
    );
    let marker;
    try {
      assert.equal(run(state, "up").status, 0);
      writeFileSync(state.log, "");
      const refused = run(state, "restart-gateway", {
        SYNVEDA_FAKE_GATEWAY_ID_MODE: mode,
      });
      assert.equal(refused.status, 78, `${mode}: ${refused.stderr}`);
      assert.match(refused.stderr, /gateway container identity/);
      const calls = readFileSync(state.log, "utf8");
      if (mode === "missing") {
        assert.doesNotMatch(calls, / <restart>/);
        assert.equal(existsSync(lockFile), false);
      } else {
        assert.match(calls, / <restart>/);
        marker = readFileSync(lockFile, "utf8");
        assert.equal(marker, `${state.project}:${refused.pid}\n`);
      }
    } finally {
      if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
        rmSync(lockFile);
      }
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("an uncertain gateway restart retains the exact project lock", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    assert.equal(run(state, "up").status, 0);
    writeFileSync(state.log, "");

    const failed = run(state, "restart-gateway", { SYNVEDA_FAKE_RESTART_FAIL: "1" });
    assert.equal(failed.status, 42, failed.stderr);
    assert.match(failed.stderr, /Docker mutation state is uncertain \(compose-restart-gateway\)/);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(
      marker,
      `${state.project}:${failed.pid}\nretained-after-definite-docker-failure compose-restart-gateway unix:///var/run/docker.sock\n`,
    );
    assert.match(readFileSync(state.log, "utf8"), / <restart> <--no-deps>/);

    const blocked = run(state, "restart-gateway");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.doesNotMatch(readFileSync(state.log, "utf8"), /--no-recreate/);
  } finally {
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("Compose acceptance holds one project lock across the fixed restart matrix", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const accepted = run(state, "acceptance", {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
    });
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /canonical Compose acceptance passed/);
    assert.match(accepted.stdout, /services remain running/);
    assert.equal(existsSync(lockFile), false);

    const calls = readFileSync(state.log, "utf8");
    const restarts = [
      " <restart> <--no-deps> <--timeout> <60> <postgres>",
      " <restart> <--no-deps> <--timeout> <45> <keycloak>",
      " <restart> <--no-deps> <--timeout> <15> <otel-collector>",
      " <restart> <--no-deps> <--timeout> <85> <worker>",
      " <restart> <--no-deps> <--timeout> <30> <gateway>",
      " <restart> <--no-deps> <--timeout> <15> <proxy>",
    ];
    let previous = -1;
    for (const restart of restarts) {
      const position = calls.indexOf(restart);
      assert.ok(position > previous, calls);
      previous = position;
    }
    const productSeed =
      "<run> <--rm> <--no-deps> <--no-TTY> <--entrypoint> <node> " +
      "<browser-acceptance> <product-demo.mjs> <seed>";
    const productVerify =
      "<run> <--rm> <--no-deps> <--no-TTY> <--entrypoint> <node> " +
      "<browser-acceptance> <product-demo.mjs> <verify>";
    assert.equal((calls.match(/<product-demo\.mjs>/g) ?? []).length, 2, calls);
    assert.ok(calls.indexOf(productSeed) >= 0, calls);
    assert.ok(calls.indexOf(productSeed) < calls.indexOf(restarts[0]), calls);
    assert.ok(calls.indexOf(productVerify) > previous, calls);
    assert.doesNotMatch(
      calls,
      / <restart>[^\n]*<(?:database-bootstrap|database-preflight|keycloak-database-bootstrap|keycloak-realm-convergence|migrate|tenant-convergence|issuer-diagnostic|browser-acceptance)>/,
    );
    assert.match(
      calls,
      /<--no-recreate> <postgres> <keycloak> <keycloak-realm-convergence> <otel-collector> <worker> <gateway> <proxy>/,
    );
    assert.match(
      calls,
      /<--no-recreate> <keycloak> <keycloak-realm-convergence> <otel-collector> <worker> <gateway> <proxy>/,
    );
    assert.equal((calls.match(/check-runtime-smoke\.mjs/g) ?? []).length, 8);
    assert.equal(
      (calls.match(/<--readiness-wait-ms> <180000>/g) ?? []).length,
      6,
      calls,
    );
    assert.equal(
      (calls.match(/<up> <--no-build> <--detach> <--no-deps> <--force-recreate> <browser-acceptance>/g) ?? []).length,
      2,
    );
    assert.equal((calls.match(/docker <container> <wait>/g) ?? []).length, 2);
    for (const service of ["postgres", "keycloak", "otel-collector", "worker", "gateway", "proxy"]) {
      const identity = new RegExp(
        `<ps> <--all> <--quiet> <--no-trunc> <${service}>`,
        "g",
      );
      assert.equal((calls.match(identity) ?? []).length, 2, service);
    }
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("Compose acceptance executes the Apalis canary and restarts its worker", () => {
  const state = fixture();
  try {
    const accepted = run(state, "acceptance", {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance,apalis",
    });
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /canonical Compose acceptance passed/);

    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /compose\.apalis\.yaml>/);
    assert.match(calls, /compose\.apalis\.dev\.yaml>/);
    const productSeed =
      "<run> <--rm> <--no-deps> <--no-TTY> <--entrypoint> <node> " +
      "<browser-acceptance> <product-demo.mjs> <seed>";
    const apalisRestart =
      " <restart> <--no-deps> <--timeout> <35> <apalis-worker>";
    const productVerify =
      "<run> <--rm> <--no-deps> <--no-TTY> <--entrypoint> <node> " +
      "<browser-acceptance> <product-demo.mjs> <verify>";
    const seedPosition = calls.indexOf(productSeed);
    const restartPosition = calls.indexOf(apalisRestart);
    const verifyPosition = calls.indexOf(productVerify);
    assert.ok(
      seedPosition >= 0 && restartPosition > seedPosition && verifyPosition > restartPosition,
      calls,
    );
    assert.equal((calls.match(/<product-demo\.mjs>/g) ?? []).length, 2, calls);
    assert.equal((calls.match(/<--apalis> <true>/g) ?? []).length, 9, calls);
    assert.equal((calls.match(/ <restart>[^\n]*<apalis-worker>/g) ?? []).length, 1, calls);
    assert.match(
      calls,
      /<--no-recreate> <postgres> <keycloak> <keycloak-realm-convergence> <otel-collector> <worker> <gateway> <proxy> <apalis-worker>/,
    );
    assert.equal(
      (calls.match(/<ps> <--all> <--quiet> <--no-trunc> <apalis-worker>/g) ?? []).length,
      2,
      calls,
    );
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a known product seed refusal stops before the fixed restart checks", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  try {
    const refused = run(state, "acceptance", {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_FAKE_PRODUCT_SEED_FAIL: "1",
    });
    assert.equal(refused.status, 48, refused.stderr);
    assert.equal(existsSync(lockFile), false);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, /<product-demo\.mjs>/);
    assert.equal((calls.match(/ <restart>/g) ?? []).length, 0, calls);
    assert.doesNotMatch(calls, /product-demo\.mjs> <(?:start|status)>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a post-restart product verification refusal is propagated", () => {
  const state = fixture();
  try {
    const refused = run(state, "acceptance", {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_FAKE_PRODUCT_VERIFY_FAIL: "1",
    });
    assert.equal(refused.status, 49, refused.stderr);
    const calls = readFileSync(state.log, "utf8");
    assert.equal((calls.match(/ <restart>/g) ?? []).length, 6, calls);
    assert.match(calls, /<product-demo\.mjs> <seed>/);
    assert.match(calls, /<product-demo\.mjs> <verify>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("Compose acceptance refuses a non-browser or non-fresh invocation before Docker", () => {
  for (const extra of [
    { SYNVEDA_COMPOSE_PROFILES: "demo" },
    {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_COMPOSE_PROJECT_SUFFIX: "",
    },
  ]) {
    const state = fixture();
    try {
      const refused = run(state, "acceptance", extra);
      assert.equal(refused.status, 64, refused.stderr);
      assert.equal(existsSync(state.log), false);
    } finally {
      rmSync(state.scratch, { recursive: true, force: true });
    }
  }
});

test("Compose acceptance stops on replaced restart identity and retains the lock", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const refused = run(state, "acceptance", {
      SYNVEDA_COMPOSE_PROFILES: "demo,browser-acceptance",
      SYNVEDA_FAKE_RESTART_ID_SERVICE: "worker",
      SYNVEDA_FAKE_RESTART_ID_MODE: "replaced",
    });
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /worker container identity changed during restart/);
    const calls = readFileSync(state.log, "utf8");
    assert.match(calls, / <restart>[^\n]*<worker>/);
    assert.doesNotMatch(calls, / <restart>[^\n]*<(?:gateway|proxy)>/);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${refused.pid}\n`);
  } finally {
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("an interrupted Docker mutation retains its exact lock through signal-reentrant cleanup", async () => {
  const state = fixture();
  const entered = join(state.scratch, "up-entered");
  const release = join(state.scratch, "up-release");
  const cleanupEntered = join(state.scratch, "cleanup-entered");
  const cleanupRelease = join(state.scratch, "cleanup-release");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let expectedOwnerMarker;
  const blockingEnvironment = environment(state, {
    SYNVEDA_FAKE_BLOCK_UP: "1",
    SYNVEDA_FAKE_UP_ENTERED: entered,
    SYNVEDA_FAKE_UP_RELEASE: release,
    SYNVEDA_FAKE_BLOCK_ASSET_CLEANUP: "1",
    SYNVEDA_FAKE_CLEANUP_ENTERED: cleanupEntered,
    SYNVEDA_FAKE_CLEANUP_RELEASE: cleanupRelease,
  });
  async function waitFor(path) {
    const deadline = Date.now() + 8_000;
    while (!existsSync(path)) {
      assert.ok(Date.now() < deadline, `timed out waiting for ${path}`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    }
  }
  try {
    const first = spawn(WRAPPER, ["up"], {
      cwd: ROOT,
      env: blockingEnvironment,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    expectedOwnerMarker = `${state.project}:${first.pid}\n`;
    let firstError = "";
    first.stderr.setEncoding("utf8");
    first.stderr.on("data", (chunk) => { firstError += chunk; });
    await waitFor(entered);
    const concurrent = run(state, "up");
    assert.equal(concurrent.status, 75, concurrent.stderr);
    assert.match(concurrent.stderr, /another lifecycle or authority action owns/);

    process.kill(first.pid, "SIGTERM");
    await waitFor(cleanupEntered);
    // Cleanup ignores re-entrant lifecycle signals while removing only its
    // private staging file. Mutation uncertainty deliberately retains the lock.
    process.kill(first.pid, "SIGHUP");
    writeFileSync(cleanupRelease, "");
    const [signalCode, signal] = await once(first, "close");
    assert.equal(signal, null);
    assert.equal(signalCode, 143, firstError);
    assert.equal(existsSync(release), false);
    assert.match(firstError, /retained exact-project lock because Docker mutation state is uncertain/);
    assert.equal(existsSync(lockFile), true);
    assert.equal(readFileSync(lockFile, "utf8"), expectedOwnerMarker);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);

    // This unique fixture owns the exact marker, and the spawning process has
    // closed, so the test may perform the documented operator recovery step.
    rmSync(lockFile);
    expectedOwnerMarker = undefined;
    const resumed = run(state, "up");
    assert.equal(resumed.status, 0, resumed.stderr);
  } finally {
    if (
      expectedOwnerMarker !== undefined && existsSync(lockFile) &&
      readFileSync(lockFile, "utf8") === expectedOwnerMarker
    ) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("one elapsed lifecycle budget bounds all sequential preparation phases", () => {
  const state = fixture();
  const clock = join(state.scratch, "clock");
  writeFileSync(clock, "1000\n", { mode: 0o600 });
  try {
    const result = run(state, "up", {
      SYNVEDA_COMPOSE_LIFECYCLE_TIMEOUT_SECONDS: "240",
      SYNVEDA_FAKE_CLOCK_FILE: clock,
      SYNVEDA_FAKE_CLOCK_STEP: "40",
    });
    assert.equal(result.status, 124, result.stderr);
    assert.match(result.stderr, /whole-operation lifecycle deadline expired/);
    const calls = readFileSync(state.log, "utf8");
    const budgets = [...calls.matchAll(/deadline <([0-9]+)>/g)].map((match) =>
      Number(match[1]),
    );
    assert.deepEqual(budgets, [200, 160, 120, 80, 40]);
    assert.match(calls, /check-host-resolution\.mjs/);
    assert.match(calls, /check-network-preflight\.mjs/);
    assert.doesNotMatch(calls, / <up>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("bounded-child uncertainty before Docker mutation retains the exact project lock", () => {
  const state = fixture();
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const uncertain = run(state, "up", { SYNVEDA_FAKE_RUNNER_125: "1" });
    assert.equal(uncertain.status, 125, uncertain.stderr);
    assert.match(uncertain.stderr, /bounded child process group was not cleanly reaped/);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${uncertain.pid}\n`);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);
  } finally {
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("an uncatchably killed deadline runner cannot orphan an authority writer past lock release", async () => {
  const state = fixture();
  const runnerPidFile = join(state.scratch, "runner.pid");
  const childPidFile = join(state.scratch, "authority-child.pid");
  const entered = join(state.scratch, "openssl-entered");
  const release = join(state.scratch, "openssl-release");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let childPid;
  let marker;
  async function waitForFile(path) {
    const deadline = Date.now() + 8_000;
    while (!existsSync(path)) {
      assert.ok(Date.now() < deadline, `timed out waiting for ${path}`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    }
  }
  async function waitForExit(pid) {
    const deadline = Date.now() + 8_000;
    while (true) {
      try {
        process.kill(pid, 0);
      } catch (error) {
        if (error.code === "ESRCH") return;
        throw error;
      }
      assert.ok(Date.now() < deadline, `timed out waiting for process ${pid}`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    }
  }
  try {
    const wrapper = spawn(WRAPPER, ["up"], {
      cwd: ROOT,
      env: environment(state, {
        SYNVEDA_FAKE_RUNNER_PID_FILE: runnerPidFile,
        SYNVEDA_FAKE_AUTHORITY_CHILD_PID_FILE: childPidFile,
        SYNVEDA_FAKE_BLOCK_OPENSSL: "1",
        SYNVEDA_FAKE_OPENSSL_ENTERED: entered,
        SYNVEDA_FAKE_OPENSSL_RELEASE: release,
      }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let errorOutput = "";
    wrapper.stderr.setEncoding("utf8");
    wrapper.stderr.on("data", (chunk) => { errorOutput += chunk; });
    wrapper.stdout.resume();
    await waitForFile(entered);
    const runnerPid = Number(readFileSync(runnerPidFile, "utf8").trim());
    childPid = Number(readFileSync(childPidFile, "utf8").trim());
    assert.ok(Number.isSafeInteger(runnerPid) && runnerPid > 1);
    assert.ok(Number.isSafeInteger(childPid) && childPid > 1);
    process.kill(runnerPid, "SIGKILL");
    const [wrapperStatus, wrapperSignal] = await once(wrapper, "exit");
    assert.equal(wrapperSignal, null);
    assert.equal(wrapperStatus, 137, errorOutput);
    assert.match(errorOutput, /bounded child process group was not cleanly reaped/);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${wrapper.pid}\n`);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    writeFileSync(release, "continue\n", { mode: 0o600 });
    await waitForExit(childPid);
    childPid = undefined;

    assert.equal(readFileSync(lockFile, "utf8"), marker);
    rmSync(lockFile);
    marker = undefined;
    const resumed = run(state, "up");
    assert.equal(resumed.status, 0, resumed.stderr);
  } finally {
    writeFileSync(release, "continue\n", { mode: 0o600 });
    if (Number.isSafeInteger(childPid) && childPid > 1) {
      try {
        process.kill(-childPid, "SIGKILL");
      } catch {
        // The unique authority process group normally exits after release.
      }
    }
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("an uncatchably killed authority writer retains its exact project lock", async () => {
  const state = fixture();
  const childPidFile = join(state.scratch, "authority-child.pid");
  const entered = join(state.scratch, "authority-entered");
  const release = join(state.scratch, "authority-release");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const wrapper = spawn(WRAPPER, ["up"], {
      cwd: ROOT,
      env: environment(state, {
        SYNVEDA_FAKE_AUTHORITY_CHILD_PID_FILE: childPidFile,
        SYNVEDA_FAKE_BLOCK_AUTHORITY_ENV: "1",
        SYNVEDA_FAKE_AUTHORITY_ENV_ENTERED: entered,
        SYNVEDA_FAKE_AUTHORITY_ENV_RELEASE: release,
      }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let errorOutput = "";
    wrapper.stderr.setEncoding("utf8");
    wrapper.stderr.on("data", (chunk) => { errorOutput += chunk; });
    wrapper.stdout.resume();
    const deadline = Date.now() + 8_000;
    while (!existsSync(entered)) {
      assert.ok(Date.now() < deadline, `timed out waiting for ${entered}`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    }
    const childPid = Number(readFileSync(childPidFile, "utf8").trim());
    assert.ok(Number.isSafeInteger(childPid) && childPid > 1);
    process.kill(childPid, "SIGKILL");
    const [wrapperStatus, wrapperSignal] = await once(wrapper, "exit");
    assert.equal(wrapperSignal, null);
    assert.equal(wrapperStatus, 137, errorOutput);
    assert.match(errorOutput, /bounded child process group was not cleanly reaped/);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${wrapper.pid}\n`);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);
  } finally {
    writeFileSync(release, "continue\n", { mode: 0o600 });
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("a catchable parent signal retains the lock when authority cleanup needs SIGKILL", async () => {
  const state = fixture();
  const childPidFile = join(state.scratch, "authority-child.pid");
  const entered = join(state.scratch, "authority-entered");
  const release = join(state.scratch, "authority-release");
  const lockFile = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
    `${state.project}.lock`,
  );
  let marker;
  try {
    const wrapper = spawn(WRAPPER, ["up"], {
      cwd: ROOT,
      env: environment(state, {
        SYNVEDA_FAKE_AUTHORITY_CHILD_PID_FILE: childPidFile,
        SYNVEDA_FAKE_BLOCK_AUTHORITY_ENV: "1",
        SYNVEDA_FAKE_AUTHORITY_IGNORE_SIGNALS: "1",
        SYNVEDA_FAKE_AUTHORITY_ENV_ENTERED: entered,
        SYNVEDA_FAKE_AUTHORITY_ENV_RELEASE: release,
      }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let errorOutput = "";
    wrapper.stderr.setEncoding("utf8");
    wrapper.stderr.on("data", (chunk) => { errorOutput += chunk; });
    wrapper.stdout.resume();
    const deadline = Date.now() + 8_000;
    while (!existsSync(entered)) {
      assert.ok(Date.now() < deadline, `timed out waiting for ${entered}`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    }
    process.kill(wrapper.pid, "SIGTERM");
    const [wrapperStatus, wrapperSignal] = await once(wrapper, "exit");
    assert.equal(wrapperSignal, null);
    assert.equal(wrapperStatus, 143, errorOutput);
    assert.match(errorOutput, /forced stop bypassed command cleanup/);
    assert.match(errorOutput, /bounded child process group was not cleanly reaped/);
    marker = readFileSync(lockFile, "utf8");
    assert.equal(marker, `${state.project}:${wrapper.pid}\n`);

    const blocked = run(state, "up");
    assert.equal(blocked.status, 75, blocked.stderr);
    assert.match(blocked.stderr, /another lifecycle or authority action owns/);
  } finally {
    writeFileSync(release, "continue\n", { mode: 0o600 });
    if (marker !== undefined && existsSync(lockFile) && readFileSync(lockFile, "utf8") === marker) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("runner launch publishes pending uncertainty before its PID", () => {
  const source = readFileSync(WRAPPER, "utf8");
  const pending = source.indexOf("bounded_runner_pending=true");
  const launch = source.indexOf(
    '"$node_runner" "$script_dir/run-with-deadline.mjs"',
    pending,
  );
  const pid = source.indexOf("bounded_runner_pid=$!", launch);
  const clear = source.indexOf("bounded_runner_pending=false", pid);
  const handler = source.indexOf('elif [ "$bounded_runner_pending" = true ]');
  const retain = source.indexOf("lifecycle_child_uncertain=true", handler);
  assert.ok(pending >= 0 && launch > pending && pid > launch && clear > pid);
  assert.ok(handler >= 0 && retain > handler);
});

test("a lock takeover is pending from before its swap until teardown records it", () => {
  const lock = readFileSync(PROJECT_LOCK, "utf8");
  const pending = lock.indexOf("project_lock_takeover_pending=true");
  const swap = lock.indexOf('mv -f -- "$project_lock_claim_file" "$project_lock_file"', pending);
  assert.ok(pending >= 0 && swap > pending);
  const source = readFileSync(WRAPPER, "utf8");
  assert.match(
    source,
    /hold_taken_over_lock\(\) \{\n\s+docker_mutation_uncertain=true\n\s+docker_mutation_phase=kept-\$project_lock_taken_over_phase\n\s+project_lock_takeover_pending=false\n\}/,
  );
  const held = '[ "$project_lock_takeover_pending" != true ] || hold_taken_over_lock';
  const cleanup = source.indexOf("compose_cleanup() {");
  const kept = source.indexOf(held, cleanup);
  const retained = source.indexOf('if [ "$docker_mutation_uncertain" = true ]; then', kept);
  assert.ok(cleanup >= 0 && kept > cleanup && retained > kept);
  const acquired = source.indexOf("acquire_project_lock teardown");
  assert.ok(acquired >= 0 && source.indexOf(held, acquired) > acquired);
});

test("runner completion witness is settled before PID state is cleared", () => {
  const source = readFileSync(WRAPPER, "utf8");
  const staged = source.indexOf("bounded_status_file=$(mktemp");
  const launch = source.indexOf("--status-file \"$bounded_status_file\"", staged);
  const waiting = source.indexOf("bounded_runner_waiting=true", launch);
  const wait = source.indexOf('wait "$bounded_runner_pid" || bounded_status=$?', waiting);
  const settlement = source.indexOf('settle_bounded_runner "$bounded_status"', wait);
  const killed = source.indexOf('if [ "$bounded_status" -ge 128 ]', settlement);
  const settled = source.indexOf("bounded_runner_waiting=false", killed);
  const cleared = source.indexOf("bounded_runner_pid=", settled);
  assert.ok(staged >= 0 && launch > staged && waiting > launch && wait > waiting);
  assert.ok(settlement > wait && killed > settlement && settled > killed);
  assert.ok(cleared > settled);
  assert.match(source, /recorded_bounded_status" = "clean:\$settled_status"/);
  assert.match(
    source,
    /if \[ "\$settled_status" -eq 125 \] \|\| \[ "\$bounded_group_clean" != true \]; then\n\s+lifecycle_child_uncertain=true/,
  );
  assert.match(
    source,
    /wait "\$bounded_runner_pid" 2>\/dev\/null \|\| signal_wait_status=\$\?[\s\S]*settle_bounded_runner "\$signal_wait_status"/,
  );
});

test("the project lock publishes and owns one verified hard-link inode", () => {
  const source = readFileSync(PROJECT_LOCK, "utf8");
  const link = source.indexOf('ln "$project_lock_claim_file" "$project_lock_file"');
  const verify = source.indexOf(
    '"$project_lock_claim_identity" ]; then',
    link,
  );
  const identity = source.indexOf("project_lock_identity=$project_lock_claim_identity", verify);
  const owned = source.indexOf("project_lock_owned=true", identity);
  assert.ok(link >= 0 && verify > link && identity > verify && owned > identity);
  assert.doesNotMatch(source, /mkdir[^\n]*\$project_lock_file/);
});

test("down refuses a remote Docker endpoint before mutation", () => {
  const state = fixture();
  try {
    const prepared = run(state, "up");
    assert.equal(prepared.status, 0, prepared.stderr);
    writeFileSync(state.log, "");
    const refused = run(state, "down", {
      DOCKER_HOST: "tcp://remote.example:2376",
      SYNVEDA_FAKE_REAL_HOST_CHECK: "1",
    });
    assert.equal(refused.status, 69, refused.stderr);
    assert.match(refused.stderr, /local Docker endpoint is required/);
    const calls = readFileSync(state.log, "utf8");
    assert.doesNotMatch(calls, / <down>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("the validated local Docker socket is pinned across later lifecycle calls", () => {
  const state = fixture();
  try {
    const endpoint = `unix://${join(state.scratch, "docker.sock")}`;
    const result = run(state, "up", {
      DOCKER_CONTEXT: "context-that-may-change",
      SYNVEDA_FAKE_LOCAL_DOCKER_ENDPOINT: endpoint,
      SYNVEDA_FAKE_REQUIRE_PINNED_DOCKER: "1",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(state.log, "utf8"), / <up>/);
  } finally {
    rmSync(state.scratch, { recursive: true, force: true });
  }
});

test("an abandoned exact-project lock fails closed", () => {
  const state = fixture();
  const lockRoot = join(
    "/tmp",
    `.synveda-compose-locks-${process.getuid?.() ?? 0}`,
  );
  const lockFile = join(lockRoot, `${state.project}.lock`);
  const ownerMarker = `${state.project}:999999\n`;
  let fixtureLockCreated = false;
  try {
    mkdirSync(lockRoot, { recursive: true, mode: 0o700 });
    writeFileSync(lockFile, ownerMarker, { mode: 0o600 });
    fixtureLockCreated = true;
    const refused = run(state, "up");
    assert.equal(refused.status, 75, refused.stderr);
    assert.match(refused.stderr, /another lifecycle or authority action owns/);
    assert.equal(existsSync(lockFile), true);
  } finally {
    if (
      fixtureLockCreated && existsSync(lockFile) &&
      readFileSync(lockFile, "utf8") === ownerMarker
    ) {
      rmSync(lockFile);
    }
    rmSync(state.scratch, { recursive: true, force: true });
  }
});
