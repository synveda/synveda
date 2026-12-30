#!/usr/bin/env node
// Bind, plan and refuse PITR recovery sets without printing secrets.
// pgBackRest verifies files it finds; it does not report a missing WAL
// segment or fail its exit status for a corrupt one, so coverage is proven
// here from the repository listing before any restore writes target state.
import { createHash, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import {
  closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PGBACKREST_CONFIG_LIMIT, REPOSITORY_PATH, readPgbackrestConfig } from "./check-pgbackrest-config.mjs";

export const HEADER_FORMAT = "synveda-pitr-custody-v2";
const ENTRY_DIGEST_LABEL = "synveda pitr custody entries v1";
const BINDING_MAC_LABEL = "synveda pitr backup binding v1";
const BINDING_FACTS = Object.freeze([
  "generation",
  "product_image",
  "postgres_image",
  "server_version_num",
  "pgvector",
  "schema_head",
  "migration_ledger_sha256",
  "deployment_key_generations",
  "tenant_key_generations",
]);
export const MARK_FORMAT = "synveda-pitr-mark-v1";
export const CUSTODY_ENTRIES = Object.freeze([
  "keycloak_convergence_admin_password",
  "keycloak_database_password",
  "pgbackrest_cipher_pass",
  "postgres_owner_password",
  "synveda_gateway_database_url",
  "synveda_gateway_password",
  "synveda_kms_key",
  "synveda_kms_key_ref",
  "synveda_migrator_database_url",
  "synveda_migrator_password",
  "synveda_worker_database_url",
  "synveda_worker_password",
]);
const SECRET_SOURCES = CUSTODY_ENTRIES.filter((name) => name !== "pgbackrest_cipher_pass");
const PROJECT = /^synveda-(development|reference)(-acceptance-[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?)?$/;
const IDENTIFIER = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const TENANT = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const IMAGE = /^[A-Za-z0-9_./:@+-]{1,512}$/;
const WAL = /^[0-9A-F]{24}$/;
const LSN = /^[0-9A-F]{1,8}\/[0-9A-F]{1,8}$/;
const LABEL = /^\d{8}-\d{6}F$/;
const UTC_SECOND = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const KEK_REF = /^local:[A-Za-z0-9._:-]{1,250}$/;
const CUSTODIAN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const KEK = /^[0-9a-f]{64}\n?$/;
const MAC_ANNOTATION = "synveda-binding-mac";
const BINDING_REFUSED = "backup binding failed its check; the repository's backup records changed after the backup was bound";
const SEGMENTS_PER_ID = 0x100;
const MAX_LISTING_BYTES = 64 * 1024 * 1024;
const MAX_SEGMENTS = 500_000;

export class Refused extends Error {
  constructor(message, status = 78) {
    super(message);
    this.status = status;
  }
}

const refuse = (message, status) => {
  throw new Refused(message, status);
};

function exactKeys(value, keys, label) {
  if (
    value === null || Array.isArray(value) || typeof value !== "object" ||
    JSON.stringify(Object.keys(value)) !== JSON.stringify(keys)
  ) refuse(`${label} shape was refused`);
}

export function lsnValue(lsn) {
  if (typeof lsn !== "string" || !LSN.test(lsn)) refuse("LSN was refused");
  const [high, low] = lsn.split("/");
  return (BigInt(`0x${high}`) << 32n) | BigInt(`0x${low}`);
}

/** The global segment number of a 16 MiB WAL file name and its timeline. */
export function segment(name) {
  if (typeof name !== "string" || !WAL.test(name)) refuse("WAL segment name was refused");
  const low = Number.parseInt(name.slice(16), 16);
  if (low >= SEGMENTS_PER_ID) refuse("WAL segment name was refused");
  return {
    timeline: name.slice(0, 8),
    number: Number.parseInt(name.slice(8, 16), 16) * SEGMENTS_PER_ID + low,
  };
}

export function walForLsn(timeline, lsn) {
  const value = lsnValue(lsn);
  const number = Number(value >> 24n);
  const high = Math.floor(number / SEGMENTS_PER_ID).toString(16).toUpperCase().padStart(8, "0");
  const low = (number % SEGMENTS_PER_ID).toString(16).toUpperCase().padStart(8, "0");
  return `${timeline}${high}${low}`;
}

/** Parses pgBackRest info JSON, keeping system-id exact beyond 2^53. */
export function parseInfo(text) {
  if (typeof text !== "string" || text.length > 4 * 1024 * 1024) refuse("repository information was refused");
  let value;
  try {
    // A wrong passphrase makes pgBackRest embed decrypted garbage, including
    // raw control bytes, in its status message. Those bytes are never echoed.
    const sanitized = text.replace(/[\u0000-\u001f\u007f]/g, " ");
    value = JSON.parse(sanitized, function reviver(key, parsed, context) {
      if (key === "system-id") {
        if (!context || !/^\d{10,24}$/.test(context.source ?? "")) refuse("repository system identifier was refused");
        return context.source;
      }
      return parsed;
    });
  } catch (error) {
    if (error instanceof Refused) throw error;
    refuse("repository information was not valid JSON");
  }
  if (!Array.isArray(value) || value.length !== 1 || value[0]?.name !== "synveda") {
    refuse("repository information did not contain exactly the synveda stanza");
  }
  return value[0];
}

/** Maps a stanza's repository status to one content-free diagnostic. */
/** Refuses a repository that is unavailable or holds another cluster's backups. */
function requireSameCluster(info, systemIdentifier) {
  requireRepositoryAvailable(info);
  if (selectedDatabase(info)["system-id"] !== systemIdentifier) refuse("repository belongs to another PostgreSQL cluster");
}

// pgBackRest stanza status 2: the repository opened but holds no valid backup.
const holdsNoValidBackup = (stanza) => stanza.repo?.[0]?.status?.code === 0 && stanza.status?.code === 2;

/** The one repository's status in pgBackRest info, and its message. */
function repositoryStatus(stanza) {
  const repo = Array.isArray(stanza.repo) && stanza.repo.length === 1 ? stanza.repo[0] : undefined;
  return { repo, code: repo?.status?.code, message: typeof repo?.status?.message === "string" ? repo.status.message : "" };
}
const credentialsRefused = (message) => /\b40[13]\b/.test(message);
const certificateUntrusted = (message) => /CryptoError/.test(message) && /certificate/.test(message);
const metadataUnopened = (message) => /unable to load info file/.test(message);

// The object store refused the run itself, whatever the repository holds.
function refuseStoreAccess(message) {
  if (credentialsRefused(message)) {
    refuse("repository credentials were refused; renew the expired or revoked object-store credential", 77);
  }
  if (certificateUntrusted(message)) {
    refuse("repository TLS certificate was not trusted; supply the private CA that issued it", 77);
  }
}

export function requireRepositoryAvailable(stanza) {
  const { repo, message } = repositoryStatus(stanza);
  if (repo?.status?.code === 0 && stanza.status?.code === 0) {
    if (repo.cipher !== "aes-256-cbc" || stanza.cipher !== "aes-256-cbc") {
      refuse("repository is not encrypted with the required cipher");
    }
    return;
  }
  refuseStoreAccess(message);
  if (metadataUnopened(message)) {
    refuse("repository metadata did not open; the cipher passphrase is wrong or this is not the recorded repository", 77);
  }
  // pgBackRest stanza status codes: 1/3 missing stanza, 2 no valid backup.
  switch (repo?.status?.code === 0 ? stanza.status?.code : undefined) {
    case 1:
    case 3:
      refuse("repository path holds no synveda stanza; check the bucket and repository path");
      break;
    case 2:
      refuse("repository holds no valid backup for the synveda stanza");
      break;
    default:
      refuse("repository is unavailable or reported an error", 69);
  }
}

function selectedDatabase(stanza) {
  if (!Array.isArray(stanza.db) || stanza.db.length < 1) refuse("repository database history was refused");
  return stanza.db[stanza.db.length - 1];
}

function summarize(backup) {
  if (!LABEL.test(backup.label ?? "")) refuse("backup label was refused");
  segment(backup.archive?.start);
  segment(backup.archive?.stop);
  lsnValue(backup.lsn?.start);
  lsnValue(backup.lsn?.stop);
  return {
    label: backup.label,
    start_wal: backup.archive.start,
    stop_wal: backup.archive.stop,
    start_lsn: backup.lsn.start,
    stop_lsn: backup.lsn.stop,
  };
}

function fullBackups(stanza) {
  return (Array.isArray(stanza.backup) ? stanza.backup : [])
    .filter((entry) => entry?.type === "full" && entry.error === false);
}

function archiveRange(stanza) {
  const archives = Array.isArray(stanza.archive) ? stanza.archive : [];
  if (archives.length !== 1 || !/^\d{2}-\d{1,4}$/.test(archives[0]?.id ?? "")) {
    refuse("repository must hold exactly one archive history for this generation");
  }
  segment(archives[0].min);
  segment(archives[0].max);
  return { id: archives[0].id, min: archives[0].min, max: archives[0].max };
}

/** Archived segment names from `repo-ls --recurse --output=json`. */
export function listedSegments(text) {
  if (typeof text !== "string" || text.length > MAX_LISTING_BYTES) refuse("WAL listing was refused");
  let listing;
  try {
    listing = JSON.parse(text);
  } catch {
    refuse("WAL listing was not valid JSON");
  }
  if (listing === null || typeof listing !== "object" || Array.isArray(listing)) refuse("WAL listing was refused");
  const names = new Set();
  for (const [path, entry] of Object.entries(listing)) {
    if (names.size > MAX_SEGMENTS) refuse("WAL listing exceeded its bound");
    const match = /^(?:[0-9A-F]{16}\/)?([0-9A-F]{24})-[0-9a-f]{40}(?:\.gz|\.zst|\.lz4|\.bz2)?$/.exec(path);
    if (!match || entry?.type !== "file") continue;
    if (!Number.isSafeInteger(entry.size) || entry.size <= 0) refuse("an archived WAL segment is empty");
    names.add(match[1]);
  }
  return names;
}

/** Requires every segment from `first` through `last` on one timeline. */
export function requireContiguous(names, first, last, missingStatus = 78) {
  const start = segment(first);
  const end = segment(last);
  if (start.timeline !== end.timeline) refuse("recovery target is on another WAL timeline");
  if (end.number < start.number) refuse("recovery target precedes the base backup");
  if (end.number - start.number > MAX_SEGMENTS) refuse("recovery range exceeded its bound");
  for (let number = start.number; number <= end.number; number += 1) {
    const high = Math.floor(number / SEGMENTS_PER_ID).toString(16).toUpperCase().padStart(8, "0");
    const low = (number % SEGMENTS_PER_ID).toString(16).toUpperCase().padStart(8, "0");
    if (!names.has(`${start.timeline}${high}${low}`)) {
      refuse(`archived WAL is incomplete: segment ${start.timeline}${high}${low} is missing`, missingStatus);
    }
  }
}

/**
 * Requires the text verify report to be clean and to validate every named
 * backup; its exit status is not enough.
 */
export function requireVerified(text, labels) {
  if (typeof text !== "string" || text.length > 1024 * 1024) refuse("repository verification report was refused");
  const corrupt = "repository verification found corrupt or unreadable backup material";
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines[0] !== "stanza: synveda" || lines[1] !== "status: ok") refuse(corrupt);
  const counters = lines.filter((line) => line.startsWith("missing:"));
  if (counters.length < 2 || counters.some((line) => line !== "missing: 0, checksum invalid: 0, size invalid: 0, other: 0")) {
    refuse(corrupt);
  }
  const statuses = new Map(lines.flatMap((line) => {
    const match = /^backup: (\S+), status: ([^,]+),/.exec(line);
    return match ? [[match[1], match[2]]] : [];
  }));
  if ([...statuses.values()].some((status) => status !== "valid")) refuse(corrupt);
  if (labels.length === 0 || labels.some((label) => !statuses.has(label))) {
    refuse("repository verification did not validate the backup set");
  }
}

/** A full-repository verify report: every full backup `info` lists, and the archive, are valid. */
export function requireRepositoryVerified(info, text) {
  requireRepositoryAvailable(info);
  const labels = fullBackups(info).map((entry) => entry.label);
  requireVerified(text, labels);
  return labels;
}

function repositoryLocator(options, caPresent) {
  return {
    type: "s3",
    endpoint: options.get("repo1-s3-endpoint"),
    bucket: options.get("repo1-s3-bucket"),
    region: options.get("repo1-s3-region"),
    path: options.get("repo1-path"),
    uri_style: options.get("repo1-s3-uri-style") ?? "host",
    port: options.has("repo1-storage-port") ? Number(options.get("repo1-storage-port")) : 443,
    private_ca: caPresent,
    cipher: "aes-256-cbc",
  };
}

/** Parses one `key=value` metadata line per field from the source cluster. */
export function parseMetadata(text) {
  const fields = new Map();
  for (const line of String(text).split("\n")) {
    if (line === "") continue;
    const equal = line.indexOf("=");
    if (equal <= 0 || fields.has(line.slice(0, equal))) refuse("cluster metadata was refused");
    fields.set(line.slice(0, equal), line.slice(equal + 1));
  }
  const number = (name, min, max) => {
    const value = Number(fields.get(name));
    if (!/^\d{1,10}$/.test(fields.get(name) ?? "") || value < min || value > max) refuse(`cluster ${name} was refused`);
    return value;
  };
  const kekRefs = (fields.get("kek_refs") ?? "").split(",").filter(Boolean);
  if (kekRefs.length < 1 || kekRefs.length > 16 || kekRefs.some((ref) => !KEK_REF.test(ref))) {
    refuse("cluster KEK references were refused");
  }
  if (fields.get("wal_segment_size") !== "16MB") refuse("only 16 MiB WAL segments are supported");
  if (fields.get("databases") !== "keycloak,synveda") refuse("cluster must hold the synveda and keycloak databases");
  if (!/^\d+\.\d+\.\d+$/.test(fields.get("pgvector") ?? "")) refuse("cluster pgvector version was refused");
  if (!/^[0-9a-f]{64}$/.test(fields.get("migration_ledger_sha256") ?? "")) refuse("cluster migration ledger was refused");
  if (!/^\d{10,24}$/.test(fields.get("system_identifier") ?? "")) refuse("cluster system identifier was refused");
  if (fields.size !== 10) refuse("cluster metadata was refused");
  return {
    system_identifier: fields.get("system_identifier"),
    server_version_num: number("server_version_num", 170000, 179999),
    wal_segment_size: "16MB",
    pgvector: fields.get("pgvector"),
    schema_head: number("schema_head", 1, 9999),
    migration_ledger_sha256: fields.get("migration_ledger_sha256"),
    databases: ["keycloak", "synveda"],
    kek_refs: kekRefs,
    deployment_key_generations: number("deployment_key_generations", 0, 1024),
    tenant_key_generations: number("tenant_key_generations", 1, 10_000_000),
  };
}

function requireGenerationName(project, generation) {
  if (!PROJECT.test(project ?? "")) refuse("source project was refused", 64);
  if (!IDENTIFIER.test(generation ?? "") || generation.includes("--")) {
    refuse("custody generation name was refused", 64);
  }
}

function identity(values) {
  requireGenerationName(values.project, values.generation);
  if (!TENANT.test(values.tenantId ?? "")) refuse("tenant UUIDv7 was refused", 64);
}

function lengthPrefixed(parts) {
  return Buffer.concat(parts.flatMap((part) => {
    const bytes = Buffer.from(part, "utf8");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    return [length, bytes];
  }));
}

/** A key derived from the KEK for one recovery purpose only. */
function purposeKey(kek, label) {
  if (typeof kek !== "string" || !KEK.test(kek)) refuse("KEK was refused");
  return Buffer.from(hkdfSync("sha256", Buffer.from(kek.slice(0, 64), "hex"), Buffer.alloc(0), label, 32));
}

/** Keyed digest of the escrowed entries; any changed entry changes it. */
export function entryDigest(entries) {
  exactKeys(entries, CUSTODY_ENTRIES, "custody entry set");
  return createHmac("sha256", purposeKey(entries.synveda_kms_key, ENTRY_DIGEST_LABEL))
    .update(lengthPrefixed(CUSTODY_ENTRIES.flatMap((name) => [name, entries[name]])))
    .digest("hex");
}

const cipherPassEntry = (options) => `${options.get("repo1-cipher-pass")}\n`;

/** The escrowed entries as the project holds them now, in custody order. */
function currentEntries(secretDirectory, options) {
  const values = Object.fromEntries(SECRET_SOURCES.map((name) => [name, privateEntry(secretDirectory, name)]));
  values.pgbackrest_cipher_pass = cipherPassEntry(options);
  return Object.fromEntries(CUSTODY_ENTRIES.map((name) => [name, values[name]]));
}

function requireEscrowedKekRef(metadata, entries) {
  if (metadata.kek_refs.length !== 1 || metadata.kek_refs[0] !== entries.synveda_kms_key_ref.trim()) {
    refuse("the database must name exactly the escrowed KEK reference; complete KEK replacement before sealing");
  }
}

/** Builds the identifiers-only header of a custody generation. */
export function buildGenerationHeader({ info, metadata, options, caPresent, values, createdAt, ceremonyLsn, entries }) {
  identity(values);
  if (!CUSTODIAN.test(values.custodian ?? "")) refuse("custodian identifier was refused", 64);
  if (!UTC_SECOND.test(createdAt)) refuse("creation time was refused");
  lsnValue(ceremonyLsn);
  requireSameCluster(info, metadata.system_identifier);
  if (selectedDatabase(info).version !== String(Math.floor(metadata.server_version_num / 10000))) {
    refuse("repository and cluster PostgreSQL majors differ");
  }
  requireEscrowedKekRef(metadata, entries);
  return {
    format: HEADER_FORMAT,
    generation: values.generation,
    source_project: values.project,
    tenant_id: values.tenantId,
    custodian: values.custodian,
    created_at: createdAt,
    repository: repositoryLocator(options, caPresent),
    stanza: "synveda",
    ceremony_lsn: ceremonyLsn,
    database: {
      system_identifier: metadata.system_identifier,
      wal_segment_size: metadata.wal_segment_size,
      databases: metadata.databases,
      kek_refs: metadata.kek_refs,
    },
    entries: [...CUSTODY_ENTRIES],
    entry_digest: entryDigest(entries),
  };
}

export function serialize(value) {
  return `${JSON.stringify(value)}\n`;
}

/** The generation's name: the SHA-256 of its serialized header, as sealed. */
export function generationName(header) {
  return createHash("sha256").update(serialize(header)).digest("hex");
}

const HEADER_KEYS = [
  "format", "generation", "source_project", "tenant_id", "custodian", "created_at",
  "repository", "stanza", "ceremony_lsn", "database", "entries", "entry_digest",
];

/** Validates a generation header, and its owner when one is expected. */
export function validateGenerationHeader(header, expected = {}) {
  exactKeys(header, HEADER_KEYS, "custody header");
  if (header.format !== HEADER_FORMAT || header.stanza !== "synveda") refuse("custody header format was refused");
  identity({ project: header.source_project, generation: header.generation, tenantId: header.tenant_id });
  if (!CUSTODIAN.test(header.custodian) || !UTC_SECOND.test(header.created_at)) refuse("custody header was refused");
  lsnValue(header.ceremony_lsn);
  exactKeys(header.database, ["system_identifier", "wal_segment_size", "databases", "kek_refs"], "custody database");
  const { kek_refs: kekRefs } = header.database;
  if (
    !/^\d{10,24}$/.test(header.database.system_identifier) || header.database.wal_segment_size !== "16MB" ||
    JSON.stringify(header.database.databases) !== JSON.stringify(["keycloak", "synveda"]) ||
    !Array.isArray(kekRefs) || kekRefs.length !== 1 || !KEK_REF.test(kekRefs[0])
  ) refuse("custody database identity was refused");
  if (JSON.stringify(header.entries) !== JSON.stringify(CUSTODY_ENTRIES)) refuse("custody entry set was refused");
  if (!HEX64.test(header.entry_digest)) refuse("custody entry digest was refused");
  if (expected.project !== undefined && header.source_project !== expected.project) {
    refuse("custody generation belongs to another source project");
  }
  if (expected.tenantId !== undefined && header.tenant_id !== expected.tenantId) {
    refuse("custody generation belongs to another bootstrap tenant");
  }
  if (expected.generation !== undefined && header.generation !== expected.generation) {
    refuse("custody generation header names another generation");
  }
  return header;
}

/** The newest sealed generation: the one whose ceremony began last. */
function newestGeneration(generations) {
  if (generations.length === 0) refuse("no custody generation is sealed for this project; run pitr-seal first");
  const ordered = [...generations].sort((left, right) => {
    const difference = lsnValue(left.header.ceremony_lsn) - lsnValue(right.header.ceremony_lsn);
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  });
  const newest = ordered[ordered.length - 1];
  if (ordered.length > 1 && ordered[ordered.length - 2].header.ceremony_lsn === newest.header.ceremony_lsn) {
    refuse("two custody generations share one ceremony position");
  }
  return newest;
}

// Locators sealed before a path had one spelling may end in a slash, which
// pgBackRest drops, so comparisons read each path in its canonical spelling.
const canonicalPath = (path) => `/${path.split("/").filter((segment) => segment !== "").join("/")}`;

// Trust is local to each host: the same repository may be reached through a
// different verified CA path.
const locatorKey = ({ private_ca: _ca, ...locator }) =>
  JSON.stringify({ ...locator, path: canonicalPath(locator.path) });
const sameRepository = (left, right) => locatorKey(left) === locatorKey(right);

/** The storage a repository locator names, without how a host reaches it. */
const storageOf = ({ endpoint, bucket, path }) => ({ endpoint, bucket, path });
const storageKey = (storage) => JSON.stringify([storage.endpoint, storage.bucket, canonicalPath(storage.path)]);

// What chooses the objects a locator reads; region, URI style and credentials
// do not. Overlap checks ignore the port, so a port move also needs a new path.
const addressKey = (locator) => JSON.stringify([storageKey(locator), locator.port]);

function sameStorage(left, right) {
  return storageKey(left) === storageKey(right);
}

const holdsPath = (outer, inner) => inner === outer || inner.startsWith(`${outer}/`);

/** Whether two repositories share an endpoint and bucket and one path holds the other. */
export function overlappingStorage(left, right) {
  const [leftPath, rightPath] = [canonicalPath(left.path), canonicalPath(right.path)];
  return left.endpoint === right.endpoint && left.bucket === right.bucket &&
    (holdsPath(leftPath, rightPath) || holdsPath(rightPath, leftPath));
}

function validateStorage(storage, label) {
  exactKeys(storage, ["endpoint", "bucket", "path"], label);
  if (
    typeof storage.endpoint !== "string" || storage.endpoint === "" ||
    typeof storage.bucket !== "string" || storage.bucket === "" ||
    typeof storage.path !== "string" || !storage.path.startsWith("/") || storage.path.length > 129 ||
    !REPOSITORY_PATH.test(canonicalPath(storage.path))
  ) refuse(`${label} was refused`);
}

const distinctStorages = (storages) =>
  [...new Map(storages.map(storageOf).map((storage) => [storageKey(storage), storage])).values()];

/** Requires the project's repository to match the newest sealed generation's. */
// Only a seal ceremony moves the repository to other objects.
function requireSameAddress(newest, repository) {
  if (addressKey(repository) !== addressKey(newest.header.repository)) {
    refuse(`the repository endpoint, port, bucket or path changed after custody generation ${newest.header.generation}; restore that configuration and move the repository with SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE`);
  }
}

export function requireCurrentRepository(generations, repository) {
  const newest = newestGeneration(generations);
  requireSameAddress(newest, repository);
  if (!sameRepository(repository, newest.header.repository)) {
    refuse(`the repository changed after custody generation ${newest.header.generation} was sealed; seal a new generation with pitr-seal`);
  }
  return newest;
}

/** Requires the project's entries and repository to match the newest sealed generation. */
export function requireCurrentGeneration(generations, entries, repository) {
  const newest = newestGeneration(generations);
  if (entryDigest(entries) !== newest.header.entry_digest) {
    refuse(`escrowed entries changed after custody generation ${newest.header.generation} was sealed; seal a new generation with pitr-seal`);
  }
  return requireCurrentRepository(generations, repository);
}

/** Refuses a seal that would not start a newer generation with changed entries or repository. */
export function requireNewGeneration(generations, { generation, entry_digest: digest, repository, ceremony_lsn: ceremonyLsn }) {
  if (generations.some((other) => other.header.generation === generation)) {
    refuse("custody generation name already exists; generations are never overwritten", 73);
  }
  const nested = generations.find((other) =>
    overlappingStorage(other.header.repository, repository) && !sameStorage(other.header.repository, repository));
  if (nested) {
    refuse(`repository path ${repository.path} overlaps ${nested.header.repository.path} of custody generation ${nested.header.generation}; give each repository its own path`);
  }
  if (generations.length === 0) return;
  const newest = newestGeneration(generations);
  if (newest.header.entry_digest === digest && sameRepository(repository, newest.header.repository)) {
    refuse(`escrowed entries and repository are unchanged since custody generation ${newest.header.generation}; a new generation is sealed only when one changes`);
  }
  if (ceremonyLsn !== undefined && lsnValue(ceremonyLsn) <= lsnValue(newest.header.ceremony_lsn)) {
    refuse("ceremony position precedes the newest custody generation");
  }
}

/**
 * The entries a KEK ceremony seals: the installed ones with the replacement
 * pair. The newest generation must have escrowed the KEK being retired, so
 * every earlier point keeps a generation that opens it.
 */
export function requireKekReplacement({ generations, entries, repository, replacement }) {
  if (generations.length === 0) refuse("seal a generation for the installed KEK before a ceremony replaces it");
  requireCurrentGeneration(generations, entries, repository);
  if (Object.keys(replacement).some((name) => replacement[name] === entries[name])) {
    refuse("the replacement KEK and its reference must both differ from the installed ones");
  }
  return { ...entries, ...replacement };
}

/**
 * The repository a ceremony moves to: a replacement on storage no generation
 * has used, so the superseded path keeps every earlier generation's backups.
 */
function requireRepositoryReplacement({ generations, entries, repository, replacementConfig }) {
  if (generations.length === 0) refuse("seal a generation for the installed repository before a ceremony moves it");
  requireCurrentGeneration(generations, entries, repository);
  const used = generations.find((other) => overlappingStorage(other.header.repository, replacementConfig.repository));
  if (used) {
    refuse(`the replacement repository path ${replacementConfig.repository.path} overlaps ${used.header.repository.path} of custody generation ${used.header.generation}; give the replacement a new path`);
  }
  return replacementConfig.repository;
}

/** The entries and repository a seal records, refusing before any writer stops. */
export function requireSealable({ generations, entries, repository, systemIdentifier, replacement, replacementConfig }) {
  if (generations.length > 0) {
    const newest = newestGeneration(generations);
    if (systemIdentifier !== newest.header.database.system_identifier) {
      refuse(`this cluster is not the one custody generation ${newest.header.generation} sealed; after a reset, seal into a new custody root and repository path`);
    }
    if (!replacementConfig) requireSameAddress(newest, repository);
  }
  const sealed = replacement ? requireKekReplacement({ generations, entries, repository, replacement }) : entries;
  if (!replacementConfig) return { entries: sealed, repository };
  return {
    entries: { ...sealed, pgbackrest_cipher_pass: cipherPassEntry(replacementConfig.options) },
    repository: requireRepositoryReplacement({ generations, entries, repository, replacementConfig }),
  };
}

export const CEREMONY_FORMAT = "synveda-pitr-ceremony-v2";
const CEREMONY_KEYS = [
  "format", "source_project", "generation", "ceremony_lsn", "replacement_kek_ref", "replacement_kek_sha256",
  "replacement_config_sha256", "postgres_image", "product_image", "custodian", "custody_root",
  "superseded_config_sha256", "opened_at",
];
const MOVE_KEYS = ["replacement_config_sha256", "superseded_config_sha256"];
const CEREMONY_V1_KEYS = CEREMONY_KEYS.filter((key) => !MOVE_KEYS.includes(key));
const ABSOLUTE_PATH = /^\/[^\n\0]*$/;

// The record names the replacement by reference and digest, never by key.
const replacementKekRef = (replacement) => replacement?.synveda_kms_key_ref.trim() ?? null;
const replacementKekDigest = (replacement) =>
  replacement ? createHash("sha256").update(replacement.synveda_kms_key.trim()).digest("hex") : null;

/**
 * The record of a ceremony between its writer stop and its bound backup; a
 * record opened before repositories moved reads as moving none.
 */
export function validateCeremonyRecord(stored) {
  let record = stored;
  if (stored?.format === "synveda-pitr-ceremony-v1") {
    exactKeys(stored, CEREMONY_V1_KEYS, "ceremony record");
    record = Object.fromEntries(CEREMONY_KEYS.map((key) => [key, stored[key] ?? null]));
    record.format = CEREMONY_FORMAT;
  }
  exactKeys(record, CEREMONY_KEYS, "ceremony record");
  requireGenerationName(record.source_project, record.generation);
  lsnValue(record.ceremony_lsn);
  const replacing = record.replacement_kek_ref !== null;
  const moving = record.replacement_config_sha256 !== null;
  if (
    record.format !== CEREMONY_FORMAT || !isUtcSecond(record.opened_at) ||
    !(replacing ? KEK_REF.test(record.replacement_kek_ref) && HEX64.test(record.replacement_kek_sha256 ?? "")
      : record.replacement_kek_sha256 === null) ||
    !(moving ? HEX64.test(record.replacement_config_sha256) && HEX64.test(record.superseded_config_sha256 ?? "")
      : record.superseded_config_sha256 === null) ||
    !IMAGE.test(record.postgres_image ?? "") || !IMAGE.test(record.product_image ?? "") ||
    !CUSTODIAN.test(record.custodian ?? "") || !ABSOLUTE_PATH.test(record.custody_root ?? "")
  ) refuse("ceremony record was refused");
  return record;
}

// Inputs a rerun consumes again, by record key, planner argument and the
// operator's variable.
const CEREMONY_INPUTS = {
  postgres_image: { argument: "postgres-image", variable: "SYNVEDA_POSTGRES_IMAGE" },
  product_image: { argument: "product-image", variable: "SYNVEDA_PRODUCT_IMAGE" },
  custodian: { argument: "custodian", variable: "SYNVEDA_RECOVERY_CUSTODIAN" },
  custody_root: { argument: "custody-root", variable: "SYNVEDA_RECOVERY_SECRETS_ROOT" },
};
const CEREMONY_INPUT_ARGUMENTS = Object.values(CEREMONY_INPUTS).map(({ argument }) => argument);

/**
 * What a ceremony consumed when it opened, from its arguments and replacement
 * pair; a rerun must present the same.
 */
export function ceremonyInputs(values, replacement, replacementConfig) {
  return {
    replacement_kek_ref: replacementKekRef(replacement),
    replacement_kek_sha256: replacementKekDigest(replacement),
    replacement_config_sha256: replacementConfig?.sha256 ?? null,
    ...Object.fromEntries(Object.entries(CEREMONY_INPUTS).map(([key, { argument }]) => [key, values[argument]])),
  };
}

/**
 * Returns the open ceremony's position once a rerun names its generation and
 * presents the inputs it opened with; a published generation must be the one
 * it sealed. A ceremony that moves the repository is at `switch` until the
 * replacement configuration is installed, then at `switched`.
 */
export function requireCeremonyResume(stored, {
  project, generation, generations, entries, replacement, replacementConfig, installedConfigSha256, opened,
}) {
  const record = validateCeremonyRecord(stored);
  const inputs = ceremonyInputs(opened, replacement, replacementConfig);
  if (record.source_project !== project) refuse("the open ceremony belongs to another source project");
  if (record.generation !== generation) {
    refuse(`the open ceremony seals custody generation ${record.generation}; rerun pitr-seal with that generation to finish it`, 64);
  }
  if (
    record.replacement_kek_ref !== inputs.replacement_kek_ref ||
    record.replacement_kek_sha256 !== inputs.replacement_kek_sha256
  ) {
    refuse(record.replacement_kek_ref === null
      ? "the open ceremony replaces no KEK; rerun it without a replacement KEK"
      : "the open ceremony replaces the KEK; rerun it with the same replacement KEK and reference", 64);
  }
  if (record.replacement_config_sha256 !== inputs.replacement_config_sha256) {
    refuse(record.replacement_config_sha256 === null
      ? "the open ceremony moves no repository; rerun it without a replacement repository configuration"
      : "the open ceremony moves the repository; rerun it with the same replacement repository configuration", 64);
  }
  for (const [key, { variable }] of Object.entries(CEREMONY_INPUTS)) {
    if (record[key] !== inputs[key]) {
      refuse(`the open ceremony was opened with another ${variable}; rerun it with ${variable}=${record[key]}`, 64);
    }
  }
  if (
    replacement && entries.synveda_kms_key_ref === replacement.synveda_kms_key_ref &&
    entries.synveda_kms_key !== replacement.synveda_kms_key
  ) refuse("the installed KEK reference names the replacement but the installed KEK differs from it");
  const sealed = generations.find((other) => other.header.generation === generation);
  if (sealed && sealed.header.ceremony_lsn !== record.ceremony_lsn) {
    refuse(`custody generation ${generation} was sealed by another ceremony`);
  }
  let phase = "none";
  if (record.replacement_config_sha256 !== null) {
    if (installedConfigSha256 === record.superseded_config_sha256) phase = "switch";
    else if (installedConfigSha256 === record.replacement_config_sha256) phase = "switched";
    else refuse("the installed repository configuration is neither the one the open ceremony replaces nor its replacement");
  }
  return { ceremonyLsn: record.ceremony_lsn, phase };
}

/** The facts a backup's binding records, all as non-empty strings. */
export function bindingFacts({ generation, metadata, productImage, postgresImage }) {
  if (!HEX64.test(generation ?? "")) refuse("custody generation name was refused");
  if (!IMAGE.test(productImage ?? "") || !IMAGE.test(postgresImage ?? "")) refuse("image reference was refused", 64);
  return {
    generation,
    product_image: productImage,
    postgres_image: postgresImage,
    server_version_num: String(metadata.server_version_num),
    pgvector: metadata.pgvector,
    schema_head: String(metadata.schema_head),
    migration_ledger_sha256: metadata.migration_ledger_sha256,
    deployment_key_generations: String(metadata.deployment_key_generations),
    tenant_key_generations: String(metadata.tenant_key_generations),
  };
}

const annotationKey = (fact) => `synveda-${fact.replaceAll("_", "-")}`;

function validFacts(facts) {
  return BINDING_FACTS.every((fact) =>
    typeof facts[fact] === "string" && facts[fact] !== "" && facts[fact].length <= 512 && !/\s/.test(facts[fact]));
}

/** MAC over the binding facts and the backup's own label and range. */
export function bindingMac(facts, backup, kek) {
  if (!validFacts(facts)) refuse("backup binding fact was refused");
  return createHmac("sha256", purposeKey(kek, BINDING_MAC_LABEL))
    .update(lengthPrefixed([
      backup.label, backup.start_lsn, backup.stop_lsn, backup.start_wal, backup.stop_wal,
      ...BINDING_FACTS.map((fact) => facts[fact]),
    ]))
    .digest("hex");
}

/** The `key=value` annotations that bind one backup to its generation. */
export function bindingAnnotations(facts, backup, kek) {
  return [
    ...BINDING_FACTS.map((fact) => `${annotationKey(fact)}=${facts[fact]}`),
    `${MAC_ANNOTATION}=${bindingMac(facts, backup, kek)}`,
  ];
}

const boundGeneration = (entry) => entry.annotation?.[annotationKey("generation")];
const SUCCESSOR_LSN = annotationKey("successor_lsn");
const SUCCESSOR_GENERATION = annotationKey("successor_generation");
const boundBackups = (info, name) => fullBackups(info).filter((entry) => boundGeneration(entry) === name);

/** Returns a bound backup's facts once its MAC verifies, or refuses. */
export function requireBinding(entry, backup, kek) {
  const annotation = entry.annotation;
  if (annotation === null || typeof annotation !== "object" || Array.isArray(annotation)) refuse(BINDING_REFUSED);
  const facts = Object.fromEntries(BINDING_FACTS.map((fact) => [fact, annotation[annotationKey(fact)]]));
  const mac = annotation[MAC_ANNOTATION];
  if (!validFacts(facts) || typeof mac !== "string" || !HEX64.test(mac)) refuse(BINDING_REFUSED);
  if (!timingSafeEqual(Buffer.from(bindingMac(facts, backup, kek), "hex"), Buffer.from(mac, "hex"))) {
    refuse(BINDING_REFUSED);
  }
  return facts;
}

const isUnannotated = (entry) =>
  entry.annotation === undefined || entry.annotation === null ||
  (typeof entry.annotation === "object" && Object.keys(entry.annotation).length === 0);

function backupsSince(info, sinceLsn) {
  const since = lsnValue(sinceLsn);
  return fullBackups(info)
    .map((entry) => ({ entry, summary: summarize(entry) }))
    .filter(({ summary }) => lsnValue(summary.start_lsn) >= since);
}

/** The one unbound full backup that started at or after `sinceLsn`. */
export function newBackup(info, sinceLsn, generation) {
  const added = backupsSince(info, sinceLsn);
  // A rerun ceremony binds again the backup it may already have bound.
  if (added.length !== 1 || !(isUnannotated(added[0].entry) || boundGeneration(added[0].entry) === generation)) {
    refuse("the base backup this run took could not be identified");
  }
  return added[0].summary;
}

/**
 * The annotations that mark the superseded path's newest full backup with the
 * ceremony that moved the repository away from it.
 */
export function successorMarker(stanza, record) {
  requireRepositoryAvailable(stanza);
  const newest = fullBackups(stanza).at(-1);
  if (!newest) refuse("the superseded repository holds no full backup to mark");
  return {
    label: summarize(newest).label,
    annotations: [`${SUCCESSOR_LSN}=${record.ceremony_lsn}`, `${SUCCESSOR_GENERATION}=${record.generation}`],
  };
}

export const SUPERSEDED_FORMAT = "synveda-pitr-superseded-v1";
// The successor's first bound backup dates when the path can leave the
// recovery window. Expiry records when it began removing the path, and when
// the removal was confirmed.
const SUPERSEDED_KEYS = [
  "format", "source_project", "generation", "successor_generation", "successor_ceremony_lsn", "marker_backup_label",
  "superseded_at", "successor_backup_label", "successor_backup_stopped_at", "removal_started_at", "removed_at",
];

/** A repository path a ceremony moved away from, which keeps earlier generations' backups. */
export function validateSupersededPath(record) {
  exactKeys(record, SUPERSEDED_KEYS, "superseded path record");
  requireGenerationName(record.source_project, record.generation);
  requireGenerationName(record.source_project, record.successor_generation);
  lsnValue(record.successor_ceremony_lsn);
  const closed = record.successor_backup_label !== null;
  const removing = record.removal_started_at !== null;
  if (
    record.format !== SUPERSEDED_FORMAT || record.generation === record.successor_generation ||
    !LABEL.test(record.marker_backup_label ?? "") || !isUtcSecond(record.superseded_at) ||
    !(closed ? LABEL.test(record.successor_backup_label) && isUtcSecond(record.successor_backup_stopped_at ?? "")
      : record.successor_backup_stopped_at === null) ||
    !(removing ? closed && isUtcSecond(record.removal_started_at) : record.removed_at === null) ||
    !(record.removed_at === null || (isUtcSecond(record.removed_at) && record.removed_at >= record.removal_started_at))
  ) refuse("superseded path record was refused");
  return record;
}

/** Where a superseded path stands: live, being removed, or removed. */
export function supersededState(record) {
  if (record.removed_at !== null) return "removed";
  return record.removal_started_at === null ? "live" : "removing";
}

const SUPERSEDED_LEAVES = ["path.json", "pgbackrest.conf"];

function requirePrivateNode(path, isDirectory, label) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (
    !stat || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 ||
    (isDirectory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)
  ) refuse(`${label} metadata was refused`);
}

