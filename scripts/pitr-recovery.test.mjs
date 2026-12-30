import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { parsePgbackrestConfig } from "../deploy/compose/scripts/check-pgbackrest-config.mjs";
import {
  CEREMONY_FORMAT,
  ceremonyInputs,
  CUSTODY_ENTRIES,
  DRILL_FORMAT,
  SUPERSEDED_FORMAT,
  MARK_FORMAT,
  RESTORED_FORMAT,
  Refused,
  RETENTION_OPTIONS,
  authorisingDrill,
  bindingAnnotations,
  bindingFacts,
  bindingMac,
  buildGenerationHeader,
  ceremonyBackupTaken,
  entryDigest,
  generationName,
  overlappingStorage,
  listedSegments,
  newBackup,
  parseInfo,
  parseMetadata,
  plan,
  readSupersededPaths,
  requireBinding,
  requireCeremonyResume,
  requireContiguous,
  requireCurrentGeneration,
  requireEmptyReplacement,
  requireKekReplacement,
  requireMarkable,
  requireNewGeneration,
  requireStagedConfig,
  requireOwnRepository,
  requireReplayReached,
  requireRepositoryAvailable,
  requireRepositoryVerified,
  requireRetainedWindow,
  requireSameRepository,
  requireSealable,
  requireVerified,
  segment,
  selectBackup,
  serialize,
  successorMarker,
  supersededActions,
  supersededState,
  validateCeremonyRecord,
  validateDrillRecord,
  validateExpiryClaim,
  validateGenerationHeader,
  validateOpenedEntries,
  validateSupersededPath,
  walForLsn,
} from "../deploy/compose/scripts/pitr-recovery.mjs";

const TOOL = resolve("deploy/compose/scripts/pitr-recovery.mjs");
const tool = (...args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8" });
const CIPHER = "c".repeat(48);
const CONFIG = `[global]
repo1-type=s3
repo1-path=/synveda/source
repo1-s3-bucket=recovery-bucket
repo1-s3-endpoint=s3.example.test
repo1-s3-region=eu-west-2
repo1-s3-key=access-id
repo1-s3-key-secret=private-key-sentinel
repo1-s3-uri-style=path
repo1-storage-port=8334
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=${CIPHER}
repo1-storage-verify-tls=y
[synveda]
pg1-path=/var/lib/postgresql/data
`;
const SYSTEM_ID = "7699557602753359914";
// Captured from pgBackRest 2.59.1 against PostgreSQL 17.11 (local drill).
const INFO = `[{"archive":[{"database":{"id":1,"repo-key":1},"id":"17-1","max":"000000010000000000000007","min":"000000010000000000000001"}],"backup":[{"archive":{"start":"000000010000000000000004","stop":"000000010000000000000004"},"backrest":{"format":5,"version":"2.59.1"},"database":{"id":1,"repo-key":1},"error":false,"info":{"delta":23126966,"repository":{"delta":3009344,"size":3009344},"size":23126966},"label":"20261022-181600F","lsn":{"start":"0/4000028","stop":"0/4000120"},"prior":null,"reference":null,"timestamp":{"start":1792692960,"stop":1792692965},"type":"full"}],"cipher":"aes-256-cbc","db":[{"id":1,"repo-key":1,"system-id":${SYSTEM_ID},"version":"17"}],"name":"synveda","repo":[{"cipher":"aes-256-cbc","key":1,"status":{"code":0,"message":"ok"}}],"status":{"code":0,"lock":{"backup":{"held":false},"restore":{"held":false}},"message":"ok"}}]`;
const VERIFIED = `stanza: synveda
status: ok
  archiveId: 17-1, total WAL checked: 7, total valid WAL: 7
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
  backup: 20261022-181600F, status: valid, total files checked: 968, total valid files: 968
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
`;
const METADATA = [
  `system_identifier=${SYSTEM_ID}`, "server_version_num=170011", "wal_segment_size=16MB",
  "pgvector=0.8.7", "schema_head=12", `migration_ledger_sha256=${"d".repeat(64)}`,
  "databases=keycloak,synveda", "kek_refs=local:ops5", "deployment_key_generations=1",
  "tenant_key_generations=2", "",
].join("\n");
const PROJECT = "synveda-development-acceptance-source";
const TENANT = "019b53c0-7c00-7000-8000-000000000045";
const IMAGES = { postgres: "synveda/postgres:17.11-pitr-dev", product: "synveda/product:dev" };
const OPTIONS = parsePgbackrestConfig(CONFIG, false);

function listing(numbers, timeline = "00000001") {
  return JSON.stringify(Object.fromEntries([
    [".", { type: "path" }],
    ...numbers.map((number) => {
      const name = `${timeline}${Math.floor(number / 256).toString(16).toUpperCase().padStart(8, "0")}${(number % 256).toString(16).toUpperCase().padStart(8, "0")}`;
      return [`${name.slice(0, 16)}/${name}-${"a".repeat(40)}.gz`, { type: "file", size: 16512, time: 1 }];
    }),
  ]));
}

function entries(overrides = {}) {
  const hex = (character) => `${character.repeat(64)}\n`;
  const values = {
    keycloak_convergence_admin_password: hex("1"), keycloak_database_password: hex("2"),
    pgbackrest_cipher_pass: `${CIPHER}\n`, postgres_owner_password: hex("3"),
    synveda_gateway_password: hex("4"), synveda_kms_key: hex("5"), synveda_kms_key_ref: "local:ops5\n",
    synveda_migrator_password: hex("6"), synveda_worker_password: hex("7"),
  };
  for (const [url, role, password] of [
    ["synveda_migrator_database_url", "synveda_migrator", "6"],
    ["synveda_gateway_database_url", "synveda_gateway", "4"],
    ["synveda_worker_database_url", "synveda_worker", "7"],
  ]) values[url] = `postgres://${role}:${password.repeat(64)}@postgres:5432/synveda\n`;
  const merged = { ...values, ...overrides };
  return Object.fromEntries(CUSTODY_ENTRIES.map((name) => [name, merged[name]]));
}

function generation({ name = "gen-1", ceremonyLsn = "0/3000100", values = entries(), info = INFO } = {}) {
  const header = buildGenerationHeader({
    info: parseInfo(info),
    metadata: parseMetadata(METADATA),
    options: OPTIONS,
    caPresent: false,
    createdAt: "2026-10-22T18:15:00Z",
    ceremonyLsn,
    entries: values,
    values: { project: PROJECT, generation: name, tenantId: TENANT, custodian: "ops-escrow-1" },
  });
  return { header, name: generationName(header) };
}

const GEN_2_ENTRIES = entries({ keycloak_database_password: `${"8".repeat(64)}\n` });
const GEN_1 = generation();
const GEN_2 = generation({ name: "gen-2", ceremonyLsn: "0/9000050", values: GEN_2_ENTRIES });
const REPOSITORY = GEN_2.header.repository;
const SOURCE_STORAGE = { endpoint: REPOSITORY.endpoint, bucket: REPOSITORY.bucket, path: REPOSITORY.path };
const EARLIER_STORAGE = { ...SOURCE_STORAGE, path: "/synveda/source-earlier" };
/** A generation sealed on repository path `path`. */
function generationOnPath(options, path) {
  const { header } = generation(options);
  const moved = { ...header, repository: { ...header.repository, path } };
  return { header: moved, name: generationName(moved) };
}
/** A generation sealed on an earlier repository path, before gen-1. */
const EARLIER_GEN = generationOnPath({ name: "gen-0", ceremonyLsn: "0/1000100" }, EARLIER_STORAGE.path);

function backup({ label, segmentNumber, annotation }) {
  const wal = `0000000100000000000000${segmentNumber.toString(16).toUpperCase().padStart(2, "0")}`;
  const high = segmentNumber.toString(16).toUpperCase();
  return {
    archive: { start: wal, stop: wal },
    backrest: { format: 5, version: "2.60.2" },
    database: { id: 1, "repo-key": 1 },
    error: false,
    info: { delta: 1, repository: { delta: 1, size: 1 }, size: 1 },
    label,
    lsn: { start: `0/${high}000028`, stop: `0/${high}000120` },
    prior: null,
    reference: null,
    timestamp: { start: 1792692960 + segmentNumber, stop: 1792692965 + segmentNumber },
    type: "full",
    ...(annotation ? { annotation } : {}),
  };
}

const summary = (entry) => ({
  label: entry.label, start_wal: entry.archive.start, stop_wal: entry.archive.stop,
  start_lsn: entry.lsn.start, stop_lsn: entry.lsn.stop,
});

/** The annotations the scheduled backup writes, as `info` returns them. */
function bound(entry, owner, { kek = entries().synveda_kms_key, images = IMAGES } = {}) {
  const facts = bindingFacts({
    generation: owner.name, metadata: parseMetadata(METADATA),
    productImage: images.product, postgresImage: images.postgres,
  });
  const annotation = Object.fromEntries(bindingAnnotations(facts, summary(entry), kek)
    .map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)]));
  return { ...entry, annotation };
}

function infoText(backups, max = "00000001000000000000000B") {
  const stanza = JSON.parse(INFO)[0];
  stanza.backup = backups;
  stanza.archive[0].max = max;
  return JSON.stringify([stanza]).replace(/"system-id":\d+/, `"system-id":${SYSTEM_ID}`);
}

// B1 and B3 belong to gen-1, B2 never got its binding, and B4 belongs to
// gen-2, whose ceremony began at 0/9000050.
const B1 = bound(backup({ label: "20261022-181600F", segmentNumber: 4 }), GEN_1);
const B2 = backup({ label: "20261022-181700F", segmentNumber: 6 });
const B3 = bound(backup({ label: "20261022-181800F", segmentNumber: 8 }), GEN_1);
const B4 = bound(backup({ label: "20261022-181900F", segmentNumber: 10 }), GEN_2);
const HISTORY = parseInfo(infoText([B1, B2, B3, B4]));

function mark(name, lsn) {
  return {
    format: MARK_FORMAT, source_project: PROJECT, name, lsn,
    wal: walForLsn("00000001", lsn), created_at: "2026-10-22T18:20:00Z",
  };
}

function verified(label) {
  return VERIFIED.replace("20261022-181600F", label);
}

function refusal(fn, pattern, status, label) {
  assert.throws(fn, (error) => error instanceof Refused && pattern.test(error.message) &&
    (status === undefined || error.status === status), label);
}

test("repository information keeps a 64-bit system identifier exact", () => {
  assert.equal(parseInfo(INFO).db[0]["system-id"], SYSTEM_ID);
  assert.notEqual(String(JSON.parse(INFO)[0].db[0]["system-id"]), SYSTEM_ID);
});

// A stanza as pgBackRest 2.60.2 prints it, reduced to its status.
const statusStanza = (code, message, stanzaCode = code === 0 ? 0 : code) => ({
  archive: [], backup: [], cipher: "aes-256-cbc", db: [], name: "synveda",
  repo: [{ cipher: "aes-256-cbc", key: 1, status: { code, message } }],
  status: { code: stanzaCode, lock: { backup: { held: false }, restore: { held: false } }, message },
});

test("repository failures map to content-free operator diagnostics", () => {
  const stanza = (code, message, stanzaCode = 99) => statusStanza(code, message, stanzaCode);
  const garbage = `unable to load info file 'backup.info': FormatError: ${String.fromCharCode(1, 255)}SENTINEL-BYTES`;
  for (const [input, pattern] of [
    [stanza(99, "[ProtocolError] HTTP request failed with 403 (Forbidden)"), /credentials were refused/],
    [stanza(99, "[CryptoError] unable to verify certificate presented by 's3'"), /TLS certificate was not trusted/],
    [stanza(99, garbage), /cipher passphrase is wrong/],
    [stanza(0, "ok", 2), /no valid backup/],
    [stanza(0, "ok", 1), /no synveda stanza/],
    [stanza(99, "[HostConnectError] timeout"), /unavailable/],
  ]) {
    assert.throws(() => requireRepositoryAvailable(input), (error) =>
      error instanceof Refused && pattern.test(error.message) && !error.message.includes("SENTINEL"));
  }
  assert.doesNotThrow(() => requireRepositoryAvailable(parseInfo(INFO)));
  const raw = `[{"archive":[],"backup":[],"cipher":"aes-256-cbc","db":[],"name":"synveda","repo":[{"cipher":"aes-256-cbc","key":1,"status":{"code":99,"message":"[FormatError] unable to load info file 'backup.info': ${String.fromCharCode(1, 10, 31)}SENTINEL"}}],"status":{"code":99,"message":"other"}}]`;
  assert.throws(() => requireRepositoryAvailable(parseInfo(raw)), (error) =>
    error instanceof Refused && /cipher passphrase is wrong/.test(error.message) && !error.message.includes("SENTINEL"));
});

test("a verify report is clean only when every counter is zero, whatever its exit status", () => {
  assert.doesNotThrow(() => requireVerified(VERIFIED, ["20261022-181600F"]));
  refusal(() => requireVerified(VERIFIED, ["20261023-020000F"]), /did not validate the backup set/);
  const corrupt = VERIFIED.replace("status: ok", "status: error")
    .replace("total valid WAL: 7\n    missing: 0, checksum invalid: 0, size invalid: 0, other: 0", "total valid WAL: 6\n    missing: 0, checksum invalid: 0, size invalid: 0, other: 1");
  refusal(() => requireVerified(corrupt, ["20261022-181600F"]), /corrupt or unreadable/);
  refusal(() => requireVerified(VERIFIED.replace("other: 0\n  backup", "other: 1\n  backup"), ["20261022-181600F"]), /corrupt/);
  refusal(() => requireVerified("", ["20261022-181600F"]), /corrupt/);
});

test("WAL arithmetic matches PostgreSQL file naming across a high-word boundary", () => {
  assert.equal(walForLsn("00000001", "0/5000090"), "000000010000000000000005");
  assert.equal(walForLsn("00000001", "1/FF000028"), "0000000100000001000000FF");
  assert.equal(segment("0000000100000001000000FF").number + 1, segment("000000010000000200000000").number);
  assert.doesNotThrow(() => requireContiguous(listedSegments(listing([510, 511, 512])), "0000000100000001000000FE", "000000010000000200000000"));
});

