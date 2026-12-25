import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { parsePgbackrestConfig } from "../deploy/compose/scripts/check-pgbackrest-config.mjs";
import {
  CUSTODY_ENTRIES,
  MARK_FORMAT,
  RESTORED_FORMAT,
  Refused,
  bindingAnnotations,
  bindingFacts,
  bindingMac,
  buildGenerationHeader,
  entryDigest,
  generationName,
  listedSegments,
  newBackup,
  parseInfo,
  parseMetadata,
  plan,
  requireBinding,
  requireContiguous,
  requireCurrentGeneration,
  requireMarkable,
  requireNewGeneration,
  requireStagedConfig,
  requireOwnRepository,
  requireReplayReached,
  requireRepositoryAvailable,
  requireSameRepository,
  requireVerified,
  segment,
  selectBackup,
  serialize,
  validateGenerationHeader,
  validateOpenedEntries,
  walForLsn,
} from "../deploy/compose/scripts/pitr-recovery.mjs";

const TOOL = resolve("deploy/compose/scripts/pitr-recovery.mjs");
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

function refusal(fn, pattern) {
  assert.throws(fn, (error) => error instanceof Refused && pattern.test(error.message));
}

test("repository information keeps a 64-bit system identifier exact", () => {
  assert.equal(parseInfo(INFO).db[0]["system-id"], SYSTEM_ID);
  assert.notEqual(String(JSON.parse(INFO)[0].db[0]["system-id"]), SYSTEM_ID);
});

test("repository failures map to content-free operator diagnostics", () => {
  const stanza = (code, message, stanzaCode = 99) => ({
    name: "synveda", cipher: "aes-256-cbc", status: { code: stanzaCode },
    repo: [{ cipher: "aes-256-cbc", status: { code, message } }],
  });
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
  assert.doesNotThrow(() => requireVerified(VERIFIED, "20261022-181600F"));
  refusal(() => requireVerified(VERIFIED, "20261023-020000F"), /did not validate the backup set/);
  const corrupt = VERIFIED.replace("status: ok", "status: error")
    .replace("total valid WAL: 7\n    missing: 0, checksum invalid: 0, size invalid: 0, other: 0", "total valid WAL: 6\n    missing: 0, checksum invalid: 0, size invalid: 0, other: 1");
  refusal(() => requireVerified(corrupt, "20261022-181600F"), /corrupt or unreadable/);
  refusal(() => requireVerified(VERIFIED.replace("other: 0\n  backup", "other: 1\n  backup"), "20261022-181600F"), /corrupt/);
  refusal(() => requireVerified("", "20261022-181600F"), /corrupt/);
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
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2], GEN_2_ENTRIES, moved), /repository changed after custody generation gen-2 was sealed; seal a new generation/);
  refusal(() => requireCurrentGeneration([], entries(), REPOSITORY), /run pitr-seal first/);
  const twin = generation({ name: "gen-3", ceremonyLsn: "0/9000050" });
  refusal(() => requireCurrentGeneration([GEN_1, GEN_2, twin], entries(), REPOSITORY), /share one ceremony position/);
  assert.doesNotThrow(() => requireNewGeneration([], GEN_1.header));
  assert.doesNotThrow(() => requireNewGeneration([GEN_1], GEN_2.header));
  const unchanged = generation({ name: "gen-2", ceremonyLsn: "0/9000050" }).header;
  refusal(() => requireNewGeneration([GEN_1], unchanged), /entries and repository are unchanged since custody generation gen-1/);
  assert.doesNotThrow(() => requireNewGeneration([GEN_1], { ...unchanged, repository: moved }));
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
  assert.equal(newBackup(parseInfo(infoText([B1, B2])), "0/5000000").label, B2.label);
  refusal(() => newBackup(parseInfo(infoText([B1])), "0/5000000"), /could not be identified/);
  refusal(() => newBackup(parseInfo(infoText([B1, B2, B3])), "0/5000000"), /could not be identified/);
  refusal(() => newBackup(parseInfo(infoText([B1, B3])), "0/7000000"), /could not be identified/);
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

test("a restored project keeps its marker across the custody format change", () => {
  const repository = { endpoint: "s3.example.test", bucket: "recovery-bucket", path: "/synveda/source" };
  const own = parsePgbackrestConfig(CONFIG.replace("repo1-path=/synveda/source", "repo1-path=/synveda/target"), false);
  const v1 = {
    format: "synveda-pitr-restored-v1", source_project: PROJECT, backup_id: "gen-1", repository,
    restored_at: "2026-10-22T18:30:00Z",
  };
  const v2 = {
    format: RESTORED_FORMAT, source_project: PROJECT, generation: "gen-1", backup_label: B1.label, repository,
    restored_at: "2026-10-22T18:30:00Z",
  };
  for (const marker of [v1, v2]) {
    assert.doesNotThrow(() => requireOwnRepository(marker, own));
    refusal(() => requireOwnRepository(marker, OPTIONS), /give it its own repository path/);
  }
  refusal(() => requireOwnRepository({ ...v2, format: "synveda-pitr-restored-v9" }, own), /restore marker format was refused/);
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