/**
 * The repository paths ceremonies moved away from. Each names a sealed
 * generation and successor. Until the path is removed, its stored
 * configuration names that generation's repository, apart from the installed
 * one and every other path's; a removed path keeps only its record.
 *
 * Every writer of these files and every caller holds the project lock, so a
 * stage of either found here was abandoned by an interrupted write, before
 * its rename, and the file beside it is intact: the stage is removed, so a
 * removal or ceremony that stopped there resumes.
 */
export function readSupersededPaths({ root, project, generations, repository, caPresent }) {
  if (!lstatSync(root, { throwIfNoEntry: false })) return [];
  requirePrivateNode(root, true, "superseded path root");
  const sealed = new Map(generations.map((generation) => [generation.header.generation, generation]));
  return readdirSync(root).sort().map((name) => {
    const directory = `${root}/${name}`;
    requirePrivateNode(directory, true, `superseded path ${name}`);
    const leaves = withoutAbandonedStages(directory, name);
    if (!leaves.includes("path.json") || !leaves.every((leaf) => SUPERSEDED_LEAVES.includes(leaf))) {
      refuse(`superseded path ${name} holds unexpected files`);
    }
    for (const leaf of leaves) requirePrivateNode(`${directory}/${leaf}`, false, `superseded path ${name}`);
    const record = readSupersededRecord(directory, name, project);
    const generation = sealed.get(name);
    if (!generation || !sealed.has(record.successor_generation)) {
      refuse(`superseded path ${name} names a custody generation the custody root lacks; once its bucket path is dealt with, move pitr-superseded/${name} out of the project`);
    }
    const state = supersededState(record);
    // An interrupted tombstone may still hold the configuration.
    if (state === "removed") return { generation: name, record, state };
    if (leaves.length !== 2) refuse(`superseded path ${name} holds unexpected files`);
    const stored = repositoryLocator(readPgbackrestConfig(`${directory}/pgbackrest.conf`, caPresent), caPresent);
    if (!sameRepository(stored, generation.header.repository)) {
      refuse(`the stored configuration of superseded path ${name} names another repository than custody generation ${name}`);
    }
    if (overlappingStorage(stored, repository)) refuse(`superseded path ${name} overlaps the installed repository`);
    // Removal deletes the whole path, which may hold several generations but no other path.
    const overlapped = generations.find((other) =>
      !sameStorage(other.header.repository, stored) && overlappingStorage(other.header.repository, stored));
    if (overlapped) refuse(`superseded path ${name} overlaps the repository of custody generation ${overlapped.header.generation}`);
    return { generation: name, record, state };
  });
}