test("a missing archived segment is refused by name before restore", () => {
  const names = listedSegments(listing([1, 2, 3, 4, 5, 7]));
  refusal(() => requireContiguous(names, "000000010000000000000004", "000000010000000000000007"), /segment 000000010000000000000006 is missing/);
  assert.doesNotThrow(() => requireContiguous(names, "000000010000000000000004", "000000010000000000000005"));
  refusal(() => requireContiguous(names, "000000010000000000000004", "000000020000000000000005"), /another WAL timeline/);
  refusal(() => listedSegments(JSON.stringify({ [`0000000100000000/000000010000000000000001-${"a".repeat(40)}.gz`]: { type: "file", size: 0 } })), /empty/);
});

test("known-answer vectors pin the keyed digest and binding MAC construction", () => {
  const kek = `${"0123456789abcdef".repeat(4)}\n`;
  const values = Object.fromEntries(CUSTODY_ENTRIES.map((name, index) =>
    [name, name === "synveda_kms_key" ? kek : `value-${index}\n`]));
  assert.equal(entryDigest(values), "69371aba3da171df8a5acac8d27e075f9155454ae8090d56179daa3206b7a21b");
  const facts = {
    generation: "a".repeat(64), product_image: "synveda/product:0.4.13",
    postgres_image: "synveda/postgres-pitr:17.11", server_version_num: "170011", pgvector: "0.8.7",
    schema_head: "12", migration_ledger_sha256: "d".repeat(64), deployment_key_generations: "1",
    tenant_key_generations: "2",
  };
  const summary = {
    label: "20261022-181600F", start_lsn: "0/4000028", stop_lsn: "0/4000120",
    start_wal: "000000010000000000000004", stop_wal: "000000010000000000000004",
  };
  assert.equal(bindingMac(facts, summary, kek), "0acd67a4a907c94f17c1ef681b9d63d68ad2cf99bebc7a9acee0dcd971e03a97");
  refusal(() => bindingMac({ ...facts, pgvector: "" }, summary, kek), /binding fact was refused/);
  refusal(() => bindingMac({ ...facts, pgvector: "0.8 7" }, summary, kek), /binding fact was refused/);
});

test("a generation header binds repository, cluster identity and a keyed entry digest", () => {
  const { header } = GEN_1;
  assert.equal(header.generation, "gen-1");
  assert.equal(header.ceremony_lsn, "0/3000100");
  assert.equal(header.database.system_identifier, SYSTEM_ID);
  assert.deepEqual(header.entries, CUSTODY_ENTRIES);
  assert.equal(header.repository.bucket, "recovery-bucket");
  assert.doesNotMatch(serialize(header), /private-key-sentinel|c{48}|access-id|5{64}/);
  assert.match(GEN_1.name, /^[0-9a-f]{64}$/);
  assert.doesNotThrow(() => validateGenerationHeader(JSON.parse(serialize(header)), { project: PROJECT, tenantId: TENANT }));
  refusal(() => validateGenerationHeader(header, { tenantId: "019b53c0-7c00-7000-8000-000000000046" }), /another bootstrap tenant/);
  refusal(() => validateGenerationHeader(header, { generation: "gen-2" }), /names another generation/);
  refusal(() => validateGenerationHeader({ ...header, extra: 1 }), /shape was refused/);
  refusal(() => validateGenerationHeader({ ...header, format: "synveda-pitr-custody-v1" }), /format was refused/);
  for (const name of CUSTODY_ENTRIES) {
    const changed = entries({ [name]: name === "synveda_kms_key" ? `${"9".repeat(64)}\n` : "changed\n" });
    assert.notEqual(entryDigest(changed), header.entry_digest, `${name} must change the digest`);
  }
  refusal(() => generation({ values: entries({ synveda_kms_key_ref: "local:other\n" }) }), /exactly the escrowed KEK reference/);
  const otherCluster = INFO.replace(`"system-id":${SYSTEM_ID}`, '"system-id":7699557602753359915');
  refusal(() => generation({ info: otherCluster }), /another PostgreSQL cluster/);
  refusal(() => parseMetadata(METADATA.replace("16MB", "64MB")), /16 MiB/);
});

test("scheduled backups and new seals follow the newest generation and its entries", () => {
  const moved = { ...REPOSITORY, path: "/synveda-moved" };
  assert.equal(requireCurrentGeneration([GEN_2, GEN_1], GEN_2_ENTRIES, REPOSITORY), GEN_2);
  assert.equal(requireCurrentGeneration([GEN_2, GEN_1], GEN_2_ENTRIES, { ...REPOSITORY, private_ca: true }), GEN_2);
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2], entries(), REPOSITORY), /changed after custody generation gen-2 was sealed; seal a new generation/);
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2], GEN_2_ENTRIES, moved), /path changed after custody generation gen-2; restore that configuration and move the repository/);
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2], GEN_2_ENTRIES, { ...REPOSITORY, port: 9000 }), /port, bucket or path changed after custody generation gen-2/);
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2], GEN_2_ENTRIES, { ...REPOSITORY, region: "eu-west-1" }), /repository changed after custody generation gen-2 was sealed; seal a new generation/);
  refusal(() => requireCurrentGeneration([], entries(), REPOSITORY), /run pitr-seal first/);
  const twin = generation({ name: "gen-3", ceremonyLsn: "0/9000050" });
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2, twin], entries(), REPOSITORY), /share one ceremony position/);
  assert.doesNotThrow(() => requireNewGeneration([], GEN_1.header));
  assert.doesNotThrow(() => requireNewGeneration([GEN_1], GEN_2.header));
  const unchanged = generation({ name: "gen-2", ceremonyLsn: "0/9000050" }).header;
  refusal(() => requireNewGeneration([GEN_1], unchanged), /entries and repository are unchanged since custody generation gen-1/);
  assert.doesNotThrow(() => requireNewGeneration([GEN_1], { ...unchanged, repository: moved }));
  for (const path of ["/synveda/source/next", "/synveda"]) {
    refusal(() => requireNewGeneration([GEN_1], { ...unchanged, repository: { ...REPOSITORY, path } }), /overlaps \/synveda\/source of custody generation gen-1; give each repository its own path/);
  }
  // pgBackRest drops a trailing slash, so a generation sealed with one is the
  // canonical spelling's repository.
  const legacySpelling = { ...GEN_1, header: { ...GEN_1.header, repository: { ...REPOSITORY, path: "/synveda/source/" } } };
  assert.doesNotThrow(() => requireCurrentGeneration([legacySpelling], entries(), REPOSITORY));
  refusal(() => requireNewGeneration([legacySpelling], { ...unchanged, repository: REPOSITORY }), /entries and repository are unchanged/);
  refusal(() => requireNewGeneration([GEN_1, GEN_2], generation({ name: "gen-2" }).header), /never overwritten/);
  refusal(() => requireNewGeneration([GEN_2], generation({ name: "gen-3", ceremonyLsn: "0/8000000" }).header), /precedes the newest/);
});

test("a binding verifies only with its own facts, backup and KEK", () => {
  const kek = entries().synveda_kms_key;
  assert.equal(requireBinding(B1, summary(B1), kek).generation, GEN_1.name);
  assert.equal(requireBinding(B1, summary(B1), kek).postgres_image, IMAGES.postgres);
  refusal(() => requireBinding(B1, summary(B3), kek), /backup binding failed its check/);
  refusal(() => requireBinding(B1, summary(B1), `${"9".repeat(64)}\n`), /backup binding failed its check/);
  refusal(() => requireBinding(B2, summary(B2), kek), /backup binding failed its check/);
  for (const key of Object.keys(B1.annotation)) {
    const value = B1.annotation[key];
    const tampered = { ...B1, annotation: { ...B1.annotation, [key]: `${value.slice(0, -1)}${value.endsWith("0") ? "1" : "0"}` } };
    refusal(() => requireBinding(tampered, summary(B1), kek), /backup binding failed its check/);
    const { [key]: _removed, ...rest } = B1.annotation;
    refusal(() => requireBinding({ ...B1, annotation: rest }, summary(B1), kek), /backup binding failed its check/);
  }
});

test("the new backup is the single unbound full backup since the recorded position", () => {
  assert.equal(newBackup(parseInfo(infoText([B1, B2])), "0/5000000", GEN_1.name).label, B2.label);
  refusal(() => newBackup(parseInfo(infoText([B1])), "0/5000000", GEN_1.name), /could not be identified/);
  refusal(() => newBackup(parseInfo(infoText([B1, B2, B3])), "0/5000000", GEN_1.name), /could not be identified/);
  refusal(() => newBackup(parseInfo(infoText([B1, B3])), "0/7000000", GEN_2.name), /could not be identified/);
  // A rerun ceremony binds again the backup its generation already holds.
  assert.equal(newBackup(parseInfo(infoText([B1, B3])), "0/7000000", GEN_1.name).label, B3.label);
});

test("a ceremony keeps the backup it took after its position, and only one", () => {
  assert.equal(ceremonyBackupTaken(parseInfo(infoText([B1, B2])), "0/7000000"), false);
  assert.equal(ceremonyBackupTaken(parseInfo(infoText([B1, B2, B3])), "0/7000000"), true);
  assert.equal(ceremonyBackupTaken(parseInfo(infoText([B1, B2])), "0/6000028"), true);
  refusal(() => ceremonyBackupTaken(parseInfo(infoText([B1, B2, B3])), "0/5000000"), /more than one backup started after the ceremony position/);
});

const REPLACEMENT = { synveda_kms_key: `${"a".repeat(64)}\n`, synveda_kms_key_ref: "local:ops6\n" };

test("a KEK ceremony retires only the KEK the newest generation escrowed", () => {
  const replacing = { generations: [GEN_1, GEN_2], entries: GEN_2_ENTRIES, repository: REPOSITORY, replacement: REPLACEMENT };
  const sealed = requireKekReplacement(replacing);
  assert.deepEqual(sealed, { ...GEN_2_ENTRIES, ...REPLACEMENT });
  assert.deepEqual(Object.keys(sealed), CUSTODY_ENTRIES);
  assert.doesNotThrow(() => requireNewGeneration([GEN_1, GEN_2], { generation: "gen-3", entry_digest: entryDigest(sealed), repository: REPOSITORY }));
  refusal(() => requireKekReplacement({ ...replacing, generations: [] }), /seal a generation for the installed KEK before a ceremony replaces it/);
  refusal(() => requireKekReplacement({ ...replacing, entries: entries() }), /changed after custody generation gen-2 was sealed/);
  refusal(() => requireKekReplacement({ ...replacing, repository: { ...REPOSITORY, path: "/elsewhere" } }), /path changed after custody generation gen-2/);
  for (const name of Object.keys(REPLACEMENT)) {
    refusal(
      () => requireKekReplacement({ ...replacing, replacement: { ...REPLACEMENT, [name]: GEN_2_ENTRIES[name] } }),
      /must both differ from the installed ones/, undefined, name,
    );
  }
});

const OPENED_WITH = {
  "postgres-image": IMAGES.postgres, "product-image": IMAGES.product, custodian: "ops-escrow-1",
  "custody-root": "/srv/synveda/custody",
};

function ceremony(overrides = {}, replacement = REPLACEMENT) {
  return {
    format: CEREMONY_FORMAT, source_project: PROJECT, generation: "gen-3", ceremony_lsn: "0/A000090",
    ...ceremonyInputs(OPENED_WITH, replacement), superseded_config_sha256: null, opened_at: "2026-12-26T10:00:00Z",
    ...overrides,
  };
}

test("a ceremony record names one project, generation, position and the inputs it opened with", () => {
  assert.deepEqual(validateCeremonyRecord(ceremony()), ceremony());
  assert.deepEqual(validateCeremonyRecord(ceremony({}, null)), ceremony({}, null));
  for (const [label, record] of [
    ["format", ceremony({ format: "synveda-pitr-ceremony-v0" })],
    ["project", ceremony({ source_project: "elsewhere" })],
    ["generation", ceremony({ generation: "Gen 3" })],
    ["position", ceremony({ ceremony_lsn: "0/XYZ" })],
    ["reference", ceremony({ replacement_kek_ref: "ops6" })],
    ["digest without a reference", ceremony({ replacement_kek_ref: null })],
    ["reference without a digest", ceremony({ replacement_kek_sha256: null })],
    ["image", ceremony({ postgres_image: "synveda/postgres 17" })],
    ["custodian", ceremony({ custodian: "-ops" })],
    ["custody root", ceremony({ custody_root: "custody" })],
    ["time", ceremony({ opened_at: "2026-12-26 10:00:00" })],
    ["extra key", { ...ceremony(), backup_label: "20261226-100000F" }],
  ]) {
    assert.throws(() => validateCeremonyRecord(record), Refused, label);
  }
});

const UNMOVED_RESUME = { ceremonyLsn: "0/A000090", phase: "none" };
const resume = (overrides = {}) => ({
  project: PROJECT, generation: "gen-3", generations: [GEN_1, GEN_2], entries: GEN_2_ENTRIES,
  replacement: REPLACEMENT, opened: OPENED_WITH, ...overrides,
});