function withoutAbandonedStages(directory, name) {
  const leaves = readdirSync(directory).sort();
  const staged = leaves.filter((leaf) =>
    STAGE_SUFFIX.test(leaf) && SUPERSEDED_LEAVES.includes(leaf.replace(STAGE_SUFFIX, "")));
  for (const leaf of staged) {
    requirePrivateNode(`${directory}/${leaf}`, false, `superseded path ${name}`);
    unlinkSync(`${directory}/${leaf}`);
  }
  if (staged.length > 0) fsyncDirectory(directory);
  return leaves.filter((leaf) => !staged.includes(leaf));
}

/** One superseded path's record, which must belong to the project and name its directory. */
function readSupersededRecord(directory, name, project) {
  const file = `${directory}/path.json`;
  requirePrivateNode(file, false, `superseded path ${name}`);
  const record = validateSupersededPath(readJson(file));
  if (record.source_project !== project || record.generation !== name) refuse(`superseded path ${name} was refused`);
  return record;
}

// The record becomes the tombstone before the configuration goes, so a stop
// between the two never leaves a path being removed without the
// configuration that reaches it.
function dropSupersededConfig(directory) {
  unlinkSync(`${directory}/pgbackrest.conf`);
  fsyncDirectory(directory);
}

/** Whether a ceremony already took its backup, which starts after its position. */
export function ceremonyBackupTaken(info, sinceLsn) {
  const taken = backupsSince(info, sinceLsn);
  if (taken.length > 1) refuse("more than one backup started after the ceremony position");
  return taken.length === 1;
}

/** Refuses a restore mark until the newest generation has a bound backup. */
export function requireMarkable({ generations, entries, repository, info }) {
  const newest = requireCurrentGeneration(generations, entries, repository);
  requireRepositoryAvailable(info);
  const bound = boundBackups(info, newest.name);
  if (bound.length === 0) {
    refuse(`no backup is bound to custody generation ${newest.header.generation} yet; run pitr-backup before marking`);
  }
  const latest = bound[bound.length - 1];
  requireBinding(latest, summarize(latest), entries.synveda_kms_key);
  return newest;
}

const VALUE_GRAMMARS = {
  synveda_kms_key: /^[0-9a-f]{64}\n$/,
  synveda_kms_key_ref: /^local:[A-Za-z0-9._:-]{1,250}\n$/,
  pgbackrest_cipher_pass: /^[\x21-\x7e]{32,1024}\n$/,
};
const URL_ROLES = {
  synveda_migrator_database_url: ["synveda_migrator", "synveda_migrator_password"],
  synveda_gateway_database_url: ["synveda_gateway", "synveda_gateway_password"],
  synveda_worker_database_url: ["synveda_worker", "synveda_worker_password"],
};

function privateEntry(directory, name) {
  return privateFile(`${directory}/${name}`, "custody entry");
}

function privateFile(path, label) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    refuse(`${label} was unavailable`);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 || stat.nlink !== 1 || stat.size > 4096) {
    refuse(`${label} metadata was refused`);
  }
  return readFileSync(path, "utf8");
}

/** Proves the opened entries have exactly the recorded names, grammars and digest. */
export function validateOpenedEntries(directory, header) {
  const present = readdirSync(directory).filter((name) => name !== "header.json").sort();
  if (JSON.stringify(present) !== JSON.stringify(CUSTODY_ENTRIES)) refuse("opened custody inventory was refused");
  const values = Object.fromEntries(CUSTODY_ENTRIES.map((name) => [name, privateEntry(directory, name)]));
  for (const name of CUSTODY_ENTRIES) {
    const grammar = VALUE_GRAMMARS[name] ?? (URL_ROLES[name] ? null : /^[0-9a-f]{64}\n$/);
    if (grammar && !grammar.test(values[name])) refuse(`custody entry ${name} was refused`);
  }
  for (const [name, [role, password]] of Object.entries(URL_ROLES)) {
    const expected = `postgres://${role}:${values[password].trim()}@postgres:5432/synveda\n`;
    if (values[name] !== expected) refuse(`custody entry ${name} does not match its role credential`);
  }
  if (header.database.kek_refs[0] !== values.synveda_kms_key_ref.trim()) {
    refuse("custody KEK reference is not the one the sealed database named");
  }
  if (entryDigest(values) !== header.entry_digest) refuse("opened custody entries do not match their generation header");
  return values;
}

/** Proves a target repository configuration names the recorded repository. */
export function requireSameRepository(header, options, caPresent, cipherPass) {
  if (!sameRepository(repositoryLocator(options, caPresent), header.repository)) {
    refuse("target repository configuration names a different repository than the custody set");
  }
  if (options.get("repo1-cipher-pass") !== cipherPass.trim()) {
    refuse("target repository passphrase differs from the escrowed passphrase");
  }
}

export function validateMark(mark, header) {
  exactKeys(mark, ["format", "source_project", "name", "lsn", "wal", "created_at"], "restore mark");
  if (mark.format !== MARK_FORMAT || mark.source_project !== header.source_project) refuse("restore mark belongs to another source");
  if (!IDENTIFIER.test(mark.name) || !UTC_SECOND.test(mark.created_at)) refuse("restore mark was refused");
  if (walForLsn(mark.wal.slice(0, 8), mark.lsn) !== mark.wal) refuse("restore mark WAL position was refused");
  return mark;
}