test("a rerun finishes the open ceremony only with its generation and the inputs it opened with", () => {
  assert.deepEqual(requireCeremonyResume(ceremony(), resume()), UNMOVED_RESUME);
  // Installed before the failure: the key and reference are the replacement.
  assert.deepEqual(requireCeremonyResume(ceremony(), resume({ entries: { ...GEN_2_ENTRIES, ...REPLACEMENT } })), UNMOVED_RESUME);
  assert.deepEqual(requireCeremonyResume(ceremony({}, null), resume({ replacement: undefined })), UNMOVED_RESUME);
  refusal(() => requireCeremonyResume(ceremony(), resume({ project: "synveda-development-acceptance-other" })), /belongs to another source project/);
  refusal(() => requireCeremonyResume(ceremony(), resume({ generation: "gen-4" })), /seals custody generation gen-3; rerun pitr-seal with that generation/, 64);
  refusal(() => requireCeremonyResume(ceremony(), resume({ replacement: undefined })), /replaces the KEK; rerun it with the same replacement/, 64);
  refusal(
    () => requireCeremonyResume(ceremony(), resume({ replacement: { ...REPLACEMENT, synveda_kms_key_ref: "local:ops7\n" } })),
    /replaces the KEK; rerun it with the same replacement/, 64,
  );
  refusal(
    () => requireCeremonyResume(ceremony(), resume({ replacement: { ...REPLACEMENT, synveda_kms_key: `${"b".repeat(64)}\n` } })),
    /replaces the KEK; rerun it with the same replacement/, 64,
  );
  refusal(() => requireCeremonyResume(ceremony({}, null), resume()), /replaces no KEK/, 64);
  refusal(
    () => requireCeremonyResume(ceremony(), resume({ opened: { ...OPENED_WITH, "postgres-image": "synveda/postgres:17.12-dev" } })),
    /opened with another SYNVEDA_POSTGRES_IMAGE; rerun it with SYNVEDA_POSTGRES_IMAGE=synveda\/postgres:17.11-pitr-dev/, 64,
  );
  refusal(
    () => requireCeremonyResume(ceremony(), resume({ opened: { ...OPENED_WITH, custodian: "ops-escrow-2" } })),
    /opened with another SYNVEDA_RECOVERY_CUSTODIAN; rerun it with SYNVEDA_RECOVERY_CUSTODIAN=ops-escrow-1/, 64,
  );
  refusal(
    () => requireCeremonyResume(ceremony(), resume({ opened: { ...OPENED_WITH, "custody-root": "/srv/elsewhere" } })),
    /opened with another SYNVEDA_RECOVERY_SECRETS_ROOT; rerun it with SYNVEDA_RECOVERY_SECRETS_ROOT=\/srv\/synveda\/custody/, 64,
  );
  refusal(
    () => requireCeremonyResume(ceremony(), resume({ entries: { ...GEN_2_ENTRIES, synveda_kms_key_ref: REPLACEMENT.synveda_kms_key_ref } })),
    /installed KEK reference names the replacement but the installed KEK differs/,
  );
  const sealed = generation({ name: "gen-3", ceremonyLsn: "0/A000090", values: GEN_2_ENTRIES });
  assert.deepEqual(requireCeremonyResume(ceremony(), resume({ generations: [GEN_1, GEN_2, sealed] })), UNMOVED_RESUME);
  const other = generation({ name: "gen-3", ceremonyLsn: "0/B000090", values: GEN_2_ENTRIES });
  refusal(() => requireCeremonyResume(ceremony(), resume({ generations: [GEN_1, GEN_2, other] })), /gen-3 was sealed by another ceremony/);
});

const MOVED_CIPHER = "d".repeat(48);
const MOVED_OPTIONS = parsePgbackrestConfig(CONFIG.replace("/synveda/source", "/synveda/next").replace(CIPHER, MOVED_CIPHER), false);
const MOVED = { options: MOVED_OPTIONS, repository: { ...REPOSITORY, path: "/synveda/next" }, sha256: "e".repeat(64) };
const moving = (overrides = {}) => ceremony({ replacement_config_sha256: MOVED.sha256, superseded_config_sha256: "f".repeat(64), ...overrides });

test("a ceremony record opened before repositories moved reads as moving none", () => {
  const { replacement_config_sha256: _moved, superseded_config_sha256: _superseded, ...v1 } = ceremony();
  assert.deepEqual(validateCeremonyRecord({ ...v1, format: "synveda-pitr-ceremony-v1" }), ceremony());
  assert.deepEqual(validateCeremonyRecord(moving()), moving());
  for (const [label, record] of [
    ["v1 with a v2 key", { ...ceremony(), format: "synveda-pitr-ceremony-v1" }],
    ["replacement without the superseded digest", moving({ superseded_config_sha256: null })],
    ["superseded digest without a replacement", ceremony({ superseded_config_sha256: "f".repeat(64) })],
    ["replacement digest", moving({ replacement_config_sha256: "E".repeat(64) })],
  ]) {
    assert.throws(() => validateCeremonyRecord(record), Refused, label);
  }
});

test("a rerun of a ceremony that moves the repository resumes before or after the switch", () => {
  const resumeMove = (overrides = {}) => resume({ replacementConfig: MOVED, installedConfigSha256: "f".repeat(64), ...overrides });
  assert.deepEqual(requireCeremonyResume(moving(), resumeMove()), { ...UNMOVED_RESUME, phase: "switch" });
  assert.deepEqual(requireCeremonyResume(moving(), resumeMove({ installedConfigSha256: MOVED.sha256 })), { ...UNMOVED_RESUME, phase: "switched" });
  refusal(() => requireCeremonyResume(moving(), resumeMove({ installedConfigSha256: "0".repeat(64) })), /neither the one the open ceremony replaces nor its replacement/, 78);
  refusal(() => requireCeremonyResume(moving(), resumeMove({ replacementConfig: undefined })), /moves the repository; rerun it with the same replacement repository configuration/, 64);
  refusal(() => requireCeremonyResume(moving(), resumeMove({ replacementConfig: { ...MOVED, sha256: "1".repeat(64) } })), /same replacement repository configuration/, 64);
  refusal(() => requireCeremonyResume(ceremony(), resumeMove()), /moves no repository; rerun it without a replacement repository configuration/, 64);
});

test("a seal keeps the repository it was sealed on unless the ceremony moves it to new storage", () => {
  const sealable = (overrides = {}) => ({
    generations: [GEN_1, GEN_2], entries: GEN_2_ENTRIES, repository: REPOSITORY, systemIdentifier: SYSTEM_ID, ...overrides,
  });
  assert.deepEqual(requireSealable(sealable()), { entries: GEN_2_ENTRIES, repository: REPOSITORY });
  assert.deepEqual(requireSealable(sealable({ generations: [], systemIdentifier: "1234567890" })).repository, REPOSITORY);
  refusal(() => requireSealable(sealable({ systemIdentifier: "7699557602753359915" })), /not the one custody generation gen-2 sealed; after a reset, seal into a new custody root and repository path/, 78);
  // Region, URI style and credentials reach the same objects; the rest names others.
  for (const change of [{ region: "eu-west-1" }, { uri_style: "host" }]) {
    assert.doesNotThrow(() => requireSealable(sealable({ repository: { ...REPOSITORY, ...change } })), JSON.stringify(change));
  }
  for (const change of [{ path: "/synveda/next" }, { port: 8335 }, { bucket: "other" }, { endpoint: "s3.other.test" }]) {
    refusal(
      () => requireSealable(sealable({ repository: { ...REPOSITORY, ...change } })),
      /endpoint, port, bucket or path changed after custody generation gen-2; restore that configuration and move the repository with SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE/,
      78, JSON.stringify(change),
    );
  }
  const moved = requireSealable(sealable({ replacementConfig: MOVED }));
  assert.equal(moved.repository, MOVED.repository);
  assert.deepEqual(moved.entries, { ...GEN_2_ENTRIES, pgbackrest_cipher_pass: `${MOVED_CIPHER}\n` });
  const both = requireSealable(sealable({ replacementConfig: MOVED, replacement: REPLACEMENT }));
  assert.deepEqual(both.entries, { ...GEN_2_ENTRIES, ...REPLACEMENT, pgbackrest_cipher_pass: `${MOVED_CIPHER}\n` });
  // A passphrase change on the same path, or a path inside another generation's, is refused.
  for (const path of ["/synveda/source", "/synveda/source/next", "/synveda"]) {
    refusal(
      () => requireSealable(sealable({ replacementConfig: { ...MOVED, repository: { ...REPOSITORY, path } } })),
      /replacement repository path .* overlaps \/synveda\/source of custody generation gen-1; give the replacement a new path/, 78, path,
    );
  }
  refusal(() => requireSealable(sealable({ generations: [], replacementConfig: MOVED })), /seal a generation for the installed repository before a ceremony moves it/);
  refusal(() => requireSealable(sealable({ entries: entries(), replacementConfig: MOVED })), /changed after custody generation gen-2 was sealed/);
});

test("a replacement repository must open and hold no stanza before any writer stops", () => {
  const stanza = (code, message) => statusStanza(code, message, code);
  assert.doesNotThrow(() => requireEmptyReplacement(stanza(1, "missing stanza path")));
  const held = [
    [0, "ok"],
    [2, "no valid backups"],
    [3, "missing stanza data"],
    [99, "[FormatError] unable to load info file '/synveda/other/backup/synveda/backup.info' or '/synveda/other/backup/synveda/backup.info.copy':\nFormatError: key/value found outside of section at line 1"],
  ];
  for (const [code, message] of held) {
    refusal(() => requireEmptyReplacement(stanza(code, message)), /already holds pgBackRest files; give the replacement a new path/, 73, String(code));
  }
  refusal(() => requireEmptyReplacement(stanza(99, "[ProtocolError] HTTP request failed with 403 (Forbidden)")), /credentials were refused/, 77);
  refusal(() => requireEmptyReplacement(stanza(1, "other")), /unavailable or reported an error/, 69);
});