const markTarget = (target) => /^name:([a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)$/.exec(target ?? "")?.[1];

/** The newest backup bound to this generation that ends before the target. */
export function selectBackup({ header, name, info, target, mark, generations }) {
  requireSameCluster(info, header.database.system_identifier);
  const ceremony = lsnValue(header.ceremony_lsn);
  // A later generation's ceremony began before its first bound backup, and a
  // superseded path names the ceremony that moved the repository, so any of
  // these records proves where this generation's entries stop applying.
  const boundaries = [
    ...generations.filter((other) => other.name !== name).map((other) => lsnValue(other.header.ceremony_lsn)),
    ...fullBackups(info)
      .filter((entry) => ![undefined, name].includes(boundGeneration(entry)))
      .map((entry) => lsnValue(summarize(entry).start_lsn)),
    ...fullBackups(info)
      .filter((entry) => entry.annotation?.[SUCCESSOR_LSN] !== undefined)
      .map((entry) => lsnValue(entry.annotation[SUCCESSOR_LSN])),
  ].filter((position) => position > ceremony);
  let limit;
  if (target === "latest") {
    if (boundaries.length > 0) refuse("a later custody generation exists; restore latest with the newest generation");
  } else {
    const markName = markTarget(target);
    if (!markName || !mark || mark.name !== markName) refuse("recovery target must be latest or name:<recorded mark>", 64);
    validateMark(mark, header);
    limit = lsnValue(mark.lsn);
    if (boundaries.some((position) => limit >= position)) {
      refuse("the restore mark is at or past a later generation's ceremony; restore it with that generation");
    }
  }
  const eligible = boundBackups(info, name)
    .map((entry) => ({ entry, summary: summarize(entry) }))
    .filter(({ summary }) => limit === undefined || lsnValue(summary.stop_lsn) <= limit);
  if (eligible.length === 0) {
    refuse(limit === undefined
      ? "no backup in the repository is bound to this custody generation"
      : "no backup bound to this custody generation ends before the restore mark");
  }
  return eligible[eligible.length - 1];
}

/** The selected backup once its binding and images match; needs no repository read beyond info. */
function selectBoundBackup({ kek, images, ...selection }) {
  const { entry, summary } = selectBackup(selection);
  const facts = requireBinding(entry, summary, kek);
  if (facts.postgres_image !== images.postgres) {
    refuse("selected PostgreSQL image differs from the image that took this backup");
  }
  if (facts.product_image !== images.product) {
    refuse("selected product image differs from the image bound to this backup; restore first, then upgrade");
  }
  if (selectedDatabase(selection.info).version !== String(Math.floor(Number(facts.server_version_num) / 10000))) {
    refuse("repository PostgreSQL major differs from the backup binding");
  }
  return summary;
}

/** Decides one restore target, or refuses before any target state changes. */
export function plan({ set, listing, verifyReport, ...inputs }) {
  const summary = selectBoundBackup(inputs);
  if (summary.label !== set) refuse("the verified backup set is not the one selection chose");
  const { info, target, mark } = inputs;
  requireVerified(verifyReport, [set]);
  const names = listedSegments(listing);
  if (target === "latest") {
    const archive = archiveRange(info);
    requireContiguous(names, summary.start_wal, archive.max);
    return { set, type: "default", target: "", through_wal: archive.max };
  }
  requireContiguous(names, summary.start_wal, mark.wal);
  return { set, type: "name", target: mark.name, through_wal: mark.wal };
}

export const DRILL_FORMAT = "synveda-pitr-drill-v4";
const DRILL_KEYS = [
  "format", "source_project", "generation", "backup_label", "target_project", "recovery_target",
  "started_at", "finished_at", "passed_at", "duration_seconds", "repository_verify",
  "repository_verify_seconds", "result", "exit_status", "cleanup_status", "generation_created_at",
  "generation_age_seconds", "superseded_verify",
];
const SUPERSEDED_VERIFY_KEYS = ["generation", "result", "seconds"];
const EXPIRY_FORMAT = "synveda-pitr-expiry-v2";
const EXPIRY_KEYS = [
  "format", "source_project", "drill_target_project", "drill_backup_label", "drill_finished_at", "claimed_at",
  "backups_before", "checked_at", "superseded",
];
const SUPERSEDED_EXPIRY_KEYS = ["generation", "backups_before", "checked_at"];
const WINDOW_DAYS = 14;
const DAY_SECONDS = 86_400;
const DRILL_PASS_SECONDS = 8 * DAY_SECONDS;
// Records arrive from the restore host, whose clock may run slightly ahead.
const CLOCK_SKEW_SECONDS = 300;
// Schedulers alert on these: expiry is waiting for a drill, or kept less than the window needs.
const EXPIRY_WAITS = 75;
const WINDOW_BROKEN = 65;
// A superseded path's removal stopped short; the next authorised expiry retries it.
const REMOVAL_INCOMPLETE = 74;
/** pgBackRest time retention: every full backup younger than the window, plus one older anchor. */
export const RETENTION_OPTIONS = ["--repo1-retention-full-type=time", `--repo1-retention-full=${WINDOW_DAYS}`];

const epochSeconds = (utcSecond) => Date.parse(utcSecond) / 1000;
// The grammar alone admits 2026-99-99, which parses to NaN and passes every comparison.
const isUtcSecond = (value) =>
  UTC_SECOND.test(value) && !Number.isNaN(Date.parse(value)) &&
  new Date(Date.parse(value)).toISOString() === value.replace("Z", ".000Z");
const nonNegative = (value) => Number.isSafeInteger(value) && value >= 0;

function validSupersededVerify(entry) {
  exactKeys(entry, SUPERSEDED_VERIFY_KEYS, "superseded path verify");
  return IDENTIFIER.test(entry.generation) && ["passed", "failed"].includes(entry.result) && nonNegative(entry.seconds);
}

/**
 * Validates one `pitr-drill.sh` record; a pass names its backup and a clean
 * full verify. Superseded paths are verified only after a passing restore.
 */
export function validateDrillRecord(record) {
  if (record?.format !== DRILL_FORMAT) {
    refuse(typeof record?.format === "string"
      ? `drill record format ${record.format} is retired or unknown; move it out of the drill result root`
      : "drill record was refused");
  }
  exactKeys(record, DRILL_KEYS, "drill record");
  const supersededVerify = record.superseded_verify;
  if (
    !Array.isArray(supersededVerify) || !supersededVerify.every(validSupersededVerify) ||
    new Set(supersededVerify.map((entry) => entry.generation)).size !== supersededVerify.length ||
    (record.result !== "passed" && supersededVerify.length > 0)
  ) refuse("drill record was refused");
  const passed = record.result === "passed";
  if (
    !PROJECT.test(record.source_project) || !PROJECT.test(record.target_project) ||
    !IDENTIFIER.test(record.generation) ||
    !isUtcSecond(record.started_at) || !isUtcSecond(record.finished_at) ||
    !["passed", "failed"].includes(record.result) ||
    !["passed", "failed", "skipped"].includes(record.repository_verify) ||
    !nonNegative(record.duration_seconds) || !nonNegative(record.exit_status) ||
    !(record.backup_label === null || LABEL.test(record.backup_label)) ||
    record.passed_at !== (passed ? record.finished_at : null) ||
    (passed && (record.backup_label === null || record.exit_status !== 0 || record.repository_verify !== "passed"))
  ) refuse("drill record was refused");
  return record;
}

const validBackupsBefore = (labels) => Array.isArray(labels) && labels.every((label) => LABEL.test(label));
const validCheckedAt = (checkedAt) => checkedAt === null || isUtcSecond(checkedAt);

function validSupersededExpiry(entry) {
  exactKeys(entry, SUPERSEDED_EXPIRY_KEYS, "superseded path expiry");
  return IDENTIFIER.test(entry.generation) && validBackupsBefore(entry.backups_before) && validCheckedAt(entry.checked_at);
}

/**
 * The last drill pass an expiry spent, which no older or equal record can
 * authorise again, and the backups that existed before that expiry ran on
 * the current path and on each superseded path it trimmed.
 */
export function validateExpiryClaim(claim, project) {
  if (claim?.format !== EXPIRY_FORMAT) {
    refuse(typeof claim?.format === "string"
      ? `expiry claim format ${claim.format} is retired or unknown; compare the backups pitr-expiry.json lists with info, then remove it`
      : "expiry claim was refused");
  }
  exactKeys(claim, EXPIRY_KEYS, "expiry claim");
  const superseded = claim.superseded;
  if (
    claim.source_project !== project ||
    !PROJECT.test(claim.drill_target_project) || !LABEL.test(claim.drill_backup_label) ||
    !isUtcSecond(claim.drill_finished_at) || !isUtcSecond(claim.claimed_at) ||
    !validBackupsBefore(claim.backups_before) || !validCheckedAt(claim.checked_at) ||
    !Array.isArray(superseded) || !superseded.every(validSupersededExpiry) ||
    new Set(superseded.map((entry) => entry.generation)).size !== superseded.length
  ) refuse("expiry claim was refused");
  return claim;
}

const byLabel = (stanza) => fullBackups(stanza).sort((left, right) => left.label.localeCompare(right.label));

function stopSeconds(entry) {
  if (!nonNegative(entry.timestamp?.stop)) refuse("backup stop time was refused");
  return entry.timestamp.stop;
}

/** The newest backup that ended before the window began, else the oldest: the one an expiry keeps. */
function windowAnchor(backups, windowStart) {
  const older = backups.filter((entry) => stopSeconds(entry) < windowStart);
  return older.length > 0 ? older[older.length - 1] : backups[0];
}

const windowStartAt = (now) => epochSeconds(now) - WINDOW_DAYS * DAY_SECONDS;

/** The backup an expiry at `now` keeps as the window's anchor, once any backup ended before the window. */
function expiryAnchor(backups, now) {
  const windowStart = windowStartAt(now);
  return backups.some((entry) => stopSeconds(entry) < windowStart) ? windowAnchor(backups, windowStart) : undefined;
}

// Restore selects only backups bound to a custody generation.
function requireBoundAnchor(anchor, where = "") {
  if (anchor && !boundGeneration(anchor)) {
    refuse(`full backup ${anchor.label}${where}, bound to no custody generation, would anchor the window; expiry waits until a bound backup does`, EXPIRY_WAITS);
  }
}

const generationsOn = (generations, repository) =>
  generations.filter((generation) => sameRepository(generation.header.repository, repository));

/**
 * Whether the current path alone holds what the window at `now` needs: a
 * full backup bound to one of its generations that ended before the window.
 * A binding names its generation by digest.
 */
function currentCoversWindow(info, generations, repository, now) {
  const bindings = new Set(generationsOn(generations, repository).map((generation) => generation.name));
  const windowStart = windowStartAt(now);
  return fullBackups(info).some((entry) => bindings.has(boundGeneration(entry)) && stopSeconds(entry) < windowStart);
}

/**
 * What one expiry does to each superseded path. Once the current path alone
 * covers the window, every path its successor record closed is removed, so a
 * chain of moves goes at once; until then each is trimmed by the same time
 * retention. A removal once begun is finished; a removed path is left.
 * Trims run first: a removal that stops short never latches, so it must not
 * leave a trim unstarted.
 */
export function supersededActions({ supersededPaths, info, generations, repository, now }) {
  const covered = currentCoversWindow(info, generations, repository, now);
  const planned = supersededPaths.filter(({ state }) => state !== "removed").map(({ generation, record, state }) => ({
    generation,
    action: state === "removing" || (covered && record.successor_backup_label !== null) ? "remove" : "expire",
  }));
  return [...planned.filter(({ action }) => action === "expire"), ...planned.filter(({ action }) => action === "remove")];
}

// Records are ordered by finish time, so a tie would leave the choice to file order.
function requireDistinctFinishTimes(ordered) {
  if (ordered.length > 1 && ordered.at(-2).finished_at === ordered.at(-1).finished_at) {
    refuse("two drill records finished in the same second; keep one");
  }
}

/**
 * The drill pass that authorises one expiry run: the newest pass of a
 * generation on the configured repository, which must be the newest
 * generation's. The newest record on any repository must itself be a pass.
 * A drill reads exactly its generation's repository, because restore refuses
 * any other.
 */
export function authorisingDrill({ records, project, info, now, claim, repository, generations, expiringGenerations }) {
  requireRepositoryAvailable(info);
  requireCurrentRepository(generations, repository);
  if (claim?.checked_at === null) {
    refuse(`the expiry drill ${claim.drill_target_project} authorised did not pass its checks; compare the backups pitr-expiry.json lists with info, then remove it to resume`);
  }
  const unchecked = claim?.superseded.find((entry) => entry.checked_at === null);
  if (unchecked) {
    refuse(`the expiry of the superseded path of ${unchecked.generation} did not pass its checks; compare the backups pitr-expiry.json lists for it with that path's info, then remove pitr-expiry.json to resume`);
  }
  const drills = records.map(validateDrillRecord);
  if (drills.some((drill) => drill.source_project !== project)) {
    refuse("drill result root holds another project's record; give each source project its own root");
  }
  if (drills.length === 0) refuse(`no drill record for ${project}; expiry waits for a passing pitr-drill.sh`, EXPIRY_WAITS);
  const ordered = drills.toSorted((left, right) => left.finished_at.localeCompare(right.finished_at));
  requireDistinctFinishTimes(ordered);
  const newest = ordered.at(-1);
  const nowSeconds = epochSeconds(now);
  if (epochSeconds(newest.finished_at) > nowSeconds + CLOCK_SKEW_SECONDS) {
    refuse(`drill record of ${newest.target_project} is dated in the future; check the restore host's clock`);
  }
  if (newest.result !== "passed") {
    refuse(`the newest drill, ${newest.target_project}, failed; expiry waits for a passing drill`, EXPIRY_WAITS);
  }
  const onRepository = new Set(generationsOn(generations, repository).map((generation) => generation.header.generation));
  const passes = ordered.filter((drill) => drill.result === "passed" && onRepository.has(drill.generation));
  const passing = passes.at(-1);
  if (!passing) {
    refuse(`no drill has passed on the current repository path ${repository.path}; expiry waits for a drill of a current backup`, EXPIRY_WAITS);
  }
  requireDistinctFinishTimes(passes);
  if (nowSeconds - epochSeconds(passing.passed_at) > DRILL_PASS_SECONDS) {
    refuse("the newest drill of the current repository path passed more than eight days ago; expiry waits for a passing drill", EXPIRY_WAITS);
  }
  const backups = byLabel(info);
  if (!backups.some((entry) => entry.label === passing.backup_label)) {
    refuse(`drill-verified backup ${passing.backup_label} is not in the repository; expiry waits for a drill of a current backup`, EXPIRY_WAITS);
  }
  // pgBackRest removes every full backup older than the anchor it keeps.
  const anchor = expiryAnchor(backups, now);
  if (anchor && passing.backup_label < anchor.label) {
    refuse(`drill-verified backup ${passing.backup_label} is older than the window's anchor ${anchor.label}; expiry waits for a drill of a current backup`, EXPIRY_WAITS);
  }
  requireBoundAnchor(anchor);
  if (claim && passing.finished_at <= claim.drill_finished_at) {
    refuse(`no drill has passed since drill ${claim.drill_target_project} authorised the last expiry; expiry waits for the next passing drill`, EXPIRY_WAITS);
  }
  requireSupersededVerified(passing, expiringGenerations);
  return passing;
}

// A superseded path an expiry trims still holds earlier generations'
// backups inside the window, so no path expires until the authorising drill
// verified every one. A path due for removal needs no verify.
function requireSupersededVerified(drill, expiringGenerations) {
  for (const generation of expiringGenerations) {
    const verify = drill.superseded_verify.find((entry) => entry.generation === generation);
    if (verify?.result !== "passed") {
      refuse(`drill ${drill.target_project} did not verify the superseded repository path of ${generation} (${verify ? "failed" : "not presented"}); expiry on every path waits for a drill that does`, EXPIRY_WAITS);
    }
  }
}

/**
 * Proves expiry kept what the window needs, as a lower bound: pgBackRest
 * decides the exact set. `now` is read after expiry returns, so this window
 * starts no earlier than pgBackRest's and the required set stays inside its.
 * WAL must run unbroken from the oldest retained backup through `throughWal`,
 * by default the newest backup's stop.
 */
export function requireRetainedWindow({ before, after, listing, required, now, throughWal }) {
  if (holdsNoValidBackup(after)) refuse("expiry left no valid backup in the repository", WINDOW_BROKEN);
  requireSameCluster(after, selectedDatabase(before)["system-id"]);
  const prior = byLabel(before);
  const retained = byLabel(after);
  const kept = new Set(retained.map((entry) => entry.label));
  // Restore can start only from a bound backup, so the anchor must be one.
  const bound = prior.filter(boundGeneration);
  const anchor = windowAnchor(bound.length > 0 ? bound : prior, windowStartAt(now));
  const lost = prior.slice(prior.indexOf(anchor)).find((entry) => !kept.has(entry.label));
  if (lost) refuse(`expiry removed backup ${lost.label}, which the point-in-time window needs`, WINDOW_BROKEN);
  if (!kept.has(required.label)) refuse(`expiry removed the ${required.role} ${required.label}`, WINDOW_BROKEN);
  const oldest = summarize(retained[0]);
  const newest = summarize(retained[retained.length - 1]);
  requireContiguous(listedSegments(listing), oldest.start_wal, throughWal ?? newest.stop_wal, WINDOW_BROKEN);
  return {
    removed: prior.filter((entry) => !kept.has(entry.label)).map((entry) => entry.label),
    oldest: oldest.label,
    newest: newest.label,
  };
}

// stanza-delete removes every object under the stanza, but stores that keep
// directory markers leave zero-size keys ending in "/".
function holdsOnlyDirectoryMarkers(listing) {
  let parsed;
  try {
    parsed = JSON.parse(listing);
  } catch {
    return false;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  return Object.entries(parsed).every(([key, entry]) =>
    entry?.type === "path" || (entry?.type === "file" && entry.size === 0 && key.endsWith("/")));
}

/**
 * Confirms a superseded path's removal from pgBackRest info and a root
 * listing. A removed stanza reports its path missing (1), or its data missing
 * (3) where directory markers remain; a half-deleted stanza also reports 3,
 * so the listing decides. Anything short of removal is retried (74).
 */
function requireRemoved(stanza, listing, generation) {
  const { code, message } = repositoryStatus(stanza);
  // A half-deleted stanza may fail to load its info files, so that is retried.
  refuseStoreAccess(message);
  const missing = (code === 1 && message === "missing stanza path") || (code === 3 && message === "missing stanza data");
  const empty = [stanza.backup, stanza.archive].every((entries) => Array.isArray(entries) && entries.length === 0);
  if (!missing || stanza.status?.code !== code || !empty || listing === undefined || !holdsOnlyDirectoryMarkers(listing)) {
    refuse(`removal of the superseded path of ${generation} is incomplete; the next authorised pitr-expire retries it`, REMOVAL_INCOMPLETE);
  }
}

/** Requires replay to have reached the last WAL segment the plan needs. */
export function requireReplayReached(throughWal, replayLsn) {
  if (Number(lsnValue(replayLsn) >> 24n) < segment(throughWal).number) {
    refuse(`restored PostgreSQL replayed WAL only to ${replayLsn}; an archived segment before the target was unreadable`);
  }
}

// ── Shell adapters ─────────────────────────────────────────────────────────

function argumentsFor(argv, expected, optional = []) {
  const values = {};
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];
    if (!name?.startsWith("--") || value === undefined || value === "") refuse("invalid arguments", 64);
    const key = name.slice(2);
    if (values[key] !== undefined || !(expected.includes(key) || optional.includes(key))) refuse("invalid arguments", 64);
    values[key] = value;
  }
  if (expected.some((key) => values[key] === undefined)) refuse("invalid arguments", 64);
  return values;
}

function readBounded(path, limit) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    refuse("recovery input was unavailable");
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit) refuse("recovery input was refused");
  return readFileSync(path, "utf8");
}

function writeNew(path, text) {
  try {
    writeFileSync(path, text, { flag: "wx", mode: 0o600 });
  } catch {
    refuse("recovery output could not be created", 73);
  }
}

// Without the directory fsync a power loss can drop the new name. A
// replacement is staged beside the path and renamed over it whole.
function fsyncDirectory(path) {
  const directory = openSync(path, "r");
  fsyncSync(directory);
  closeSync(directory);
}

// A replacement is staged beside its target as <target>.<pid>.tmp.
const stagedPath = (path) => `${path}.${process.pid}.tmp`;
const STAGE_SUFFIX = /\.[0-9]+\.tmp$/;

function writeDurable(path, text, { replace = false } = {}) {
  const staged = replace ? stagedPath(path) : path;
  try {
    const file = openSync(staged, "wx", 0o600);
    writeFileSync(file, text);
    fsyncSync(file);
    closeSync(file);
    if (replace) renameSync(staged, path);
    fsyncDirectory(dirname(path));
  } catch {
    refuse("recovery output could not be created", 73);
  }
}

function readJson(path, limit = 64 * 1024) {
  const text = readBounded(path, limit);
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    refuse("recovery record was not valid JSON");
  }
  if (text !== serialize(value)) refuse("recovery record was not canonical JSON");
  return value;
}

const readInfo = (path) => parseInfo(readBounded(path, 4 * 1024 * 1024));

/** Every sealed generation in a custody root, by its clear binding record. */
function readGenerations(root, project) {
  let names;
  try {
    names = readdirSync(root, { withFileTypes: true });
  } catch {
    refuse("custody root was unavailable");
  }
  return names
    .filter((entry) => entry.isDirectory() && IDENTIFIER.test(entry.name))
    .map((entry) => {
      const path = `${root}/${entry.name}/binding.json`;
      if (!existsSync(path)) {
        refuse(`custody generation ${entry.name} has no binding record; move it out of the custody root`);
      }
      const record = readJson(path, 16 * 1024);
      if (record?.format !== HEADER_FORMAT) {
        refuse(`custody generation ${entry.name} uses a retired format; move it out of the custody root`);
      }
      const header = validateGenerationHeader(record, { project, generation: entry.name });
      return { header, name: generationName(header) };
    });
}

function configuredOptions(values) {
  const caPresent = values.ca === "true";
  return { caPresent, options: readPgbackrestConfig(values.config, caPresent) };
}

function projectRepository(values) {
  const { caPresent, options } = configuredOptions(values);
  return repositoryLocator(options, caPresent);
}

function projectState(values) {
  const { caPresent, options } = configuredOptions(values);
  return { entries: currentEntries(values["secret-dir"], options), repository: repositoryLocator(options, caPresent) };
}

function stageSecrets(args) {
  const values = argumentsFor(args, ["secret-dir", "config", "ca", "output-dir"]);
  if (readdirSync(values["output-dir"]).length !== 0) refuse("custody staging directory must be empty", 73);
  for (const [name, value] of Object.entries(projectState(values).entries)) {
    writeNew(`${values["output-dir"]}/${name}`, value);
  }
  console.log("PITR custody entries staged");
}

function sealHeader(args) {
  const values = argumentsFor(args, [
    "info", "metadata", "config", "ca", "secret-dir", "custody-root", "project", "generation",
    "tenant-id", "custodian", "created-at", "ceremony-lsn", "output",
  ]);
  const { caPresent, options } = configuredOptions(values);
  const header = buildGenerationHeader({
    info: readInfo(values.info),
    metadata: parseMetadata(readBounded(values.metadata, 8192)),
    options,
    caPresent,
    createdAt: values["created-at"],
    ceremonyLsn: values["ceremony-lsn"],
    entries: currentEntries(values["secret-dir"], options),
    values: {
      project: values.project, generation: values.generation, tenantId: values["tenant-id"],
      custodian: values.custodian,
    },
  });
  requireNewGeneration(readGenerations(values["custody-root"], values.project), header);
  writeNew(values.output, serialize(header));
  console.log(`PITR custody generation ${header.generation} header built at ${header.ceremony_lsn}`);
}

const REPLACEMENT_KEK_ARGUMENTS = ["replacement-key", "replacement-key-ref"];
const fileDigest = (path) => createHash("sha256").update(readBounded(path, PGBACKREST_CONFIG_LIMIT)).digest("hex");

/** A replacement repository configuration, checked as the installed one is. */
function replacementConfigAt(path, caPresent) {
  const options = readPgbackrestConfig(path, caPresent);
  return { options, repository: repositoryLocator(options, caPresent), sha256: fileDigest(path) };
}

/** Arguments with the replacement KEK pair and repository configuration when the caller passes them. */
function ceremonyArguments(args, expected) {
  const values = argumentsFor(args, expected, [...REPLACEMENT_KEK_ARGUMENTS, "replacement-config"]);
  const replacementConfig = values["replacement-config"] === undefined
    ? undefined : replacementConfigAt(values["replacement-config"], values.ca === "true");
  const given = REPLACEMENT_KEK_ARGUMENTS.filter((name) => values[name] !== undefined).length;
  if (given === 0) return { values, replacementConfig };
  if (given !== REPLACEMENT_KEK_ARGUMENTS.length) refuse("invalid arguments", 64);
  const replacement = {
    synveda_kms_key: privateFile(values["replacement-key"], "replacement KEK file"),
    synveda_kms_key_ref: privateFile(values["replacement-key-ref"], "replacement KEK file"),
  };
  for (const [name, value] of Object.entries(replacement)) {
    if (!VALUE_GRAMMARS[name].test(value)) refuse(`replacement ${name} was refused`, 64);
  }
  return { values, replacement, replacementConfig };
}

/** The seal's refusals that need no backup, run before writers stop. */
function sealCheck(args) {
  const { values, replacement, replacementConfig } = ceremonyArguments(
    args, ["metadata", "secret-dir", "config", "ca", "custody-root", "project", "generation"],
  );
  requireGenerationName(values.project, values.generation);
  const { entries, repository } = projectState(values);
  const metadata = parseMetadata(readBounded(values.metadata, 8192));
  // The database names the installed KEK alone, whether or not it is retired here.
  requireEscrowedKekRef(metadata, entries);
  const generations = readGenerations(values["custody-root"], values.project);
  const sealed = requireSealable({
    generations, entries, repository, systemIdentifier: metadata.system_identifier, replacement, replacementConfig,
  });
  requireNewGeneration(generations, {
    generation: values.generation, entry_digest: entryDigest(sealed.entries), repository: sealed.repository,
  });
}

/**
 * Refuses a replacement repository unless it opens and holds nothing yet,
 * which pgBackRest 2.60 reports as repository and stanza code 1, "missing
 * stanza path". Metadata under another passphrase does not open; metadata
 * that opens is a stanza.
 */
export function requireEmptyReplacement(stanza) {
  const { code, message } = repositoryStatus(stanza);
  if (code === 1 && stanza.status?.code === 1 && message === "missing stanza path") return;
  const reachable = !credentialsRefused(message) && !certificateUntrusted(message);
  if ([0, 2, 3].includes(code) || (reachable && metadataUnopened(message))) {
    refuse("the replacement repository path already holds pgBackRest files; give the replacement a new path", 73);
  }
  requireRepositoryAvailable(stanza);
}

function replacementPreflight(args) {
  requireEmptyReplacement(readInfo(argumentsFor(args, ["info"]).info));
}

// Durable before the ceremony changes anything, so a rerun after any failure
// finds the position and finishes the same generation.
function ceremonyOpen(args) {
  const { values, replacement, replacementConfig } = ceremonyArguments(
    args, ["record", "config", "ca", "project", "generation", "ceremony-lsn", "opened-at", ...CEREMONY_INPUT_ARGUMENTS],
  );
  const record = validateCeremonyRecord({
    format: CEREMONY_FORMAT,
    source_project: values.project,
    generation: values.generation,
    ceremony_lsn: values["ceremony-lsn"],
    ...ceremonyInputs(values, replacement, replacementConfig),
    superseded_config_sha256: replacementConfig ? fileDigest(values.config) : null,
    opened_at: values["opened-at"],
  });
  // Renamed into place, so a crash never leaves a partial record that fences the project.
  writeDurable(values.record, serialize(record), { replace: true });
}