test("the superseded path's newest backup names its successor, and restore treats it as a boundary", () => {
  const moved = moving({ ceremony_lsn: "0/C000090" });
  const marker = successorMarker(HISTORY, moved);
  assert.deepEqual(marker, {
    label: B4.label,
    annotations: ["synveda-successor-lsn=0/C000090", "synveda-successor-generation=gen-3"],
  });
  refusal(() => successorMarker(parseInfo(infoText([])), moved), /holds no full backup to mark/);
  const annotate = (entry) => ({ ...entry, annotation: { ...entry.annotation, "synveda-successor-lsn": "0/C000090", "synveda-successor-generation": "gen-3" } });
  const superseded = parseInfo(infoText([B1, B2, B3, B4].map((entry, index) => (index === 3 ? annotate(entry) : entry))));
  const select = (target, recorded) =>
    selectBackup({ header: GEN_2.header, name: GEN_2.name, info: superseded, target, mark: recorded, generations: [GEN_1, GEN_2] });
  refusal(() => select("latest"), /later custody generation exists/);
  refusal(() => select("name:after-move", mark("after-move", "0/C800000")), /at or past a later generation's ceremony/);
  assert.equal(select("name:before-move", mark("before-move", "0/B000000")).summary.label, B4.label);
  // The binding still verifies with the marker beside it.
  assert.equal(requireBinding(annotate(B4), summary(B4), GEN_2_ENTRIES.synveda_kms_key).generation, GEN_2.name);
  const malformed = parseInfo(infoText([B1, { ...B4, annotation: { ...B4.annotation, "synveda-successor-lsn": "later" } }]));
  assert.throws(() => selectBackup({ header: GEN_2.header, name: GEN_2.name, info: malformed, target: "latest", generations: [GEN_1, GEN_2] }), Refused);
});

test("a superseded path record names its generation, successor and marked backup", () => {
  const path = {
    format: SUPERSEDED_FORMAT, source_project: PROJECT, generation: "gen-2", successor_generation: "gen-3",
    successor_ceremony_lsn: "0/A000090", marker_backup_label: B4.label, superseded_at: "2026-12-28T10:00:00Z",
    successor_backup_label: null, successor_backup_stopped_at: null, removal_started_at: null, removed_at: null,
  };
  assert.deepEqual(validateSupersededPath(path), path);
  const closed = { ...path, successor_backup_label: "20261228-100500F", successor_backup_stopped_at: "2026-12-28T10:05:09Z" };
  assert.deepEqual(validateSupersededPath(closed), closed);
  for (const [label, record] of [
    ["format", { ...path, format: "synveda-pitr-superseded-v0" }],
    ["own successor", { ...path, successor_generation: "gen-2" }],
    ["label", { ...path, marker_backup_label: "latest" }],
    ["stop time without a label", { ...path, successor_backup_stopped_at: "2026-12-28T10:05:09Z" }],
    ["label without a stop time", { ...path, successor_backup_label: "20261228-100500F" }],
    ["removal", { ...path, removed_at: "2026-12-28T10:05:09Z" }],
    ["extra key", { ...path, repository: REPOSITORY }],
  ]) {
    assert.throws(() => validateSupersededPath(record), Refused, label);
  }
});

test("a mark needs the newest generation's entries and a backup bound to it", () => {
  const markable = { generations: [GEN_1, GEN_2], entries: GEN_2_ENTRIES, repository: REPOSITORY, info: HISTORY };
  assert.equal(requireMarkable(markable), GEN_2);
  refusal(() => requireMarkable({ ...markable, entries: entries() }), /seal a new generation/);
  refusal(
    () => requireMarkable({ ...markable, info: parseInfo(infoText([B1, B2, B3])) }),
    /no backup is bound to custody generation gen-2 yet/,
  );
});

test("restore selects the newest bound backup before the target and respects later generations", () => {
  const select = (owner, target, recorded, generations = [GEN_1, GEN_2], info = HISTORY) =>
    selectBackup({ header: owner.header, name: owner.name, info, target, mark: recorded, generations });
  assert.equal(select(GEN_2, "latest").summary.label, B4.label);
  refusal(() => select(GEN_1, "latest"), /later custody generation exists/);
  refusal(() => select(GEN_1, "latest", undefined, [GEN_1]), /later custody generation exists/);
  assert.equal(select(GEN_1, "latest", undefined, [GEN_1], parseInfo(infoText([B1, B2, B3]))).summary.label, B3.label);
  assert.equal(select(GEN_1, "name:skip-unbound", mark("skip-unbound", "0/7000090")).summary.label, B1.label);
  assert.equal(select(GEN_1, "name:before-gen-2", mark("before-gen-2", "0/8800000")).summary.label, B3.label);
  refusal(() => select(GEN_1, "name:after-gen-2", mark("after-gen-2", "0/9500000")), /at or past a later generation's ceremony/);
  refusal(() => select(GEN_1, "name:after-b4", mark("after-b4", "0/B000090"), [GEN_1]), /at or past a later generation's ceremony/);
  refusal(() => select(GEN_2, "name:after-gen-2", mark("after-gen-2", "0/9500000")), /no backup bound to this custody generation ends before/);
  assert.equal(select(GEN_2, "name:late", mark("late", "0/B000090")).summary.label, B4.label);
  refusal(() => select(GEN_1, "name:early", mark("early", "0/3800000")), /ends before the restore mark/);
  refusal(() => select(GEN_1, "name:other", mark("early", "0/3800000")), /recorded mark/);
  refusal(() => select(GEN_1, "time:2026-10-22"), /latest or name/);
  refusal(() => select(GEN_1, "name:foreign", { ...mark("foreign", "0/7000090"), source_project: "synveda-reference" }), /another source/);
  const otherCluster = parseInfo(infoText([B1]).replace(`"system-id":${SYSTEM_ID}`, '"system-id":7699557602753359915'));
  refusal(() => select(GEN_1, "latest", undefined, [GEN_1], otherCluster), /another PostgreSQL cluster/);
  // Only a generation annotation marks a boundary, not an operator's own note.
  const noted = backup({ label: "20261022-182000F", segmentNumber: 12, annotation: { "operator-note": "pre-upgrade" } });
  const notedInfo = parseInfo(infoText([B1, B2, B3, noted], "00000001000000000000000C"));
  assert.equal(select(GEN_1, "latest", undefined, [GEN_1], notedInfo).summary.label, B3.label);
});

test("seals, backups and marks need PostgreSQL to run with the project's pgBackRest files", () => {
  const config = "a".repeat(64);
  const ca = "b".repeat(64);
  const report = (configDigest, caDigest) =>
    `${configDigest}  /var/run/postgresql/pgbackrest.conf\n${caDigest}  /var/run/postgresql/pgbackrest-ca.pem\n`;
  assert.doesNotThrow(() => requireStagedConfig({ config }, report(config, "absent")));
  assert.doesNotThrow(() => requireStagedConfig({ config, ca }, report(config, ca)));
  for (const [expected, staged] of [
    [{ config }, report("c".repeat(64), "absent")],
    [{ config, ca }, report(config, "c".repeat(64))],
    [{ config, ca }, report(config, "absent")],
    [{ config }, report(config, ca)],
    [{ config }, `${config}  /var/run/postgresql/pgbackrest.conf`],
  ]) {
    refusal(() => requireStagedConfig(expected, staged), /run make compose-up first/);
  }
});

test("restore planning checks the binding, images, verified set and WAL coverage", () => {
  const kek = entries().synveda_kms_key;
  const info = parseInfo(infoText([B1, B2, B3]));
  const input = {
    header: GEN_1.header, name: GEN_1.name, kek, info, set: B3.label, verifyReport: verified(B3.label),
    generations: [GEN_1], images: IMAGES,
  };
  assert.deepEqual(plan({ ...input, listing: listing([8, 9, 10, 11]), target: "latest" }),
    { set: B3.label, type: "default", target: "", through_wal: "00000001000000000000000B" });
  refusal(() => plan({ ...input, listing: listing([8, 9, 11]), target: "latest" }), /segment 00000001000000000000000A is missing/);
  const recorded = mark("point-1", "0/7000090");
  assert.deepEqual(plan({ ...input, set: B1.label, verifyReport: verified(B1.label), listing: listing([4, 5, 6, 7]), target: "name:point-1", mark: recorded }),
    { set: B1.label, type: "name", target: "point-1", through_wal: "000000010000000000000007" });
  refusal(() => plan({ ...input, listing: listing([8, 9, 10, 11]), target: "latest", set: B1.label }), /not the one selection chose/);
  refusal(() => plan({ ...input, listing: listing([8, 9, 10, 11]), target: "latest", verifyReport: verified(B1.label) }), /did not validate the backup set/);
  refusal(() => plan({ ...input, listing: listing([8, 9, 10, 11]), target: "latest", images: { ...IMAGES, postgres: "postgres:17" } }), /PostgreSQL image differs/);
  refusal(() => plan({ ...input, listing: listing([8, 9, 10, 11]), target: "latest", images: { ...IMAGES, product: "synveda/product:other" } }), /restore first, then upgrade/);
  const forged = parseInfo(infoText([B1, B2, { ...B3, annotation: { ...B3.annotation, "synveda-product-image": "synveda/product:other" } }]));
  refusal(() => plan({ ...input, info: forged, listing: listing([8, 9, 10, 11]), target: "latest", images: { ...IMAGES, product: "synveda/product:other" } }), /backup binding failed its check/);
});

test("replay must reach the last WAL segment the plan needs", () => {
  assert.doesNotThrow(() => requireReplayReached("000000010000000000000007", "0/7000090"));
  assert.doesNotThrow(() => requireReplayReached("000000010000000000000007", "0/8000000"));
  refusal(() => requireReplayReached("000000010000000000000007", "0/6FFFFF8"), /replayed WAL only to 0\/6FFFFF8/);
});

function openedDirectory(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "synveda-pitr-opened-"));
  chmodSync(dir, 0o700);
  for (const [name, value] of Object.entries({ ...entries(), ...overrides })) {
    writeFileSync(join(dir, name), value, { mode: 0o600 });
    chmodSync(join(dir, name), 0o600);
  }
  writeFileSync(join(dir, "header.json"), serialize(GEN_1.header), { mode: 0o600 });
  return dir;
}

test("opened custody entries must be the exact consistent credential set of their generation", () => {
  for (const [overrides, pattern] of [
    [{}, null],
    [{ extra_secret: "x\n" }, /inventory was refused/],
    [{ synveda_gateway_database_url: `postgres://synveda_gateway:${"9".repeat(64)}@postgres:5432/synveda\n` }, /does not match its role credential/],
    [{ synveda_kms_key_ref: "local:another\n" }, /KEK reference is not the one/],
    [{ synveda_kms_key: "not-a-key\n" }, /synveda_kms_key was refused/],
    [{ keycloak_database_password: `${"8".repeat(64)}\n` }, /do not match their generation header/],
  ]) {
    const dir = openedDirectory(overrides);
    try {
      if (pattern) refusal(() => validateOpenedEntries(dir, GEN_1.header), pattern);
      else assert.equal(validateOpenedEntries(dir, GEN_1.header).synveda_kms_key_ref, "local:ops5\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("a target repository configuration must name the escrowed repository and passphrase", () => {
  const { header } = GEN_1;
  assert.doesNotThrow(() => requireSameRepository(header, OPTIONS, false, `${CIPHER}\n`));
  const viaCa = parsePgbackrestConfig(CONFIG.replace(
    "repo1-storage-verify-tls=y\n",
    "repo1-storage-verify-tls=y\nrepo1-storage-ca-file=/var/run/postgresql/pgbackrest-ca.pem\n",
  ), true);
  assert.doesNotThrow(() => requireSameRepository(header, viaCa, true, `${CIPHER}\n`));
  refusal(() => requireSameRepository(header, parsePgbackrestConfig(CONFIG.replace("recovery-bucket", "other-bucket"), false), false, `${CIPHER}\n`), /different repository/);
  refusal(() => requireSameRepository(header, OPTIONS, false, `${"d".repeat(48)}\n`), /passphrase differs/);
});

test("repositories overlap on one endpoint and bucket when one path holds the other", () => {
  const at = (path, bucket = "recovery-bucket") => ({ endpoint: "s3.example.test", bucket, path });
  // Locators sealed before paths had one spelling compare by their canonical spelling.
  for (const [left, right] of [["/synveda/source", "/synveda/source"], ["/synveda", "/synveda/source"], ["/synveda/source/", "/synveda//source/target"]]) {
    assert.equal(overlappingStorage(at(left), at(right)), true, `${left} ${right}`);
    assert.equal(overlappingStorage(at(right), at(left)), true, `${right} ${left}`);
  }
  for (const [left, right] of [["/synveda/source", "/synveda/source-2"], ["/synveda/source", "/synveda/target"]]) {
    assert.equal(overlappingStorage(at(left), at(right)), false, `${left} ${right}`);
  }
  assert.equal(overlappingStorage(at("/synveda/source"), at("/synveda/source", "other-bucket")), false);
  assert.equal(overlappingStorage(at("/synveda/source"), { ...at("/synveda/source"), endpoint: "s3.other.test" }), false);
});

test("a restored project archives only outside every repository its source's generations name", () => {
  const repository = SOURCE_STORAGE;
  const config = (path) => parsePgbackrestConfig(CONFIG.replace("repo1-path=/synveda/source", `repo1-path=${path}`), false);
  const own = config("/synveda/target");
  const v1 = {
    format: "synveda-pitr-restored-v1", source_project: PROJECT, backup_id: "gen-1", repository,
    restored_at: "2026-10-22T18:30:00Z",
  };
  const v2 = {
    format: "synveda-pitr-restored-v2", source_project: PROJECT, generation: "gen-1", backup_label: B1.label, repository,
    restored_at: "2026-10-22T18:30:00Z",
  };
  const v3 = {
    format: RESTORED_FORMAT, source_project: PROJECT, generation: "gen-1", backup_label: B1.label, repository,
    source_repositories: [repository, EARLIER_STORAGE], restored_at: "2026-10-22T18:30:00Z",
  };
  for (const marker of [v1, v2, v3]) {
    assert.doesNotThrow(() => requireOwnRepository(marker, own));
    refusal(() => requireOwnRepository(marker, OPTIONS), /repository path \/synveda\/source overlaps this one; give it its own repository path/);
    refusal(() => requireOwnRepository(marker, config("/synveda/source/target")), /give it its own repository path/);
  }
  refusal(() => requireOwnRepository(v3, config("/synveda/source-earlier")), /repository path \/synveda\/source-earlier overlaps/);
  for (const sources of [[EARLIER_STORAGE], []]) {
    refusal(() => requireOwnRepository({ ...v3, source_repositories: sources }, own), /omit the restored generation's/);
  }
  refusal(() => requireOwnRepository({ ...v3, source_repositories: {} }, own), /restore marker repositories were refused/);
  refusal(() => requireOwnRepository({ ...v3, repository: { ...repository, path: "relative" } }, own), /restore marker repository was refused/);
  refusal(() => requireOwnRepository({ ...v2, format: "synveda-pitr-restored-v9" }, own), /restore marker format was refused/);
  const legacy = { ...v2, repository: { ...repository, path: "/synveda/source/" } };
  assert.doesNotThrow(() => requireOwnRepository(legacy, own));
  refusal(() => requireOwnRepository(legacy, OPTIONS), /repository path \/synveda\/source\/ overlaps this one/);
});

function custodyRoot(generations) {
  const root = mkdtempSync(join(tmpdir(), "synveda-pitr-custody-"));
  chmodSync(root, 0o700);
  for (const { header } of generations) {
    mkdirSync(join(root, header.generation), { mode: 0o700 });
    writeFileSync(join(root, header.generation, "binding.json"), serialize(header), { mode: 0o600 });
  }
  return root;
}

test("the planning commands refuse retired generations and never echo repository secrets", () => {
  const opened = openedDirectory();
  const custody = custodyRoot([GEN_1]);
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-cli-"));
  try {
    const files = {
      config: CONFIG.replace("recovery-bucket", "other-bucket"), info: infoText([B1, B2, B3]),
      verify: verified(B3.label), listing: listing([8, 9, 10, 11]),
    };
    for (const [name, value] of Object.entries(files)) writeFileSync(join(work, name), value, { mode: 0o600 });
    const planWith = () => spawnSync(process.execPath, [
      TOOL, "plan", "--opened-dir", opened, "--custody-root", custody, "--info", join(work, "info"),
      "--target", "latest", "--marks-dir", work, "--project", PROJECT, "--generation", "gen-1",
      "--tenant-id", TENANT, "--set", B3.label, "--verify", join(work, "verify"),
      "--listing", join(work, "listing"), "--config", join(work, "config"), "--ca", "false",
      "--postgres-image", IMAGES.postgres, "--product-image", IMAGES.product,
    ], { encoding: "utf8" });
    const refused = planWith();
    assert.equal(refused.status, 78, refused.stderr);
    assert.match(refused.stderr, /names a different repository/);
    assert.doesNotMatch(`${refused.stdout}${refused.stderr}`, /private-key-sentinel|c{48}|access-id/);
    writeFileSync(join(work, "config"), CONFIG);
    const accepted = planWith();
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.equal(accepted.stdout, `${B3.label}|default||00000001000000000000000B\n`);

    mkdirSync(join(custody, "gen-0"), { mode: 0o700 });
    writeFileSync(join(custody, "gen-0", "binding.json"), `${JSON.stringify({ format: "synveda-pitr-custody-v1" })}\n`, { mode: 0o600 });
    const retired = planWith();
    assert.equal(retired.status, 78, retired.stderr);
    assert.match(retired.stderr, /custody generation gen-0 uses a retired format; move it out of the custody root/);
  } finally {
    for (const dir of [opened, custody, work]) rmSync(dir, { recursive: true, force: true });
  }
});

test("a restore marker lists the repository of every generation in the custody root", () => {
  const opened = openedDirectory();
  const custody = custodyRoot([EARLIER_GEN, GEN_1, GEN_2]);
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-marker-"));
  try {
    const marker = join(work, "pitr-restored.json");
    const written = spawnSync(process.execPath, [
      TOOL, "restored-marker", "--opened-dir", opened, "--custody-root", custody, "--project", PROJECT,
      "--backup-label", B1.label, "--restored-at", "2026-10-22T18:30:00Z", "--output", marker,
    ], { encoding: "utf8" });
    assert.equal(written.status, 0, written.stderr);
    const recorded = JSON.parse(readFileSync(marker, "utf8"));
    assert.equal(recorded.format, RESTORED_FORMAT);
    assert.deepEqual(recorded.repository, SOURCE_STORAGE);
    assert.deepEqual(recorded.source_repositories, [EARLIER_STORAGE, SOURCE_STORAGE]);
  } finally {
    for (const dir of [opened, custody, work]) rmSync(dir, { recursive: true, force: true });
  }
});

// Captured from pgBackRest 2.60.2 on the sandbox source (2026-12-26), with
// annotations dropped: four full backups and a verify of the whole repository.
const RETAINED_INFO = `[{"archive":[{"database":{"id":1,"repo-key":1},"id":"17-1","max":"000000010000000000000019","min":"000000010000000000000001"}],"backup":[{"archive":{"start":"00000001000000000000000A","stop":"00000001000000000000000A"},"backrest":{"format":5,"version":"2.60.2"},"database":{"id":1,"repo-key":1},"error":false,"info":{"delta":56911828,"repository":{"delta":6479120,"size":6479120},"size":56911828},"label":"20261223-234942F","lsn":{"start":"0/A000028","stop":"0/A000120"},"prior":null,"reference":null,"timestamp":{"start":1798069782,"stop":1798069786},"type":"full"},{"archive":{"start":"00000001000000000000000F","stop":"000000010000000000000010"},"backrest":{"format":5,"version":"2.60.2"},"database":{"id":1,"repo-key":1},"error":false,"info":{"delta":56928212,"repository":{"delta":6487344,"size":6487344},"size":56928212},"label":"20261223-235340F","lsn":{"start":"0/F000028","stop":"0/10001F58"},"prior":null,"reference":null,"timestamp":{"start":1798070020,"stop":1798070022},"type":"full"},{"archive":{"start":"000000010000000000000013","stop":"000000010000000000000014"},"backrest":{"format":5,"version":"2.60.2"},"database":{"id":1,"repo-key":1},"error":false,"info":{"delta":56960981,"repository":{"delta":6500112,"size":6500112},"size":56960981},"label":"20261225-002103F","lsn":{"start":"0/13000028","stop":"0/14001F20"},"prior":null,"reference":null,"timestamp":{"start":1798158063,"stop":1798158066},"type":"full"},{"archive":{"start":"000000010000000000000017","stop":"000000010000000000000018"},"backrest":{"format":5,"version":"2.60.2"},"database":{"id":1,"repo-key":1},"error":false,"info":{"delta":57010134,"repository":{"delta":6506800,"size":6506800},"size":57010134},"label":"20261225-084015F","lsn":{"start":"0/17000028","stop":"0/18001F28"},"prior":null,"reference":null,"timestamp":{"start":1798188015,"stop":1798188018},"type":"full"}],"cipher":"aes-256-cbc","db":[{"id":1,"repo-key":1,"system-id":7722647450697265195,"version":"17"}],"name":"synveda","repo":[{"cipher":"aes-256-cbc","key":1,"status":{"code":0,"message":"ok"}}],"status":{"code":0,"lock":{"backup":{"held":false},"restore":{"held":false}},"message":"ok"}}]`;
const RETAINED_VERIFIED = `stanza: synveda
status: ok
  archiveId: 17-1, total WAL checked: 25, total valid WAL: 25
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
  backup: 20261223-234942F, status: valid, total files checked: 2835, total valid files: 2835
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
  backup: 20261223-235340F, status: valid, total files checked: 2835, total valid files: 2835
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
  backup: 20261225-002103F, status: valid, total files checked: 2835, total valid files: 2835
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
  backup: 20261225-084015F, status: valid, total files checked: 2836, total valid files: 2836
    missing: 0, checksum invalid: 0, size invalid: 0, other: 0
`;
// When `expire --dry-run --repo1-retention-full=1` kept only 20261225-084015F.
const PROBED_AT = "2026-12-26T09:08:03Z";
const DAY_MS = 86_400_000;
const utcSecond = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const daysAfter = (instant, days) => utcSecond(Date.parse(instant) + days * DAY_MS);

/** The captured info with `labels` bound to a custody generation, gen-1 by default; the capture's own annotations were dropped. */
function boundInfo(labels, generation = GEN_1) {
  const stanza = structuredClone(parseInfo(RETAINED_INFO));
  for (const entry of stanza.backup) {
    if (labels.includes(entry.label)) entry.annotation = { "synveda-generation": generation.name };
  }
  return stanza;
}

/** One stanza as pgBackRest's info file, which prints the system id unquoted. */
const infoFile = (stanza) => JSON.stringify([stanza]).replace(/"system-id":"(\d+)"/, '"system-id":$1');

function retainedOnly(labels) {
  const stanza = structuredClone(parseInfo(RETAINED_INFO));
  stanza.backup = stanza.backup.filter((entry) => labels.includes(entry.label));
  return stanza;
}

function drill(overrides = {}) {
  return {
    format: DRILL_FORMAT, source_project: PROJECT, generation: "gen-1", backup_label: "20261225-084015F",
    target_project: "synveda-development-acceptance-drill-1", recovery_target: "latest",
    started_at: "2026-12-26T08:00:00Z", finished_at: "2026-12-26T08:20:00Z", passed_at: "2026-12-26T08:20:00Z",
    duration_seconds: 600, repository_verify: "passed", repository_verify_seconds: 300, result: "passed",
    exit_status: 0, cleanup_status: 0, generation_created_at: "2026-12-23T23:49:00Z", generation_age_seconds: 203_000,
    superseded_verify: [],
    ...overrides,
  };
}

test("a full-repository verify must validate every backup info lists", () => {
  const info = parseInfo(RETAINED_INFO);
  assert.deepEqual(requireRepositoryVerified(info, RETAINED_VERIFIED),
    ["20261223-234942F", "20261223-235340F", "20261225-002103F", "20261225-084015F"]);
  const dropped = RETAINED_VERIFIED.replace(/  backup: 20261225-002103F.*\n.*\n/, "");
  refusal(() => requireRepositoryVerified(info, dropped), /did not validate the backup set/);
  const invalid = RETAINED_VERIFIED.replace("20261223-234942F, status: valid", "20261223-234942F, status: invalid");
  refusal(() => requireRepositoryVerified(info, invalid), /corrupt or unreadable/);
});

test("expiry waits, with its own status, until a fresh drill pass names a current backup", () => {
  const info = parseInfo(RETAINED_INFO);
  const now = "2026-12-27T08:00:00Z";
  const authorise = (records, extra = {}) => authorisingDrill({
    records, project: PROJECT, info, now, repository: REPOSITORY, generations: [EARLIER_GEN, GEN_1],
    expiringGenerations: [], ...extra,
  });
  const spent = { drill_target_project: "synveda-development-acceptance-drill-1", drill_finished_at: "2026-12-26T08:20:00Z", checked_at: "2026-12-26T09:00:00Z", superseded: [] };
  const older = drill({ target_project: "synveda-development-acceptance-drill-0", finished_at: "2026-12-19T08:20:00Z", passed_at: null, result: "failed", exit_status: 78, repository_verify: "skipped", repository_verify_seconds: null, backup_label: null });
  assert.equal(authorise([older, drill()]).target_project, "synveda-development-acceptance-drill-1");
  assert.equal(authorise([drill()], { now: daysAfter("2026-12-26T08:20:00Z", 8) }).backup_label, "20261225-084015F");
  const later = drill({ target_project: "synveda-development-acceptance-drill-3", finished_at: "2026-12-26T09:00:00Z", passed_at: "2026-12-26T09:00:00Z" });
  assert.equal(authorise([drill(), later], { claim: spent }).target_project, "synveda-development-acceptance-drill-3");
  const failed = drill({ target_project: "synveda-development-acceptance-drill-2", finished_at: "2026-12-27T07:00:00Z", passed_at: null, result: "failed", repository_verify: "failed" });
  // Two weeks on, pgBackRest keeps 20261225-084015F and removes every older backup.
  const fortnight = { now: "2027-01-11T08:00:00Z" };
  const recent = (label) => drill({ backup_label: label, started_at: "2027-01-10T07:50:00Z", finished_at: "2027-01-10T08:00:00Z", passed_at: "2027-01-10T08:00:00Z" });
  assert.equal(authorise([recent("20261225-084015F")], { ...fortnight, info: boundInfo(["20261225-084015F"]) }).backup_label, "20261225-084015F");
  // A newer pass of a generation on an earlier path, or of one the custody root
  // does not hold, neither authorises nor hides the current path's pass.
  const elsewhere = drill({ generation: "gen-0", target_project: "synveda-development-acceptance-drill-4", finished_at: "2026-12-26T10:00:00Z", passed_at: "2026-12-26T10:00:00Z" });
  const unheld = drill({ generation: "gen-9", target_project: "synveda-development-acceptance-drill-5", finished_at: "2026-12-26T11:00:00Z", passed_at: "2026-12-26T11:00:00Z" });
  assert.equal(authorise([drill(), elsewhere, unheld]).target_project, "synveda-development-acceptance-drill-1");
  for (const [label, run, pattern] of [
    ["no record", () => authorise([]), /no drill record for .*expiry waits/],
    ["only a superseded path passed", () => authorise([elsewhere]), /no drill has passed on the current repository path \/synveda\/source/],
    ["only an unheld generation passed", () => authorise([unheld]), /no drill has passed on the current repository path/],
    ["newest failure on an earlier path", () => authorise([drill(), { ...failed, generation: "gen-0" }]), /newest drill, synveda-development-acceptance-drill-2, failed/],
    ["newest failed", () => authorise([drill(), failed]), /newest drill, synveda-development-acceptance-drill-2, failed/],
    ["stale pass", () => authorise([drill()], { now: "2027-01-03T08:20:01Z" }), /more than eight days ago/],
    ["expired backup", () => authorise([drill({ backup_label: "20261201-000000F" })]), /20261201-000000F is not in the repository/],
    ["spent pass", () => authorise([drill()], { claim: spent }), /since drill synveda-development-acceptance-drill-1 authorised the last expiry/],
    ["older pass once more newest", () => authorise([drill()], { claim: { ...spent, drill_finished_at: "2026-12-26T09:00:00Z" } }), /authorised the last expiry/],
    ["drilled backup the anchor removes", () => authorise([recent("20261225-002103F")], { ...fortnight, info: boundInfo(["20261225-002103F", "20261225-084015F"]) }), /20261225-002103F is older than the window's anchor 20261225-084015F/],
    ["unbound anchor", () => authorise([recent("20261225-084015F")], fortnight), /full backup 20261225-084015F, bound to no custody generation, would anchor the window/],
  ]) refusal(run, pattern, 75, label);
  refusal(() => authorise([drill()], { claim: { ...spent, checked_at: null } }), /drill synveda-development-acceptance-drill-1 authorised did not pass its checks; compare the backups pitr-expiry.json lists with info/, 78);
  for (const [label, records, pattern] of [
    ["other project", [drill({ source_project: "synveda-development-acceptance-other" })], /another project's record/],
    ["future", [drill({ finished_at: "2026-12-27T08:05:01Z", passed_at: "2026-12-27T08:05:01Z" })], /dated in the future/],
    ["retired format", [{ format: "synveda-pitr-drill-v2" }], /synveda-pitr-drill-v2 is retired or unknown/],
    ["format before superseded verifies", [{ format: "synveda-pitr-drill-v3" }], /synveda-pitr-drill-v3 is retired or unknown/],
    ["malformed generation", [drill({ generation: "../gen-1" })], /drill record was refused/],
    ["same second", [drill(), drill({ target_project: "synveda-development-acceptance-drill-3" })], /same second/],
    ["pass without verify", [drill({ repository_verify: "skipped" })], /drill record was refused/],
    ["failure with a pass time", [drill({ result: "failed" })], /drill record was refused/],
    ["no format", [drill({ format: null })], /drill record was refused/],
    ["impossible date", [drill({ finished_at: "2026-99-99T08:20:00Z", passed_at: "2026-99-99T08:20:00Z" })], /drill record was refused/],
  ]) refusal(() => authorise(records), pattern, 78, label);
  // Expiry runs only on the repository the newest generation names, as backups do.
  refusal(() => authorise([drill()], { repository: { ...REPOSITORY, path: "/synveda/edited" } }), /path changed after custody generation gen-1; restore that configuration/, 78);
  // Another S3 service on the same host, bucket and path is another repository.
  const otherPort = { ...EARLIER_GEN, header: { ...EARLIER_GEN.header, repository: { ...REPOSITORY, port: 8335 } } };
  refusal(() => authorise([drill({ generation: "gen-0" })], { generations: [otherPort, GEN_1] }), /no drill has passed on the current repository path/, 75);
  // Two passes on the configured repository in the same second are refused, even when a later drill ran on another repository.
  const tied = drill({ target_project: "synveda-development-acceptance-drill-6", backup_label: "20261225-002103F" });
  refusal(() => authorise([drill(), tied, elsewhere]), /same second/, 78);
  assert.doesNotThrow(() => validateDrillRecord(drill({ finished_at: "2026-12-27T08:05:00Z", passed_at: "2026-12-27T08:05:00Z" })));
});

test("expiry must keep the window's anchor, every newer backup and contiguous WAL from the oldest", () => {
  const before = parseInfo(RETAINED_INFO);
  const window = (now, labels, segments, drilledLabel = "20261225-084015F") => requireRetainedWindow({
    before, after: retainedOnly(labels), listing: listing(segments), required: { label: drilledLabel, role: "drill-verified backup" }, now,
  });
  assert.deepEqual(RETENTION_OPTIONS, ["--repo1-retention-full-type=time", "--repo1-retention-full=14"]);
  // Thirteen days on, the 14-day window starts where the probe's one-day run did.
  const thirteen = daysAfter(PROBED_AT, 13);
  assert.deepEqual(window(thirteen, ["20261225-084015F"], [23, 24, 25]), {
    removed: ["20261223-234942F", "20261223-235340F", "20261225-002103F"],
    oldest: "20261225-084015F",
    newest: "20261225-084015F",
  });
  refusal(() => window(thirteen, ["20261225-002103F"], [19, 20], "20261225-002103F"), /removed backup 20261225-084015F, which the point-in-time window needs/, 65);
  refusal(() => window(thirteen, ["20261225-084015F"], [23, 25]), /archived WAL is incomplete: segment 000000010000000000000018 is missing/, 65);
  refusal(() => window(thirteen, ["20261225-084015F"], [23, 24], "20261225-002103F"), /removed the drill-verified backup 20261225-002103F/, 65);
  // A window starting between the last two backups makes the earlier one the anchor.
  const between = "2027-01-08T05:00:00Z";
  assert.equal(window(between, ["20261225-002103F", "20261225-084015F"], [19, 20, 21, 22, 23, 24]).oldest, "20261225-002103F");
  refusal(() => window(between, ["20261225-084015F"], [23, 24]), /removed backup 20261225-002103F/, 65);
  // A repository younger than the window keeps its first backup.
  const all = ["20261223-234942F", "20261223-235340F", "20261225-002103F", "20261225-084015F"];
  assert.deepEqual(window(PROBED_AT, all, Array.from({ length: 16 }, (_, index) => index + 10)).removed, []);
  refusal(() => window(PROBED_AT, all.slice(1), Array.from({ length: 11 }, (_, index) => index + 15)), /removed backup 20261223-234942F/, 65);
  // Restore starts only from a bound backup, so the newest bound one before the window is the anchor.
  refusal(() => requireRetainedWindow({
    before: boundInfo(["20261225-002103F"]), after: retainedOnly(["20261225-084015F"]), listing: listing([23, 24, 25]),
    required: { label: "20261225-084015F", role: "drill-verified backup" }, now: thirteen,
  }), /removed backup 20261225-002103F/, 65);
  const emptied = { ...retainedOnly([]), status: { code: 2, message: "no valid backups" } };
  refusal(() => requireRetainedWindow({ before, after: emptied, listing: listing([23]), required: { label: "20261225-084015F", role: "drill-verified backup" }, now: thirteen }), /expiry left no valid backup/, 65);
});

test("expiry-claim spends one drill pass and expiry-check reports what remains", () => {
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-expiry-"));
  const custody = custodyRoot([GEN_1]);
  try {
    const drills = join(work, "drills");
    const infos = join(work, "superseded-info");
    const claimFile = join(work, "pitr-expiry.json");
    mkdirSync(drills, { mode: 0o700 });
    mkdirSync(infos, { mode: 0o700 });
    writeFileSync(join(drills, "gen-1-acceptance-drill-1.json"), serialize(drill()));
    writeFileSync(join(drills, "pitr-drill.prom"), "synveda_pitr_drill_success 1\n");
    writeFileSync(join(drills, ".pitr-drill-cleanup.AbC123"), "");
    writeFileSync(join(work, "before"), RETAINED_INFO);
    writeFileSync(join(work, "after"), infoFile(retainedOnly(["20261225-084015F"])));
    writeFileSync(join(work, "listing"), listing([23, 24, 25]));
    writeFileSync(join(work, "pgbackrest.conf"), CONFIG);
    const claim = () => spawnSync(process.execPath, [
      TOOL, "expiry-claim", "--info", join(work, "before"), "--drill-root", drills, "--claim", claimFile,
      "--config", join(work, "pgbackrest.conf"), "--ca", "false", "--custody-root", custody,
      "--superseded-root", join(work, "pitr-superseded"), "--superseded-info-dir", infos, "--project", PROJECT,
      "--now", "2026-12-27T08:00:00Z",
    ], { encoding: "utf8" });
    const claimed = claim();
    assert.equal(claimed.status, 0, claimed.stderr);
    assert.equal(claimed.stdout, `synveda-development-acceptance-drill-1 20261225-084015F ${RETENTION_OPTIONS.join(" ")}\n\n`);
    const recorded = () => JSON.parse(readFileSync(claimFile, "utf8"));
    assert.deepEqual(
      { label: recorded().drill_backup_label, before: recorded().backups_before, checked: recorded().checked_at },
      { label: "20261225-084015F", before: ["20261223-234942F", "20261223-235340F", "20261225-002103F", "20261225-084015F"], checked: null },
    );
    const check = () => spawnSync(process.execPath, [
      TOOL, "expiry-check", "--before", join(work, "before"), "--after", join(work, "after"),
      "--listing", join(work, "listing"), "--claim", claimFile, "--project", PROJECT, "--now", daysAfter(PROBED_AT, 13),
    ], { encoding: "utf8" });
    const checked = check();
    assert.equal(checked.status, 0, checked.stderr);
    assert.equal(checked.stdout, "removed 20261223-234942F, 20261223-235340F, 20261225-002103F; 20261225-084015F through 20261225-084015F remain with contiguous WAL\n");
    assert.equal(recorded().checked_at, daysAfter(PROBED_AT, 13));
    const again = claim();
    assert.equal(again.status, 75, again.stderr);
    assert.match(again.stderr, /since drill synveda-development-acceptance-drill-1 authorised the last expiry/);
    writeFileSync(join(drills, "gen-1-acceptance-drill-2.json"), serialize(drill({
      target_project: "synveda-development-acceptance-drill-2", finished_at: "2026-12-26T09:00:00Z", passed_at: "2026-12-26T09:00:00Z",
    })));
    assert.equal(claim().status, 0);
    assert.equal(recorded().drill_target_project, "synveda-development-acceptance-drill-2");
    assert.deepEqual(readdirSync(work).filter((name) => name.endsWith(".tmp")), []);
    // Its expiry never settled, so the next pass waits for an operator.
    writeFileSync(join(drills, "gen-1-acceptance-drill-3.json"), serialize(drill({
      target_project: "synveda-development-acceptance-drill-3", finished_at: "2026-12-26T10:00:00Z", passed_at: "2026-12-26T10:00:00Z",
    })));
    const unsettled = claim();
    assert.equal(unsettled.status, 78, unsettled.stderr);
    assert.match(unsettled.stderr, /drill synveda-development-acceptance-drill-2 authorised did not pass its checks/);
  } finally {
    for (const dir of [work, custody]) rmSync(dir, { recursive: true, force: true });
  }
});

const supersededVerify = (generation, result = "passed") => ({ generation, result, seconds: 12 });

test("a drill record lists superseded path verifies only after a passing restore", () => {
  const verified = drill({ superseded_verify: [supersededVerify("gen-0"), supersededVerify("gen-x", "failed")] });
  assert.deepEqual(validateDrillRecord(verified), verified);
  const { superseded_verify: _none, ...unlisted } = drill();
  const failed = { finished_at: "2026-12-26T08:20:00Z", passed_at: null, result: "failed", exit_status: 78, repository_verify: "failed" };
  for (const [label, record] of [
    ["without the list", unlisted],
    ["duplicate generation", drill({ superseded_verify: [supersededVerify("gen-0"), supersededVerify("gen-0")] })],
    ["verify after a failed drill", drill({ ...failed, superseded_verify: [supersededVerify("gen-0")] })],
    ["unknown result", drill({ superseded_verify: [supersededVerify("gen-0", "absent")] })],
    ["extra key", drill({ superseded_verify: [{ ...supersededVerify("gen-0"), path: "/synveda" }] })],
  ]) {
    assert.throws(() => validateDrillRecord(record), Refused, label);
  }
});

test("no path expires until the authorising drill verified every superseded path", () => {
  const authorise = (records, expiringGenerations) => authorisingDrill({
    records, project: PROJECT, info: parseInfo(RETAINED_INFO), now: "2026-12-27T08:00:00Z", repository: REPOSITORY,
    generations: [EARLIER_GEN, GEN_1], expiringGenerations,
  });
  const earlier = ["gen-0"];
  assert.equal(authorise([drill({ superseded_verify: [supersededVerify("gen-0")] })], earlier).target_project,
    "synveda-development-acceptance-drill-1");
  refusal(() => authorise([drill()], earlier), /did not verify the superseded repository path of gen-0 \(not presented\)/, 75);
  refusal(() => authorise([drill({ superseded_verify: [supersededVerify("gen-0", "failed")] })], earlier),
    /path of gen-0 \(failed\); expiry on every path waits/, 75);
});

/** gen-0's superseded path record, closed by gen-1's first backup. */
const GEN_0_SUPERSEDED = {
  format: SUPERSEDED_FORMAT, source_project: PROJECT, generation: "gen-0", successor_generation: "gen-1",
  successor_ceremony_lsn: "0/3000100", marker_backup_label: B1.label, superseded_at: "2026-10-22T18:14:00Z",
  successor_backup_label: "20261022-181600F", successor_backup_stopped_at: "2026-10-22T18:16:05Z",
  removal_started_at: null, removed_at: null,
};
const REMOVAL_STARTED = { removal_started_at: "2027-01-11T08:00:00Z" };
const REMOVED = { ...REMOVAL_STARTED, removed_at: "2027-01-11T08:05:00Z" };

/** A pitr-superseded root holding gen-0's path, which gen-1 succeeded. */
function supersededRoot({ record = {}, config = CONFIG.replace("/synveda/source", EARLIER_STORAGE.path), extra } = {}) {
  const root = mkdtempSync(join(tmpdir(), "synveda-pitr-superseded-"));
  chmodSync(root, 0o700);
  const directory = join(root, "gen-0");
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(join(directory, "path.json"), serialize({ ...GEN_0_SUPERSEDED, ...record }), { mode: 0o600 });
  writeFileSync(join(directory, "pgbackrest.conf"), config, { mode: 0o600 });
  if (extra) writeFileSync(join(directory, extra), "", { mode: 0o600 });
  return root;
}

test("superseded paths must name sealed generations and their own repository, apart from the installed one", () => {
  const read = (root, overrides = {}) => readSupersededPaths({
    root, project: PROJECT, generations: [EARLIER_GEN, GEN_1], repository: REPOSITORY, caPresent: false, ...overrides,
  });
  const roots = [];
  const root = (options) => {
    roots.push(supersededRoot(options));
    return roots.at(-1);
  };
  try {
    assert.deepEqual(read(join(tmpdir(), "synveda-pitr-superseded-absent")), []);
    const [path] = read(root());
    assert.deepEqual([path.generation, path.state], ["gen-0", "live"]);
    refusal(() => read(root(), { generations: [GEN_1] }), /names a custody generation the custody root lacks/, 78);
    refusal(() => read(root(), { generations: [EARLIER_GEN] }), /custody root lacks/, 78);
    refusal(() => read(root({ extra: "path.json.tmp" })), /holds unexpected files/);
    refusal(() => read(root({ extra: "notes.123.tmp" })), /holds unexpected files/);
    // A write stopped before its rename leaves its stage beside the intact file.
    for (const stage of ["path.json.123.tmp", "pgbackrest.conf.456.tmp"]) {
      const interrupted = root({ record: REMOVAL_STARTED, extra: stage });
      assert.equal(read(interrupted)[0].state, "removing", stage);
      assert.deepEqual(readdirSync(join(interrupted, "gen-0")).sort(), ["path.json", "pgbackrest.conf"], stage);
    }
    const exposed = root({ extra: "path.json.123.tmp" });
    chmodSync(join(exposed, "gen-0", "path.json.123.tmp"), 0o644);
    refusal(() => read(exposed), /superseded path gen-0 metadata was refused/);
    refusal(() => read(root({ record: { source_project: "synveda-development-acceptance-other" } })), /superseded path gen-0 was refused/);
    refusal(() => read(root({ config: CONFIG })), /names another repository than custody generation gen-0/);
    refusal(() => read(root(), { repository: { ...REPOSITORY, path: "/synveda" } }), /overlaps the installed repository/);
    const open = root();
    chmodSync(join(open, "gen-0"), 0o755);
    refusal(() => read(open), /superseded path gen-0 metadata was refused/);
  } finally {
    for (const dir of roots) rmSync(dir, { recursive: true, force: true });
  }
});

test("a superseded path configuration must name its generation's repository and open it with the escrowed passphrase", () => {
  const opened = openedDirectory();
  const custody = custodyRoot([GEN_1]);
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-generation-check-"));
  const check = (config, generation = "gen-1") => {
    writeFileSync(join(work, "pgbackrest.conf"), config);
    return spawnSync(process.execPath, [
      TOOL, "generation-repository-check", "--opened-dir", opened, "--custody-root", custody, "--project", PROJECT,
      "--generation", generation, "--tenant-id", TENANT, "--config", join(work, "pgbackrest.conf"), "--ca", "false",
    ], { encoding: "utf8" });
  };
  try {
    const passed = check(CONFIG);
    assert.equal(passed.status, 0, passed.stderr);
    for (const [config, generation, pattern] of [
      [CONFIG.replace(CIPHER, MOVED_CIPHER), "gen-1", /passphrase differs from the escrowed passphrase/],
      [CONFIG.replace("/synveda/source", "/synveda/next"), "gen-1", /names a different repository than the custody set/],
      [CONFIG, "gen-2", /names another generation/],
    ]) {
      const refused = check(config, generation);
      assert.equal(refused.status, 78, refused.stderr);
      assert.match(refused.stderr, pattern);
      assert.doesNotMatch(refused.stderr, /private-key-sentinel|c{48}|d{48}/);
    }
  } finally {
    for (const dir of [opened, custody, work]) rmSync(dir, { recursive: true, force: true });
  }
});

test("superseded-record rewrites its own path record on a rerun and refuses one another successor wrote", () => {
  const custody = custodyRoot([GEN_1, GEN_2]);
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-superseded-record-"));
  writeFileSync(join(work, "ceremony.json"), serialize(ceremony()));
  writeFileSync(join(work, "pgbackrest.conf"), CONFIG);
  const record = () => spawnSync(process.execPath, [
    TOOL, "superseded-record", "--record", join(work, "ceremony.json"), "--config", join(work, "pgbackrest.conf"),
    "--ca", "false", "--custody-root", custody, "--project", PROJECT, "--marker-label", B4.label,
    "--superseded-at", "2026-12-28T10:00:00Z", "--superseded-root", join(work, "pitr-superseded"),
  ], { encoding: "utf8" });
  const pathFile = join(work, "pitr-superseded", "gen-2", "path.json");
  try {
    for (const attempt of [record(), record()]) assert.equal(attempt.status, 0, attempt.stderr);
    const written = JSON.parse(readFileSync(pathFile, "utf8"));
    assert.deepEqual([written.generation, written.successor_generation], ["gen-2", "gen-3"]);
    writeFileSync(pathFile, serialize({ ...written, successor_generation: "gen-7" }));
    const refused = record();
    assert.equal(refused.status, 73, refused.stderr);
    assert.match(refused.stderr, /pitr-superseded\/gen-2 already records successor gen-7/);
  } finally {
    for (const dir of [custody, work]) rmSync(dir, { recursive: true, force: true });
  }
});

/** A generation sealed on gen-0's earlier path, which a KEK-only seal leaves beside it. */
const EARLIER_KEK_GEN = generationOnPath({ name: "gen-00", ceremonyLsn: "0/0800100" }, EARLIER_STORAGE.path);
/** A stanza whose backups all stopped `seconds` later, so a later instant still holds them inside the window. */
function shifted(stanza, seconds) {
  const moved = structuredClone(stanza);
  for (const entry of moved.backup) {
    entry.timestamp = { start: entry.timestamp.start + seconds, stop: entry.timestamp.stop + seconds };
  }
  return moved;
}
const MARKERS_ONLY = JSON.stringify({
  ".": { type: "path" }, archive: { type: "path" }, "archive/synveda/17-1/0000000100000000/": { type: "file", size: 0, time: 1 },
  "backup/synveda/20261225-084015F/pg_data/base/1/": { type: "file", size: 0, time: 1 },
});

test("a superseded path moves from live through removing to removed, and only a closed record starts removal", () => {
  const base = GEN_0_SUPERSEDED;
  assert.deepEqual([base, { ...base, ...REMOVAL_STARTED }, { ...base, ...REMOVED }]
    .map((record) => supersededState(validateSupersededPath(record))), ["live", "removing", "removed"]);
  for (const [label, record] of [
    ["removal of an unclosed path", { ...base, successor_backup_label: null, successor_backup_stopped_at: null, ...REMOVAL_STARTED }],
    ["removed without a start", { ...base, removed_at: REMOVED.removed_at }],
    ["removed before it started", { ...base, removal_started_at: REMOVED.removed_at, removed_at: REMOVAL_STARTED.removal_started_at }],
    ["impossible start", { ...base, removal_started_at: "2027-99-99T08:00:00Z" }],
  ]) assert.throws(() => validateSupersededPath(record), Refused, label);
});

test("a removed superseded path keeps only its record, and no path may overlap another path's storage", () => {
  const read = (root, generations = [EARLIER_GEN, GEN_1]) => readSupersededPaths({
    root, project: PROJECT, generations, repository: REPOSITORY, caPresent: false,
  });
  const roots = [];
  const root = (options) => {
    roots.push(supersededRoot(options));
    return roots.at(-1);
  };
  try {
    const tombstone = root({ record: REMOVED });
    // An interrupted tombstone may still hold its configuration.
    assert.deepEqual(read(tombstone).map(({ state }) => state), ["removed"]);
    rmSync(join(tombstone, "gen-0", "pgbackrest.conf"));
    assert.deepEqual(read(tombstone).map(({ state }) => state), ["removed"]);
    const unreachable = root({ record: REMOVAL_STARTED });
    rmSync(join(unreachable, "gen-0", "pgbackrest.conf"));
    refusal(() => read(unreachable), /superseded path gen-0 holds unexpected files/);
    // A KEK-only seal leaves several generations on the path that removal deletes.
    assert.equal(read(root(), [EARLIER_KEK_GEN, EARLIER_GEN, GEN_1])[0].state, "live");
    const nested = generationOnPath({ name: "gen-n", ceremonyLsn: "0/0900100" }, `${EARLIER_STORAGE.path}/nested`);
    refusal(() => read(root(), [nested, EARLIER_GEN, GEN_1]), /superseded path gen-0 overlaps the repository of custody generation gen-n/);
  } finally {
    for (const dir of roots) rmSync(dir, { recursive: true, force: true });
  }
});

test("superseded paths are removed once the current path alone covers the window, and trimmed until then", () => {
  const record = (overrides = {}) => ({ successor_backup_label: "20261022-181600F", ...overrides });
  const path = (generation, state = "live", overrides = {}) => ({ generation, state, record: record(overrides) });
  const actions = (supersededPaths, now, info = boundInfo(["20261225-002103F"])) => supersededActions({
    supersededPaths, info, generations: [EARLIER_KEK_GEN, EARLIER_GEN, GEN_1], repository: REPOSITORY, now,
  }).map(({ action, generation }) => `${action}:${generation}`);
  // 20261225-002103F stopped at 1798158066; the window leaves it behind one second after fourteen days.
  const edge = utcSecond((1798158066 + 14 * 86_400) * 1000);
  const after = utcSecond((1798158067 + 14 * 86_400) * 1000);
  assert.deepEqual(actions([path("gen-0")], edge), ["expire:gen-0"]);
  assert.deepEqual(actions([path("gen-0")], after), ["remove:gen-0"]);
  // A chain of moves goes at once.
  assert.deepEqual(actions([path("gen-0"), path("gen-00")], after), ["remove:gen-0", "remove:gen-00"]);
  for (const [label, supersededPaths, info] of [
    ["unbound backup", [path("gen-0")], parseInfo(RETAINED_INFO)],
    ["backup bound to an earlier path's generation", [path("gen-0")], boundInfo(["20261225-002103F"], EARLIER_GEN)],
    ["unclosed record", [path("gen-0", "live", { successor_backup_label: null })], undefined],
  ]) assert.deepEqual(actions(supersededPaths, after, info), ["expire:gen-0"], label);
  // A removal once begun is finished whatever the window; a removed path is left; trims run first.
  assert.deepEqual(actions([path("gen-0", "removing"), path("gen-00"), path("gen-x", "removed")], PROBED_AT),
    ["expire:gen-00", "remove:gen-0"]);
});

/** A settled expiry claim that drill-1's pass authorised. */
const expiryClaim = (overrides = {}) => ({
  format: "synveda-pitr-expiry-v2", source_project: PROJECT, drill_target_project: "synveda-development-acceptance-drill-1",
  drill_backup_label: "20261225-084015F", drill_finished_at: "2026-12-26T08:20:00Z", claimed_at: "2026-12-26T09:00:00Z",
  backups_before: ["20261225-084015F"], checked_at: "2026-12-26T09:01:00Z", superseded: [], ...overrides,
});

test("an expiry claim lists each superseded path it trims, and an unsettled trim latches the next expiry", () => {
  const claim = expiryClaim({ superseded: [{ generation: "gen-0", backups_before: ["20261223-234942F"], checked_at: null }] });
  assert.deepEqual(validateExpiryClaim(claim, PROJECT), claim);
  refusal(() => validateExpiryClaim({ ...claim, format: "synveda-pitr-expiry-v1" }, PROJECT),
    /expiry claim format synveda-pitr-expiry-v1 is retired or unknown; compare the backups pitr-expiry.json lists with info, then remove it/, 78);
  for (const [label, superseded] of [
    ["duplicate path", [claim.superseded[0], claim.superseded[0]]],
    ["extra key", [{ ...claim.superseded[0], action: "expire" }]],
    ["malformed label", [{ ...claim.superseded[0], backups_before: ["latest"] }]],
  ]) assert.throws(() => validateExpiryClaim({ ...claim, superseded }, PROJECT), Refused, label);
  refusal(() => authorisingDrill({
    records: [drill({ finished_at: "2026-12-27T07:00:00Z", passed_at: "2026-12-27T07:00:00Z" })], project: PROJECT,
    info: parseInfo(RETAINED_INFO), now: "2026-12-27T08:00:00Z", claim, repository: REPOSITORY,
    generations: [EARLIER_GEN, GEN_1], expiringGenerations: [],
  }), /the expiry of the superseded path of gen-0 did not pass its checks; compare the backups pitr-expiry.json lists for it/, 78);
});

test("expiry trims a superseded path inside one claim, keeping its marked backup and the WAL it archived until the move", () => {
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-superseded-expiry-"));
  const custody = custodyRoot([EARLIER_GEN, GEN_1]);
  const superseded = supersededRoot({ record: { marker_backup_label: "20261225-084015F" } });
  try {
    const drills = join(work, "drills");
    const infos = join(work, "superseded-info");
    const claimFile = join(work, "pitr-expiry.json");
    for (const directory of [drills, infos]) mkdirSync(directory, { mode: 0o700 });
    // The current path's backups are a fortnight newer, so it does not cover the window yet.
    const now = "2027-01-11T08:00:00Z";
    writeFileSync(join(work, "before"), infoFile(shifted(boundInfo(["20261225-084015F"]), 17 * 86_400)));
    writeFileSync(join(work, "pgbackrest.conf"), CONFIG);
    const planArguments = [
      "--info", join(work, "before"), "--config", join(work, "pgbackrest.conf"), "--ca", "false",
      "--custody-root", custody, "--superseded-root", superseded, "--project", PROJECT, "--now", now,
    ];
    const claim = () => tool("expiry-claim", ...planArguments, "--drill-root", drills, "--claim", claimFile,
      "--superseded-info-dir", infos);
    const planned = tool("superseded-actions", ...planArguments);
    assert.equal(planned.status, 0, planned.stderr);
    assert.equal(planned.stdout, "expire:gen-0\n");
    const passing = (name, finishedAt) => writeFileSync(join(drills, `gen-1-${name}.json`), serialize(drill({
      target_project: `synveda-development-${name}`, finished_at: finishedAt, passed_at: finishedAt,
      superseded_verify: [supersededVerify("gen-0")],
    })));
    passing("acceptance-drill-1", "2027-01-10T08:00:00Z");
    const unmatched = claim();
    assert.equal(unmatched.status, 78, unmatched.stderr);
    assert.match(unmatched.stderr, /superseded path information does not match the planned expiry/);
    // An unbound backup would anchor the superseded path's window.
    writeFileSync(join(infos, "gen-0.json"), RETAINED_INFO);
    const unbound = claim();
    assert.equal(unbound.status, 75, unbound.stderr);
    assert.match(unbound.stderr, /full backup 20261225-084015F on the superseded path of gen-0, bound to no custody generation/);
    const before = boundInfo(["20261223-234942F", "20261223-235340F", "20261225-002103F", "20261225-084015F"]);
    writeFileSync(join(infos, "gen-0.json"), infoFile(before));
    const claimed = claim();
    assert.equal(claimed.status, 0, claimed.stderr);
    assert.equal(claimed.stdout.split("\n")[1], "expire:gen-0");
    const recorded = () => JSON.parse(readFileSync(claimFile, "utf8"));
    assert.deepEqual(recorded().superseded, [{ generation: "gen-0", backups_before: before.backup.map(({ label }) => label), checked_at: null }]);
    // The current path's own check settles its part of the claim first.
    writeFileSync(claimFile, serialize({ ...recorded(), checked_at: now }));

    writeFileSync(join(work, "after"), infoFile(retainedOnly(["20261225-084015F"])));
    const check = (segments) => {
      writeFileSync(join(work, "listing"), listing(segments));
      return tool("superseded-expiry-check", "--generation", "gen-0", "--before", join(infos, "gen-0.json"),
        "--after", join(work, "after"), "--listing", join(work, "listing"), "--claim", claimFile,
        "--superseded-root", superseded, "--project", PROJECT, "--now", now);
    };
    // The marked backup stopped in segment 18, but the path archived through 19 before the move.
    const tail = check([23, 24]);
    assert.equal(tail.status, 65, tail.stderr);
    assert.match(tail.stderr, /segment 000000010000000000000019 is missing/);
    assert.equal(recorded().superseded[0].checked_at, null);
    passing("acceptance-drill-2", "2027-01-10T09:00:00Z");
    const latched = claim();
    assert.equal(latched.status, 78, latched.stderr);
    assert.match(latched.stderr, /the expiry of the superseded path of gen-0 did not pass its checks/);
    const checked = check([23, 24, 25]);
    assert.equal(checked.status, 0, checked.stderr);
    assert.equal(checked.stdout, "superseded path of gen-0: removed 20261223-234942F, 20261223-235340F, 20261225-002103F; 20261225-084015F through 20261225-084015F remain with contiguous WAL\n");
    assert.equal(recorded().superseded[0].checked_at, now);
  } finally {
    for (const dir of [work, custody, superseded]) rmSync(dir, { recursive: true, force: true });
  }
});

test("a superseded path is removed only while the current path covers the window, and confirmed before its record becomes a tombstone", () => {
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-removal-"));
  const custody = custodyRoot([EARLIER_GEN, GEN_1]);
  const roots = [];
  try {
    const claimFile = join(work, "pitr-expiry.json");
    const claimAt = (claimedAt) => writeFileSync(claimFile, serialize(expiryClaim({
      drill_finished_at: "2027-01-10T08:00:00Z", claimed_at: claimedAt, checked_at: claimedAt,
    })));
    writeFileSync(join(work, "pgbackrest.conf"), CONFIG);
    writeFileSync(join(work, "after"), infoFile(boundInfo(["20261225-002103F", "20261225-084015F"])));
    const guard = (root) => tool("removal-guard", "--generation", "gen-0", "--current-after", join(work, "after"),
      "--claim", claimFile, "--config", join(work, "pgbackrest.conf"), "--ca", "false", "--custody-root", custody,
      "--superseded-root", root, "--project", PROJECT, "--now", "2027-01-11T08:01:00Z");
    const record = (root) => JSON.parse(readFileSync(join(root, "gen-0", "path.json"), "utf8"));
    const root = (options) => {
      roots.push(supersededRoot(options));
      return roots.at(-1);
    };

    claimAt(PROBED_AT);
    const live = root();
    const uncovered = guard(live);
    assert.equal(uncovered.status, 78, uncovered.stderr);
    assert.match(uncovered.stderr, /no longer holds a bound backup older than the window; superseded path gen-0 stays/);
    assert.equal(record(live).removal_started_at, null);
    // A removal once begun needs no window: its path may already be half deleted.
    const removing = root({ record: REMOVAL_STARTED });
    assert.equal(guard(removing).status, 0);
    assert.equal(record(removing).removal_started_at, REMOVAL_STARTED.removal_started_at);
    claimAt("2027-01-11T08:00:00Z");
    const covered = guard(live);
    assert.equal(covered.status, 0, covered.stderr);
    assert.equal(record(live).removal_started_at, "2027-01-11T08:01:00Z");

    const check = (stanza, listingText, superseded = live) => {
      writeFileSync(join(work, "removed"), typeof stanza === "string" ? stanza : infoFile(stanza));
      rmSync(join(work, "listing"), { force: true });
      if (listingText !== undefined) writeFileSync(join(work, "listing"), listingText);
      return tool("removal-check", "--generation", "gen-0", "--info", join(work, "removed"), "--listing", join(work, "listing"),
        "--superseded-root", superseded, "--project", PROJECT, "--now", "2027-01-11T08:05:00Z");
    };
    const dataFile = JSON.stringify({ "archive/synveda/17-1/0000000100000000/000000010000000000000019-ab.gz": { type: "file", size: 16512, time: 1 } });
    for (const [label, stanza, listingText] of [
      ["half deleted: info files gone, data left", statusStanza(3, "missing stanza data"), dataFile],
      ["stanza intact", RETAINED_INFO, "{}"],
      ["no listing", statusStanza(3, "missing stanza data"), undefined],
      ["malformed listing", statusStanza(3, "missing stanza data"), "{"],
      ["listing that is no object", statusStanza(3, "missing stanza data"), "[]"],
      ["zero-size object that is no marker", statusStanza(3, "missing stanza data"), JSON.stringify({ "backup/synveda/x": { type: "file", size: 0, time: 1 } })],
    ]) {
      const incomplete = check(stanza, listingText);
      assert.equal(incomplete.status, 74, `${label}: ${incomplete.stderr}`);
      assert.match(incomplete.stderr, /removal of the superseded path of gen-0 is incomplete; the next authorised pitr-expire retries it/);
      assert.equal(record(live).removed_at, null, label);
      assert.ok(existsSync(join(live, "gen-0", "pgbackrest.conf")), label);
    }
    const refusedCredentials = check(statusStanza(99, "HttpError: S3 request failed with 403: Forbidden"), MARKERS_ONLY);
    assert.equal(refusedCredentials.status, 77, refusedCredentials.stderr);
    // The record becomes the tombstone before the configuration goes.
    rmSync(join(live, "gen-0", "pgbackrest.conf"));
    mkdirSync(join(live, "gen-0", "pgbackrest.conf"));
    writeFileSync(join(live, "gen-0", "pgbackrest.conf", "held"), "");
    assert.notEqual(check(statusStanza(3, "missing stanza data"), MARKERS_ONLY).status, 0);
    assert.equal(record(live).removed_at, "2027-01-11T08:05:00Z");

    for (const [code, message, listingText] of [[3, "missing stanza data", MARKERS_ONLY], [1, "missing stanza path", "{}"]]) {
      const path = root({ record: REMOVAL_STARTED });
      const removed = check(statusStanza(code, message), listingText, path);
      assert.equal(removed.status, 0, removed.stderr);
      assert.equal(removed.stdout, "superseded path of gen-0 removed\n");
      assert.deepEqual(readdirSync(join(path, "gen-0")), ["path.json"]);
      assert.equal(supersededState(record(path)), "removed");
    }
  } finally {
    for (const dir of [work, custody, ...roots]) rmSync(dir, { recursive: true, force: true });
  }
});

test("a path due for removal needs no verify, and expiry finishes a tombstone a stop left with its configuration", () => {
  const work = mkdtempSync(join(tmpdir(), "synveda-pitr-removable-"));
  const custody = custodyRoot([EARLIER_KEK_GEN, EARLIER_GEN, GEN_1]);
  const superseded = supersededRoot({ record: REMOVAL_STARTED });
  const tombstone = join(superseded, "gen-00");
  try {
    mkdirSync(tombstone, { mode: 0o700 });
    writeFileSync(join(tombstone, "path.json"), serialize({
      ...JSON.parse(readFileSync(join(superseded, "gen-0", "path.json"), "utf8")), generation: "gen-00", ...REMOVED,
    }), { mode: 0o600 });
    copyFileSync(join(superseded, "gen-0", "pgbackrest.conf"), join(tombstone, "pgbackrest.conf"));
    const drills = join(work, "drills");
    const infos = join(work, "superseded-info");
    for (const directory of [drills, infos]) mkdirSync(directory, { mode: 0o700 });
    writeFileSync(join(drills, "gen-1-acceptance-drill-1.json"), serialize(drill()));
    writeFileSync(join(work, "before"), RETAINED_INFO);
    writeFileSync(join(work, "pgbackrest.conf"), CONFIG);
    const claimed = tool("expiry-claim", "--info", join(work, "before"), "--config", join(work, "pgbackrest.conf"), "--ca", "false",
      "--custody-root", custody, "--superseded-root", superseded, "--project", PROJECT,
      "--now", "2026-12-27T08:00:00Z", "--drill-root", drills, "--claim", join(work, "pitr-expiry.json"),
      "--superseded-info-dir", infos);
    assert.equal(claimed.status, 0, claimed.stderr);
    assert.equal(claimed.stdout.split("\n")[1], "remove:gen-0");
    assert.deepEqual(JSON.parse(readFileSync(join(work, "pitr-expiry.json"), "utf8")).superseded, []);
    assert.deepEqual(readdirSync(tombstone), ["path.json"]);
  } finally {
    for (const dir of [work, custody, superseded]) rmSync(dir, { recursive: true, force: true });
  }
});

/** A copy of pitr-drill.sh beside a lifecycle stub that logs each action. */
function drillHarness() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "synveda-pitr-drill-")));
  const scripts = join(root, "deploy", "compose", "scripts");
  mkdirSync(scripts, { recursive: true });
  copyFileSync(resolve("deploy/compose/scripts/pitr-drill.sh"), join(scripts, "pitr-drill.sh"));
  const stub = (name, body) => {
    writeFileSync(join(scripts, name), `#!/bin/sh\nset -eu\n${body}\n`);
    chmodSync(join(scripts, name), 0o755);
  };
  const target = 'runtime=$(dirname "$0")/../runtime/synveda-development-$SYNVEDA_COMPOSE_PROJECT_SUFFIX';
  stub("generate-secrets.sh", `${target}\nmkdir -p -m 700 "$runtime/secrets"`);
  stub("generate-issuer.sh", ":");
  stub("compose.sh", `${target}
echo "$1\${SYNVEDA_PITR_VERIFY_GENERATION:+ $SYNVEDA_PITR_VERIFY_GENERATION \${SYNVEDA_PITR_VERIFY_CONFIG_FILE##*/}}" >> "$DRILL_CALLS"
# compose.sh refuses any other spelling of an operator path.
case "\${SYNVEDA_PITR_VERIFY_CONFIG_FILE:-}" in *//*) exit 64 ;; esac
case "$1" in
  pitr-restore)
    [ "$DRILL_RESTORE_STATUS" = 0 ] || exit "$DRILL_RESTORE_STATUS"
    printf '{"backup_label":"20261022-181600F"}\\n' > "$runtime/pitr-restored.json"
    ;;
  pitr-verify)
    if [ -n "\${SYNVEDA_PITR_VERIFY_GENERATION:-}" ]; then
      case " \${DRILL_FAILED_SUPERSEDED:-} " in *" $SYNVEDA_PITR_VERIFY_GENERATION "*) exit 78 ;; esac
      exit 0
    fi
    exit "$DRILL_VERIFY_STATUS"
    ;;
esac`);
  const results = join(root, "results");
  const custody = custodyRoot([GEN_1]);
  mkdirSync(results, { mode: 0o700 });
  chmodSync(results, 0o700);
  writeFileSync(join(root, "restore-pgbackrest.conf"), CONFIG);
  const drillWith = (suffix, restoreStatus, verifyStatus, extra = {}) => spawnSync(join(scripts, "pitr-drill.sh"), [], {
    encoding: "utf8",
    env: {
      ...extra,
      PATH: process.env.PATH,
      DRILL_CALLS: join(root, `${suffix}.calls`),
      DRILL_RESTORE_STATUS: String(restoreStatus),
      DRILL_VERIFY_STATUS: String(verifyStatus),
      SYNVEDA_RESTORE_SOURCE_PROJECT: PROJECT,
      SYNVEDA_CUSTODY_GENERATION: "gen-1",
      SYNVEDA_PITR_DRILL_SUFFIX: suffix,
      SYNVEDA_PITR_DRILL_IPV4_POOL: "10.231.47.0/24",
      SYNVEDA_PITR_DRILL_RESULT_ROOT: results,
      SYNVEDA_PITR_DRILL_REPOSITORY_CONFIG: join(root, "restore-pgbackrest.conf"),
      SYNVEDA_RECOVERY_SECRETS_ROOT: custody,
    },
  });
  const record = (suffix) => JSON.parse(readFileSync(join(results, `gen-1-${suffix}.json`), "utf8"));
  const calls = (suffix) => readFileSync(join(root, `${suffix}.calls`), "utf8").trim().split("\n");
  return { root, custody, results, drillWith, record, calls };
}

test("a drill verifies each presented superseded path after a passing restore and records each result", () => {
  const harness = drillHarness();
  const configs = join(harness.root, "superseded");
  mkdirSync(configs, { mode: 0o700 });
  chmodSync(configs, 0o700);
  for (const name of ["gen-0.conf", "gen-x.conf"]) writeFileSync(join(configs, name), CONFIG, { mode: 0o600 });
  // A pair inherited from the operator's shell never reaches the full verify.
  const superseded = {
    SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR: configs, DRILL_FAILED_SUPERSEDED: "gen-x",
    SYNVEDA_PITR_VERIFY_GENERATION: "gen-0", SYNVEDA_PITR_VERIFY_CONFIG_FILE: join(configs, "gen-0.conf"),
  };
  try {
    const passed = harness.drillWith("acceptance-drill-s1", 0, 0, superseded);
    assert.equal(passed.status, 0, passed.stderr);
    assert.match(passed.stderr, /superseded repository path of gen-x failed; expiry on the source waits/);
    assert.deepEqual(harness.calls("acceptance-drill-s1"),
      ["pitr-restore", "pitr-verify", "pitr-verify gen-0 gen-0.conf", "pitr-verify gen-x gen-x.conf", "down", "reset"]);
    const record = validateDrillRecord(harness.record("acceptance-drill-s1"));
    assert.deepEqual(
      [record.format, record.result, record.superseded_verify.map(({ generation, result }) => `${generation}:${result}`)],
      [DRILL_FORMAT, "passed", ["gen-0:passed", "gen-x:failed"]],
    );
    const metrics = readFileSync(join(harness.results, "pitr-drill.prom"), "utf8");
    assert.match(metrics, /^synveda_pitr_drill_superseded_verify_success\{generation="gen-0"\} 1$/m);
    assert.match(metrics, /^synveda_pitr_drill_superseded_verify_success\{generation="gen-x"\} 0$/m);
    assert.match(metrics, /^synveda_pitr_drill_superseded_verify_duration_seconds\{generation="gen-x"\} \d+$/m);

    // A trailing slash on the directory reaches compose.sh as one plain path.
    const slashed = harness.drillWith("acceptance-drill-s3", 0, 0, {
      ...superseded, SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR: `${configs}//`,
    });
    assert.equal(slashed.status, 0, slashed.stderr);
    assert.deepEqual(harness.record("acceptance-drill-s3").superseded_verify.map(({ result }) => result), ["passed", "failed"]);

    const unrestored = harness.drillWith("acceptance-drill-s2", 69, 0, superseded);
    assert.equal(unrestored.status, 69, unrestored.stderr);
    assert.deepEqual(harness.calls("acceptance-drill-s2"), ["pitr-restore", "down", "reset"]);
    assert.deepEqual(harness.record("acceptance-drill-s2").superseded_verify, []);
    assert.doesNotMatch(readFileSync(join(harness.results, "pitr-drill.prom"), "utf8"), /superseded/);

    for (const [index, name] of ["notes.txt", "gen--x.conf", `${"g".repeat(65)}.conf`].entries()) {
      writeFileSync(join(configs, name), "", { mode: 0o600 });
      const refused = harness.drillWith(`acceptance-drill-r${index}`, 0, 0, superseded);
      assert.equal(refused.status, 78, `${name}: ${refused.stderr}`);
      assert.match(refused.stderr, /may hold only <generation>\.conf files/);
      assert.equal(existsSync(join(harness.root, `acceptance-drill-r${index}.calls`)), false);
      rmSync(join(configs, name));
    }
    // 64 configurations of 64-character names keep the record under expiry's 16 KiB read.
    for (let index = 0; index < 63; index += 1) {
      writeFileSync(join(configs, `${String(index).padStart(2, "0")}${"g".repeat(62)}.conf`), CONFIG, { mode: 0o600 });
    }
    rmSync(join(configs, "gen-x.conf"));
    const most = harness.drillWith("acceptance-drill-m1", 0, 0, { ...superseded, DRILL_FAILED_SUPERSEDED: "" });
    assert.equal(most.status, 0, most.stderr);
    assert.equal(harness.record("acceptance-drill-m1").superseded_verify.length, 64);
    assert.ok(statSync(join(harness.results, "gen-1-acceptance-drill-m1.json")).size < 16 * 1024);
    writeFileSync(join(configs, "gen-x.conf"), CONFIG, { mode: 0o600 });
    const tooMany = harness.drillWith("acceptance-drill-m2", 0, 0, superseded);
    assert.equal(tooMany.status, 78, tooMany.stderr);
    assert.match(tooMany.stderr, /holds more than 64 configurations/);
    assert.equal(existsSync(join(harness.root, "acceptance-drill-m2.calls")), false);
  } finally {
    for (const dir of [harness.root, harness.custody]) rmSync(dir, { recursive: true, force: true });
  }
});

test("a drill passes only when the restore and the untimed full verify pass, and its record authorises expiry", () => {
  const harness = drillHarness();
  const stanza = parseInfo(INFO);
  for (const entry of stanza.backup) entry.annotation = { "synveda-generation": "gen-1" };
  writeFileSync(join(harness.root, "info"), infoFile(stanza));
  const infos = join(harness.root, "superseded-info");
  mkdirSync(infos, { mode: 0o700 });
  const claim = () => spawnSync(process.execPath, [
    TOOL, "expiry-claim", "--info", join(harness.root, "info"), "--drill-root", harness.results,
    "--claim", join(harness.root, "pitr-expiry.json"), "--config", join(harness.root, "restore-pgbackrest.conf"),
    "--ca", "false", "--custody-root", harness.custody, "--superseded-root", join(harness.root, "pitr-superseded"),
    "--superseded-info-dir", infos, "--project", PROJECT, "--now", utcSecond(Date.now()),
  ], { encoding: "utf8" });
  try {
    const passed = harness.drillWith("acceptance-drill-t1", 0, 0);
    assert.equal(passed.status, 0, passed.stderr);
    assert.deepEqual(harness.calls("acceptance-drill-t1"), ["pitr-restore", "pitr-verify", "down", "reset"]);
    const record = harness.record("acceptance-drill-t1");
    assert.deepEqual(
      { result: record.result, verify: record.repository_verify, label: record.backup_label, passedAt: record.passed_at },
      { result: "passed", verify: "passed", label: "20261022-181600F", passedAt: record.finished_at },
    );
    assert.ok(Number.isSafeInteger(record.repository_verify_seconds));
    assert.match(readFileSync(join(harness.results, "pitr-drill.prom"), "utf8"), /^synveda_pitr_drill_repository_verify_success 1$/m);
    // The record pitr-drill.sh wrote is the canonical record expiry reads.
    const claimed = claim();
    assert.equal(claimed.status, 0, claimed.stderr);
    assert.match(claimed.stdout, /^synveda-development-acceptance-drill-t1 20261022-181600F /);
    // No expiry ran on that claim, so there is nothing to settle.
    rmSync(join(harness.root, "pitr-expiry.json"));

    // Records are ordered by finished_at, a whole second.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    const corrupt = harness.drillWith("acceptance-drill-t2", 0, 78);
    assert.equal(corrupt.status, 78, corrupt.stderr);
    const failed = harness.record("acceptance-drill-t2");
    assert.deepEqual(
      { result: failed.result, verify: failed.repository_verify, status: failed.exit_status, passedAt: failed.passed_at },
      { result: "failed", verify: "failed", status: 78, passedAt: null },
    );
    assert.match(readFileSync(join(harness.results, "pitr-drill.prom"), "utf8"), /^synveda_pitr_drill_repository_verify_success 0$/m);
    const waiting = claim();
    assert.equal(waiting.status, 75, waiting.stderr);
    assert.match(waiting.stderr, /the newest drill, synveda-development-acceptance-drill-t2, failed/);

    const unrestored = harness.drillWith("acceptance-drill-t3", 69, 0);
    assert.equal(unrestored.status, 69, unrestored.stderr);
    assert.deepEqual(harness.calls("acceptance-drill-t3"), ["pitr-restore", "down", "reset"]);
    const skipped = harness.record("acceptance-drill-t3");
    assert.deepEqual([skipped.repository_verify, skipped.repository_verify_seconds, skipped.backup_label], ["skipped", null, null]);
    assert.doesNotMatch(readFileSync(join(harness.results, "pitr-drill.prom"), "utf8"), /repository_verify/);

    assert.deepEqual(readdirSync(harness.results).filter((name) => name.startsWith(".")), []);
  } finally {
    for (const dir of [harness.root, harness.custody]) rmSync(dir, { recursive: true, force: true });
  }
});