function ceremonyResume(args) {
  const { values, replacement, replacementConfig } = ceremonyArguments(
    args, ["record", "secret-dir", "config", "ca", "project", "generation", ...CEREMONY_INPUT_ARGUMENTS],
  );
  const { ceremonyLsn, phase } = requireCeremonyResume(readJson(values.record), {
    project: values.project,
    generation: values.generation,
    generations: readGenerations(values["custody-root"], values.project),
    entries: projectState(values).entries,
    replacement,
    replacementConfig,
    installedConfigSha256: fileDigest(values.config),
    opened: values,
  });
  process.stdout.write(`${ceremonyLsn} ${phase}\n`);
}

// The backup label, then pgBackRest annotate options, as compose.sh reads them.
const annotateArguments = (label, annotations) =>
  `${[label, ...annotations.map((annotation) => `--annotation=${annotation}`)].join(" ")}\n`;

function successorMarkerAnnotations(args) {
  const values = argumentsFor(args, ["info", "record"]);
  const { label, annotations } = successorMarker(readInfo(values.info), validateCeremonyRecord(readJson(values.record)));
  process.stdout.write(annotateArguments(label, annotations));
}

function privateDirectory(path) {
  try {
    mkdirSync(path, { mode: 0o700 });
    fsyncDirectory(dirname(path));
  } catch (error) {
    if (error.code !== "EEXIST") refuse("superseded path directory could not be created", 73);
  }
  const stat = lstatSync(path);
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0) refuse("superseded path directory was refused");
}

// Written inside the writer stop before the replacement is installed, so the
// superseded configuration outlives the switch.
function supersededRecord(args) {
  const values = argumentsFor(args, [
    "record", "config", "ca", "custody-root", "project", "marker-label", "superseded-at", "superseded-root",
  ]);
  const record = validateCeremonyRecord(readJson(values.record));
  const generations = readGenerations(values["custody-root"], values.project);
  const superseded = requireCurrentRepository(generations, projectRepository(values)).header.generation;
  const path = validateSupersededPath({
    format: SUPERSEDED_FORMAT,
    source_project: values.project,
    generation: superseded,
    successor_generation: record.generation,
    successor_ceremony_lsn: record.ceremony_lsn,
    marker_backup_label: values["marker-label"],
    superseded_at: values["superseded-at"],
    successor_backup_label: null,
    successor_backup_stopped_at: null,
    removal_started_at: null,
    removed_at: null,
  });
  const directory = `${values["superseded-root"]}/${superseded}`;
  privateDirectory(values["superseded-root"]);
  privateDirectory(directory);
  // A rerun rewrites its own record; a reset reuses generation names.
  if (lstatSync(`${directory}/path.json`, { throwIfNoEntry: false })) {
    const recorded = validateSupersededPath(readJson(`${directory}/path.json`));
    if (recorded.successor_generation !== record.generation) {
      refuse(`pitr-superseded/${superseded} already records successor ${recorded.successor_generation}; move it out of the project before this ceremony`, 73);
    }
  }
  writeDurable(`${directory}/pgbackrest.conf`, readBounded(values.config, PGBACKREST_CONFIG_LIMIT), { replace: true });
  writeDurable(`${directory}/path.json`, serialize(path), { replace: true });
}

const utcSecond = (seconds) => new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Records the successor's first bound backup in the path it superseded; a rerun finds it recorded. */
// The superseded generation is the newest one besides the ceremony's own,
// which is published by the time its backup is bound.
function supersededClose(args) {
  const values = argumentsFor(args, ["record", "custody-root", "project", "superseded-root", "info", "label"]);
  const record = validateCeremonyRecord(readJson(values.record));
  const earlier = readGenerations(values["custody-root"], values.project)
    .filter((generation) => generation.header.generation !== record.generation);
  const file = `${values["superseded-root"]}/${newestGeneration(earlier).header.generation}/path.json`;
  const path = validateSupersededPath(readJson(file));
  if (path.successor_generation !== record.generation) refuse("the superseded path record names another successor");
  const backup = fullBackups(readInfo(values.info)).find((entry) => entry.label === values.label);
  if (!backup) refuse("the successor's bound backup is not in the repository");
  const stoppedAt = utcSecond(stopSeconds(backup));
  if (path.successor_backup_label === values.label && path.successor_backup_stopped_at === stoppedAt) return;
  if (path.successor_backup_label !== null) refuse("the superseded path record names another successor backup");
  writeDurable(file, serialize(validateSupersededPath({
    ...path, successor_backup_label: values.label, successor_backup_stopped_at: stoppedAt,
  })), { replace: true });
}

function ceremonyBackup(args) {
  const values = argumentsFor(args, ["info", "since-lsn"]);
  process.stdout.write(`${ceremonyBackupTaken(readInfo(values.info), values["since-lsn"]) ? "taken" : "absent"}\n`);
}

/**
 * Requires PostgreSQL's staged configuration and CA, as the container lists
 * their digests, to match the project's; a CA the project lacks stays absent.
 */
export function requireStagedConfig({ config, ca = "absent" }, stagedReport) {
  const staged = stagedReport.trim().split("\n").map((line) => line.split(/\s+/)[0]);
  if (JSON.stringify(staged) !== JSON.stringify([config, ca])) {
    refuse("PostgreSQL runs with a pgBackRest configuration or CA other than the project's; run make compose-up first");
  }
}

function stagedConfigCheck(args) {
  const values = argumentsFor(args, ["config", "ca", "ca-file", "staged"]);
  const digest = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
  const ca = values.ca === "true" ? digest(values["ca-file"]) : undefined;
  requireStagedConfig({ config: digest(values.config), ca }, values.staged);
}

function generationCheck(args) {
  const values = argumentsFor(args, ["custody-root", "secret-dir", "config", "ca", "project"]);
  const { entries, repository } = projectState(values);
  const newest = requireCurrentGeneration(readGenerations(values["custody-root"], values.project), entries, repository);
  process.stdout.write(`${newest.header.generation}\n`);
}

function markCheck(args) {
  const values = argumentsFor(args, ["custody-root", "secret-dir", "config", "ca", "project", "info"]);
  requireMarkable({
    generations: readGenerations(values["custody-root"], values.project),
    ...projectState(values),
    info: readInfo(values.info),
  });
}

function backupBinding(args) {
  const values = argumentsFor(args, [
    "custody-root", "info", "since-lsn", "metadata", "secret-dir", "config", "ca",
    "project", "postgres-image", "product-image",
  ]);
  const { entries, repository } = projectState(values);
  const generation = requireCurrentGeneration(readGenerations(values["custody-root"], values.project), entries, repository);
  const info = readInfo(values.info);
  requireSameCluster(info, generation.header.database.system_identifier);
  const summary = newBackup(info, values["since-lsn"], generation.name);
  const facts = bindingFacts({
    generation: generation.name,
    metadata: parseMetadata(readBounded(values.metadata, 8192)),
    productImage: values["product-image"],
    postgresImage: values["postgres-image"],
  });
  process.stdout.write(annotateArguments(summary.label, bindingAnnotations(facts, summary, entries.synveda_kms_key)));
}

function markRecord(args) {
  const values = argumentsFor(args, ["project", "name", "lsn", "wal", "created-at", "output"]);
  if (!PROJECT.test(values.project) || !IDENTIFIER.test(values.name)) refuse("restore mark was refused", 64);
  const mark = {
    format: MARK_FORMAT, source_project: values.project, name: values.name,
    lsn: values.lsn, wal: values.wal, created_at: values["created-at"],
  };
  validateMark(mark, { source_project: values.project });
  writeDurable(values.output, serialize(mark));
  console.log(`restore mark ${values.name} recorded at ${values.lsn}`);
}

const RESTORE_INPUTS = [
  "opened-dir", "custody-root", "info", "target", "marks-dir", "project", "generation", "tenant-id",
  "config", "ca", "postgres-image", "product-image",
];

/** The opened generation's header, matched to its binding record. */
function openedGeneration(values) {
  const header = validateGenerationHeader(readJson(`${values["opened-dir"]}/header.json`, 16 * 1024), {
    project: values.project, tenantId: values["tenant-id"], generation: values.generation,
  });
  const generations = readGenerations(values["custody-root"], values.project);
  const name = generationName(header);
  const bound = generations.find((generation) => generation.header.generation === values.generation);
  if (!bound) refuse(`custody generation ${values.generation} has no binding record in the custody root`);
  if (bound.name !== name) refuse("the generation's binding record differs from its sealed header");
  return { header, name, generations };
}

/** The opened generation and everything selection reads, validated. */
function restoreInputs(values) {
  const { header, name, generations } = openedGeneration(values);
  const markName = markTarget(values.target);
  if (markName && !existsSync(`${values["marks-dir"]}/${markName}.json`)) {
    refuse(`restore mark ${markName} is not recorded; list the marks root and choose a recorded mark`, 64);
  }
  return {
    header,
    name,
    generations,
    info: readInfo(values.info),
    target: values.target,
    mark: markName ? readJson(`${values["marks-dir"]}/${markName}.json`) : undefined,
  };
}

// The opened entries, once the configuration names the generation's
// repository and opens it with the escrowed passphrase.
function requireOpenedRepository(values, header) {
  const secrets = validateOpenedEntries(values["opened-dir"], header);
  const { caPresent, options } = configuredOptions(values);
  requireSameRepository(header, options, caPresent, secrets.pgbackrest_cipher_pass);
  return secrets;
}

/** Selection inputs plus the opened entries, checked against the repository configuration. */
function boundRestoreInputs(values) {
  const inputs = restoreInputs(values);
  const secrets = requireOpenedRepository(values, inputs.header);
  return {
    ...inputs,
    kek: secrets.synveda_kms_key,
    images: { postgres: values["postgres-image"], product: values["product-image"] },
  };
}

// A superseded path is verified only through its generation's repository.
function generationRepositoryCheck(args) {
  const values = argumentsFor(args, ["opened-dir", "custody-root", "project", "generation", "tenant-id", "config", "ca"]);
  requireOpenedRepository(values, openedGeneration(values).header);
}

// Selection proves the binding, images and repository before the long verify.
function restoreSelection(args) {
  const inputs = boundRestoreInputs(argumentsFor(args, RESTORE_INPUTS));
  process.stdout.write(`${selectBoundBackup(inputs).label}\n`);
}

function restorePlan(args) {
  const values = argumentsFor(args, [...RESTORE_INPUTS, "set", "verify", "listing"]);
  const decided = plan({
    ...boundRestoreInputs(values),
    set: values.set,
    listing: readBounded(values.listing, MAX_LISTING_BYTES),
    verifyReport: readBounded(values.verify, 1024 * 1024),
  });
  process.stdout.write(`${decided.set}|${decided.type}|${decided.target}|${decided.through_wal}\n`);
}

function replayCheck(args) {
  const values = argumentsFor(args, ["through", "replay"]);
  requireReplayReached(values.through, values.replay);
}

export const RESTORED_FORMAT = "synveda-pitr-restored-v3";

const RESTORED_KEYS = {
  // Projects restored before custody generations, or before the marker listed
  // every generation's repository, keep their marker.
  "synveda-pitr-restored-v1": ["format", "source_project", "backup_id", "repository", "restored_at"],
  "synveda-pitr-restored-v2": ["format", "source_project", "generation", "backup_label", "repository", "restored_at"],
  [RESTORED_FORMAT]: [
    "format", "source_project", "generation", "backup_label", "repository", "source_repositories", "restored_at",
  ],
};

function validateRestoredMarker(marker) {
  if (!Object.hasOwn(RESTORED_KEYS, marker?.format ?? "")) refuse("restore marker format was refused");
  exactKeys(marker, RESTORED_KEYS[marker.format], "restore marker");
  validateStorage(marker.repository, "restore marker repository");
  if (marker.format === RESTORED_FORMAT) {
    const sources = marker.source_repositories;
    if (!Array.isArray(sources)) refuse("restore marker repositories were refused");
    for (const source of sources) validateStorage(source, "restore marker repository");
    if (!sources.some((source) => sameStorage(source, marker.repository))) {
      refuse("restore marker repositories omit the restored generation's");
    }
  }
}

/** Refuses archiving from a restored project into any repository its source's generations name. */
export function requireOwnRepository(marker, options) {
  validateRestoredMarker(marker);
  const target = repositoryLocator(options, false);
  const sources = marker.format === RESTORED_FORMAT ? marker.source_repositories : [marker.repository];
  const shared = sources.find((source) => overlappingStorage(source, target));
  if (shared) {
    refuse(`this project was restored from ${marker.source_project}, whose repository path ${shared.path} overlaps this one; give it its own repository path before archiving`);
  }
}

function restoredMarker(args) {
  const values = argumentsFor(args, ["opened-dir", "custody-root", "project", "backup-label", "restored-at", "output"]);
  const header = validateGenerationHeader(readJson(`${values["opened-dir"]}/header.json`, 16 * 1024), { project: values.project });
  if (!UTC_SECOND.test(values["restored-at"])) refuse("restore time was refused");
  if (!LABEL.test(values["backup-label"])) refuse("backup label was refused");
  const marker = {
    format: RESTORED_FORMAT,
    source_project: header.source_project,
    generation: header.generation,
    backup_label: values["backup-label"],
    repository: storageOf(header.repository),
    source_repositories: distinctStorages(
      readGenerations(values["custody-root"], values.project).map((generation) => generation.header.repository),
    ),
    restored_at: values["restored-at"],
  };
  validateRestoredMarker(marker);
  writeDurable(values.output, serialize(marker));
}

function archiveGuard(args) {
  const values = argumentsFor(args, ["config", "ca", "marker"]);
  requireOwnRepository(readJson(values.marker), configuredOptions(values).options);
}

function repositoryCheck(args) {
  const values = argumentsFor(args, ["info"]);
  const stanza = readInfo(values.info);
  requireRepositoryAvailable(stanza);
  process.stdout.write(`${archiveRange(stanza).id}\n`);
}

function repositoryVerify(args) {
  const values = argumentsFor(args, ["info", "verify"]);
  const labels = requireRepositoryVerified(readInfo(values.info), readBounded(values.verify, 1024 * 1024));
  process.stdout.write(`${labels.length}\n`);
}

const MAX_DRILL_RECORDS = 10_000;

/** Names of the `.json` drill records; other files and dot files are not records. */
function drillRecordNames(directory) {
  let names;
  try {
    names = readdirSync(directory, { withFileTypes: true });
  } catch {
    refuse("drill result root was unavailable");
  }
  const records = names.filter((entry) => entry.name.endsWith(".json") && !entry.name.startsWith("."));
  if (records.length > MAX_DRILL_RECORDS) refuse("drill result root exceeded its bound");
  return records.map((entry) => entry.name);
}

const SUPERSEDED_SCOPE_ARGUMENTS = ["config", "ca", "custody-root", "superseded-root", "project"];
const EXPIRY_PLAN_ARGUMENTS = ["info", ...SUPERSEDED_SCOPE_ARGUMENTS, "now"];

/** The custody generations, the installed repository, which must be the newest's, and the superseded paths. */
function supersededScope(values) {
  const generations = readGenerations(values["custody-root"], values.project);
  const { caPresent, options } = configuredOptions(values);
  const repository = repositoryLocator(options, caPresent);
  requireCurrentRepository(generations, repository);
  const supersededPaths = readSupersededPaths({
    root: values["superseded-root"], project: values.project, generations, repository, caPresent,
  });
  return { generations, repository, supersededPaths };
}

/** The current path's state and what one expiry at `now` does to each superseded path. */
function expiryPlan(values) {
  if (!PROJECT.test(values.project) || !isUtcSecond(values.now)) refuse("invalid arguments", 64);
  const info = readInfo(values.info);
  requireRepositoryAvailable(info);
  const { generations, repository, supersededPaths } = supersededScope(values);
  const actions = supersededActions({ supersededPaths, info, generations, repository, now: values.now });
  return { info, generations, repository, supersededPaths, actions };
}

const actionsLine = (actions) => actions.map(({ action, generation }) => `${action}:${generation}`).join(" ");

/** Which superseded paths an expiry trims and which it removes, read before their info is taken. */
function supersededActionsPlan(args) {
  process.stdout.write(`${actionsLine(expiryPlan(argumentsFor(args, EXPIRY_PLAN_ARGUMENTS)).actions)}\n`);
}

/** The info taken of each superseded path an expiry trims, exactly one per path. */
function readSupersededInfos(directory, generations) {
  const names = readdirSync(directory).sort();
  if (JSON.stringify(names) !== JSON.stringify(generations.map((generation) => `${generation}.json`).sort())) {
    refuse("superseded path information does not match the planned expiry");
  }
  return new Map(generations.map((generation) => [generation, readInfo(`${directory}/${generation}.json`)]));
}

// The claim is written before pgBackRest runs, so a failed expiry spends its
// pass and waits for the next drill: storage, never recoverability. Every
// hold on every path is decided here, before any path changes.
function expiryClaim(args) {
  const values = argumentsFor(args, [...EXPIRY_PLAN_ARGUMENTS, "drill-root", "claim", "superseded-info-dir"]);
  const { info, generations, repository, supersededPaths, actions } = expiryPlan(values);
  const expiring = actions.filter(({ action }) => action === "expire").map(({ generation }) => generation);
  const supersededInfos = readSupersededInfos(values["superseded-info-dir"], expiring);
  const drill = authorisingDrill({
    records: drillRecordNames(values["drill-root"]).map((name) => readJson(`${values["drill-root"]}/${name}`, 16 * 1024)),
    project: values.project,
    info,
    now: values.now,
    claim: existsSync(values.claim) ? validateExpiryClaim(readJson(values.claim), values.project) : undefined,
    repository,
    generations,
    expiringGenerations: expiring,
  });
  for (const [generation, stanza] of supersededInfos) {
    requireRepositoryAvailable(stanza);
    requireBoundAnchor(expiryAnchor(byLabel(stanza), values.now), ` on the superseded path of ${generation}`);
  }
  // A removal confirmed just before a stop may leave the configuration beside its record.
  for (const { generation, state } of supersededPaths) {
    const directory = `${values["superseded-root"]}/${generation}`;
    if (state === "removed" && existsSync(`${directory}/pgbackrest.conf`)) dropSupersededConfig(directory);
  }
  writeDurable(values.claim, serialize({
    format: EXPIRY_FORMAT,
    source_project: values.project,
    drill_target_project: drill.target_project,
    drill_backup_label: drill.backup_label,
    drill_finished_at: drill.finished_at,
    claimed_at: values.now,
    backups_before: byLabel(info).map((entry) => entry.label),
    checked_at: null,
    superseded: expiring.map((generation) => ({
      generation, backups_before: byLabel(supersededInfos.get(generation)).map((entry) => entry.label), checked_at: null,
    })),
  }), { replace: true });
  process.stdout.write(`${[drill.target_project, drill.backup_label, ...RETENTION_OPTIONS].join(" ")}\n${actionsLine(actions)}\n`);
}

const keptSummary = (kept) =>
  `${kept.removed.length === 0 ? "removed no backup" : `removed ${kept.removed.join(", ")}`}; ${kept.oldest} through ${kept.newest} remain with contiguous WAL`;

function expiryCheck(args) {
  const values = argumentsFor(args, ["before", "after", "listing", "claim", "project", "now"]);
  if (!PROJECT.test(values.project) || !isUtcSecond(values.now)) refuse("invalid arguments", 64);
  const claim = validateExpiryClaim(readJson(values.claim), values.project);
  const kept = requireRetainedWindow({
    before: readInfo(values.before),
    after: readInfo(values.after),
    listing: readBounded(values.listing, MAX_LISTING_BYTES),
    required: { label: claim.drill_backup_label, role: "drill-verified backup" },
    now: values.now,
  });
  writeDurable(values.claim, serialize({ ...claim, checked_at: values.now }), { replace: true });
  process.stdout.write(`${keptSummary(kept)}\n`);
}

/** One superseded path's record, read from the project that keeps it. */
function supersededPathRecord(values) {
  if (!PROJECT.test(values.project) || !IDENTIFIER.test(values.generation) || !isUtcSecond(values.now)) {
    refuse("invalid arguments", 64);
  }
  const directory = `${values["superseded-root"]}/${values.generation}`;
  return { directory, record: readSupersededRecord(directory, values.generation, values.project) };
}

// A superseded path keeps its newest backup, which the successor marked, and
// the WAL it archived until the move, through the archive's maximum before
// the trim.
function supersededExpiryCheck(args) {
  const values = argumentsFor(args, ["generation", "before", "after", "listing", "claim", "superseded-root", "project", "now"]);
  const { record } = supersededPathRecord(values);
  const claim = validateExpiryClaim(readJson(values.claim), values.project);
  if (!claim.superseded.some((entry) => entry.generation === values.generation)) {
    refuse(`the expiry claim does not name the superseded path of ${values.generation}`);
  }
  const before = readInfo(values.before);
  const kept = requireRetainedWindow({
    before,
    after: readInfo(values.after),
    listing: readBounded(values.listing, MAX_LISTING_BYTES),
    required: { label: record.marker_backup_label, role: "backup the successor marked" },
    now: values.now,
    throughWal: archiveRange(before).max,
  });
  writeDurable(values.claim, serialize({
    ...claim,
    superseded: claim.superseded.map((entry) =>
      entry.generation === values.generation ? { ...entry, checked_at: values.now } : entry),
  }), { replace: true });
  process.stdout.write(`superseded path of ${values.generation}: ${keptSummary(kept)}\n`);
}

/**
 * Records that removal of a superseded path began, once the current path's
 * state after its own expiry still covers the window at the claim. A path
 * whose removal began is finished whatever the window.
 */
function removalGuard(args) {
  const values = argumentsFor(args, ["generation", "current-after", "claim", ...SUPERSEDED_SCOPE_ARGUMENTS, "now"]);
  if (!PROJECT.test(values.project) || !IDENTIFIER.test(values.generation) || !isUtcSecond(values.now)) {
    refuse("invalid arguments", 64);
  }
  const claim = validateExpiryClaim(readJson(values.claim), values.project);
  const { generations, repository, supersededPaths } = supersededScope(values);
  const path = supersededPaths.find((candidate) => candidate.generation === values.generation);
  if (!path || path.state === "removed") refuse(`superseded path ${values.generation} is not due for removal`);
  if (path.state === "removing") return;
  const after = readInfo(values["current-after"]);
  requireRepositoryAvailable(after);
  const [{ action }] = supersededActions({ supersededPaths: [path], info: after, generations, repository, now: claim.claimed_at });
  if (action !== "remove") {
    refuse(`the current repository path no longer holds a bound backup older than the window; superseded path ${values.generation} stays`);
  }
  writeDurable(`${values["superseded-root"]}/${values.generation}/path.json`,
    serialize(validateSupersededPath({ ...path.record, removal_started_at: values.now })), { replace: true });
}

function removalCheck(args) {
  const values = argumentsFor(args, ["generation", "info", "listing", "superseded-root", "project", "now"]);
  const { directory, record } = supersededPathRecord(values);
  if (supersededState(record) !== "removing") refuse(`superseded path ${values.generation} is not being removed`);
  const listingStat = lstatSync(values.listing, { throwIfNoEntry: false });
  const listing = listingStat?.isFile() && listingStat.size <= MAX_LISTING_BYTES ? readFileSync(values.listing, "utf8") : undefined;
  requireRemoved(readInfo(values.info), listing, values.generation);
  writeDurable(`${directory}/path.json`, serialize(validateSupersededPath({ ...record, removed_at: values.now })), { replace: true });
  dropSupersededConfig(directory);
  process.stdout.write(`superseded path of ${values.generation} removed\n`);
}

function main(argv) {
  const [action, ...args] = argv;
  const actions = {
    "stage-secrets": stageSecrets,
    "seal-check": sealCheck,
    "ceremony-open": ceremonyOpen,
    "ceremony-resume": ceremonyResume,
    "ceremony-backup": ceremonyBackup,
    "replacement-preflight": replacementPreflight,
    "successor-marker": successorMarkerAnnotations,
    "superseded-record": supersededRecord,
    "superseded-close": supersededClose,
    "staged-config-check": stagedConfigCheck,
    "generation-repository-check": generationRepositoryCheck,
    "seal-header": sealHeader,
    "generation-check": generationCheck,
    "mark-check": markCheck,
    "backup-binding": backupBinding,
    mark: markRecord,
    select: restoreSelection,
    plan: restorePlan,
    "replay-check": replayCheck,
    "repository-check": repositoryCheck,
    "restored-marker": restoredMarker,
    "archive-guard": archiveGuard,
    "repository-verify": repositoryVerify,
    "superseded-actions": supersededActionsPlan,
    "expiry-claim": expiryClaim,
    "expiry-check": expiryCheck,
    "superseded-expiry-check": supersededExpiryCheck,
    "removal-guard": removalGuard,
    "removal-check": removalCheck,
  };
  if (!Object.hasOwn(actions, action)) refuse("invalid action", 64);
  actions[action](args);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    // Parser and filesystem errors can carry private bytes or paths.
    const known = error instanceof Refused;
    process.stderr.write(`pitr-recovery: ${known ? error.message : "recovery input was unavailable or unsafe"}\n`);
    process.exitCode = known ? error.status : 78;
  }
}
