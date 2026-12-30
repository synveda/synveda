---
title: "OPS-5: Backup/restore & DR"
labels:
  - epic:OPS
  - phase:4
size: M
---

# OPS-5: Backup/restore & DR

**Epic:** OPS — Deployment & operations · **Phase:** 4 · **Size:** M

## Problem and evidence

No encrypted off-host application recovery has been proved. Disposable and
local drills establish tooling and mechanics only. The local KEK, or an
externally owned Helm Secret, must be restored with the database. This is a
P0 gap in [production readiness](../PRODUCTION_READINESS.md).

### Selected recovery mode (2026-10-22)

[ADR-0154](../adr/adr-0154-joint-pitr-recovery-and-kek-custody.md) selects
pgBackRest PITR for bundled Compose PostgreSQL 17, the first supported
self-installed shape, with local file-backed key custody. The `synveda` and
`keycloak` databases share that cluster and its WAL stream, so one recovery
target restores product and identity state at the same point without pausing
writers. The paired logical tools from ADR-0112 remain a planned-interruption
fallback and are never called PITR. CNPG/Barman
([ADR-0122](../adr/adr-0122-provider-owned-object-store-backup-seam.md))
applies only to an actual CNPG deployment. Customer-operated PostgreSQL keeps
its own recovery service and owner.

### Owner decisions (2026-11-01)

The owner accepted these values for the first small-team offer. They are the
pass criteria for the live drill below, not claims about any current release.

| Decision | Value |
| --- | --- |
| RPO | 15 minutes, under the definition in [Limits of this evidence](#limits-of-this-evidence) |
| RTO | 4 hours, under the same definition |
| Destination | An S3-compatible bucket in the customer's own account, with object lock enabled |
| Point-in-time window | 14 days |
| Key custody | The local file-backed KEK and sealed per-generation recovery bundle, held offline by a custodian the customer names; the KEK is replaced yearly through the existing KEK replacement ceremony. No cloud KMS for this offer. The custodian key lives on the isolated restore host (chosen 2026-12-21) |
| Drill cadence | `pitr-drill.sh` weekly (monthly until 2026-12-21), each pass followed by window expiry; a manual isolated restore with public-API acceptance quarterly |

What these values require of the current mechanism:

- The fixed 60-second `archive_timeout` sits well inside the RPO, so the drill
  measures achieved RPO rather than tuning it.
- Compose takes full base backups only on demand and never expires them. The
  window needs a scheduled base backup, at an interval whose WAL replay keeps
  restore inside the RTO, and an explicit expiry step that keeps every
  generation needed to reach any instant in the last 14 days and never removes
  the newest verified generation.
- Archive push, base backup and that expiry step must be qualified against a
  bucket with object lock and its required versioning.
- The automated RTO excludes fetching the custody bundle, so the quarterly
  manual restore also times custodian retrieval.
- While weekly drills pass, erased content in backups becomes eligible for
  removal within about 24 days; S3 sets no deadline for the removal itself. A
  restore to an earlier instant brings it back. TEN-5 owns re-applying
  completed erasures after a restore.

### Owner decisions (2026-12-20 and 2026-12-21)

| Decision | Value |
| --- | --- |
| Custody under a schedule | Seal one custody generation per change to an escrowed entry; scheduled backups bind to it |
| Base-backup interval | Daily full backup |
| Object lock | Compliance mode, at least the window plus one interval; 16 days while each backup completes within a day of its scheduled start |

The drill cadence and custodian key rows above also changed on 2026-12-21.
[ADR-0154 amendment 1](../adr/adr-0154-joint-pitr-recovery-and-kek-custody.md) records the mechanism.
Custody generations, scheduled bound backups, restore under generations,
the drill's full-repository `verify`, window expiry on the current
repository path, the drill's verify of each superseded path, and the
expiry and removal of superseded paths are implemented in source (see
Implemented, 2026-12-23, 2026-12-26 and 2026-12-29). Still to do:
- a local object-lock rehearsal, including what removal leaves on a locked
  bucket;
- sizing the full verify: it runs one pgBackRest process under the one-hour
  bound, and `--process-max` is not set, because a standalone verify on a
  source would share the live database's CPUs.

Incident ownership remains open.

### Authoritative recoverable state

| State | Where | Recovery |
| --- | --- | --- |
| Schema lineage and head, migration ledger | `synveda` database `_sqlx_migrations` | bound in the custody header (head and ledger SHA-256); `migration-check` after restore |
| Tenants, scopes, grants, Knowledge items/revisions/sources, Sessions and events, Capture batches/candidates, VedaFlow objects/proposals/refs, operations/outbox, Configuration and policy packs | `synveda` database, forced RLS | WAL replay to the target |
| Tenant audit chains | `synveda` database | frozen prefix compared after restore; new appends verified |
| Deployment and tenant data-key envelopes | `deployment_keys`, `tenant_keys` | every generation must name and open under the escrowed KEK |
| KEK and reference | project secret files | custody bundle |
| Identity provider state (realm, users, clients, sessions) | `keycloak` database, same cluster | same WAL stream and target |
| Keycloak convergence credential and cluster role credentials | project secret files | custody bundle (a physical copy carries the source roles) |
| Repository cipher passphrase | `pgbackrest.conf` | custody bundle; bucket credentials are reissued by the bucket owner |

Rebuildable or non-authoritative state is not restored as truth. That covers
pgvector HNSW indexes and embedding sidecars (rebuilt or converged by the
worker), planner statistics, the optional Apalis transport database (product
operation/outbox rows stay authoritative), browser-acceptance receipts and
Prometheus data. External OIDC providers and directories remain external
recovery dependencies with their own owners.

### Implemented (2026-10-22, source)

Custody generations (2026-12-23, below) replaced this list's per-backup seal
and full `verify`.

- `pitr-backup` takes the encrypted full backup without automatic expiry. It
  then seals a per-generation `custody.svrc` under a separate custodian key
  using the existing envelope (`synveda kms custody seal|open|verify`, purpose
  `recovery.custody`). The clear header holds identifiers only: source,
  backup, image references, repository locator, backup label and LSN/WAL
  range, system identifier, server, pgvector, migration head and ledger digest,
  KEK references and custodian label. The header SHA-256 is the envelope row
  key. The command reopens the bundle before publishing it.
- `pitr-mark` records a named restore point once its WAL is archived.
- `pitr-restore` targets only a fresh confirmed project. Before any target
  change it proves custody, image and tenant binding, repository identity, a
  clean `verify` report, and every WAL segment from the base backup to the
  target. It then installs the escrowed credentials, restores with
  `archive-mode=off`, waits for promotion, and reruns authority convergence.
  After that it runs the read-only `migration-check`, the tenant audit/key
  verifier and wrong-key refusal, then the private graph and browser login. A
  restore marker blocks later archiving into the source repository.
- `kek-rewrap` stops the gateway and worker. It runs `synveda kms rewrap`,
  which rewraps every deployment and tenant generation by compare-and-set and
  records content-free `tenant.key.rewrapped` events, then resumes and smokes.
  Fixed 2026-12-27 (ADR-0064 amendment 4): after a rewrap, tenant convergence
  refused the generation-1 provisioning witness, which keeps the reference
  generation 1 was provisioned under, so the next `up` failed. Convergence
  now accepts a witness naming a reference the tenant's recorded rewraps lead
  from. The live KEK ceremony on 2026-12-26 found it.
- `recovery-verify` now refuses any key generation on a KEK reference the
  custody set does not hold.
- `deploy/compose/scripts/pitr-drill.sh` runs one disposable restore drill. It
  writes a JSON record and a Prometheus textfile with result, duration,
  generation age and last success.
- A latent fault in the existing `pitr-backup` was fixed: pgBackRest defaulted
  to a nonexistent `postgres` role in the bundled cluster.

### Implemented (2026-12-23, source)

- `pitr-seal` seals a custody generation once per change to an escrowed
  entry or the repository locator; before it stops writers it refuses when
  neither changed. With the gateway, worker and Keycloak stopped, it records a restore point as the
  generation's position and takes a full backup. It then seals the header
  (identifiers, position and a KEK-keyed entry digest) and the entries,
  reopens the bundle, publishes `custody.svrc` and `binding.json`, binds the
  backup and resumes the writers. A failure after the stop keeps writers
  stopped and the project lock held.
- Scheduled `pitr-backup` needs no custodian key. It refuses before any
  repository write when the entry digest or the repository locator differs
  from the newest generation's, then binds each backup with pgBackRest annotations and a MAC
  under a second KEK-derived key.
- `pitr-mark` refuses until a backup bound to the newest generation exists.
- `pitr-restore` takes `SYNVEDA_CUSTODY_GENERATION`. It selects the newest
  bound backup that ends before the target, refuses a target that needs a
  later generation, and checks the binding, images and repository before
  `verify --set` on that backup. After promotion it requires replay to have
  reached the planned WAL.
- `pitr-drill.sh` records the restored backup label and when the drill passed
  (`synveda-pitr-drill-v2`), and refuses a target that already holds a
  restore.
- Generations sealed by the 2026-10-22 flow cannot be restored; a custody
  root that still holds one is refused by name.

### Implemented (2026-12-26, source)

- `pitr-verify` runs pgBackRest `verify` over the whole repository through
  the project's running PostgreSQL and requires every full backup `info`
  lists, and the archive, to be valid. `pitr-drill.sh` runs it on the
  restored target after the timed restore. A drill passes only when both
  pass; its record (`synveda-pitr-drill-v3`) carries the verify's result and
  duration.
- `pitr-expire` reads drill records from `SYNVEDA_PITR_DRILL_RESULT_ROOT` on
  the source host. The newest must be a pass at most eight days old, naming a
  backup still in `info` and later than the last spent pass; it spends the
  pass before pgBackRest runs, and waits while pgBackRest's anchor is
  unbound or newer than the drill-verified backup. It runs `expire` with
  14-day time retention and no `--set`. Afterwards it requires the newest
  bound backup before the window, every newer backup and the drill-verified
  backup to remain, with contiguous WAL from the oldest retained backup, and
  only then marks the claim checked; an unchecked claim refuses every later
  run until an operator removes it. It exits 75 while it waits and 65 when
  the window lost a backup or WAL, and keeps no project lock in either case.
- The planner tests now run in `make check-compose-contract`; no gate ran
  them before.
- Live, in the microVM on the sealed source, on the final tree:
  `pitr-verify` passed, expiry without a record exited 75, the drill passed
  (restore 412 s under a concurrent gate run, full verify 38 s), the expiry
  it authorised exited 0 and marked its claim checked, the next exited 75,
  and a backup ran afterwards. Two earlier runs on review drafts are kept in
  the [record](../../demos/evidence/ops5-pitr-expiry-drill.json).
- Evidence limit: no sandbox backup is 14 days old, so no expiry removed
  anything. Removal is covered by planner tests on pgBackRest 2.60.2 output
  captured in the sandbox, where `expire --dry-run` with a one-day window
  kept the anchor its invariants require.

### Implemented (2026-12-26, source): KEK ceremony and resumable seals

- `pitr-seal` with `SYNVEDA_KMS_REPLACEMENT_KEY_FILE` and
  `SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE` replaces the KEK inside its writer
  stop: rewrap from the installed KEK after the restore point, then install
  the replacement, then back up, seal and bind. It refuses before the stop
  unless the newest generation escrowed the installed KEK and the database
  names only its reference. `kek-rewrap` refuses while PITR is enabled or
  the project keeps a `pgbackrest.conf`.
- The ceremony records its generation and position in `pitr-ceremony.json`
  right after the restore point. While the record exists, every action that
  could start writers refuses. A rerun of `pitr-seal` finishes the ceremony
  from that position, keeping the rewrap, backup and generation a failed run
  completed, so a failed binding no longer leaves writes resumed with no
  bound backup.
- Owner decision (2026-12-26): the ceremony changes only the KEK and the
  cipher passphrase; database and convergence credentials keep "change, then
  seal", with the documented unrestorable interval. Only the KEK change is
  implemented here; the passphrase's new repository path is still to do.
- A rerun must present the inputs the ceremony opened with (generation,
  replacement KEK by reference and SHA-256, PostgreSQL and product images,
  custodian, custody root), and one run works from a private copy of the
  replacement files, resolved through symlinked parents and held apart from
  the custody root.
- Open (owner's call): a ceremony that fails the same way on every rerun,
  for example `kms rewrap` above its 10,000 custody tenants, can be left only
  by `reset`; nothing abandons a ceremony that has changed nothing yet.
- Evidence: planner unit tests and fake-Docker lifecycle tests for the KEK
  ceremony, a failed backup and a failed binding followed by `down` and a
  rerun, the fence on `up`, `pitr-backup` and a different generation, and
  `reset`.
- Live (2026-12-26, a4seal, gen-2): with the bucket stopped after the
  rewrap and install, the ceremony failed at its backup and kept its record
  and lock; `down` took the lock over, and the rerun skipped the rewrap,
  bound backup `20261226-185109F` at the recorded position and closed the
  record. The fence was not reached live, because the kept lock refused
  first (75). The next `compose-up` stopped at tenant convergence: after any
  KEK rewrap, standalone `kek-rewrap` included, the generation-1
  provisioning witness no longer matches the rewrapped `kek_ref`. That
  defect predates the ceremony and is fixed separately (ADR-0064 amendment
  4).
- Live (2026-12-27, a4seal, with that fix): `compose-up` after the gen-2
  rewrap converged, then a gen-2 backup and the `after-kek` mark. An
  uninterrupted gen-3 ceremony replaced `local:a4seal-kek-2` with
  `local:a4seal-kek-3` (one deployment and one tenant generation rewrapped),
  sealed gen-3 at `0/3C0000C8`, bound `20261227-115157F` and recreated the
  writers in 4 minutes from start to writers running. Disposable drills
  passed with repository verify: gen-1 to `name:before-kek` (288 s), gen-2
  to `name:after-kek` (285 s) and gen-3 at latest (283 s).
- Live (2026-12-27, a4seal, final tree): a gen-4 ceremony to
  `local:a4seal-kek-4`, with the bucket stopped after the install, failed
  at its backup (49) and kept a record holding the replacement's reference
  and SHA-256, the images, the custodian and the custody root, never the
  key. `down` took the lock over; `compose-up` then refused at the fence
  (78); a rerun with another custodian refused (64) naming the recorded
  value; the rerun with the opened inputs skipped the rewrap, bound
  `20261227-122336F` at `0/47000090` and closed the record, and
  `compose-up` converged. Drills passed with repository verify: gen-3 to
  `name:before-kek4` (277 s) and gen-4 at latest (278 s).

### Implemented (2026-12-29, source): superseded path expiry and removal

- Owner decisions (2026-12-29, set with the verify above): a path eligible
  for removal needs no passing verify, and in a chain of moves a path is
  removed only once the current path alone covers the window.
- One rule decides both: once the current path holds a full backup, bound
  to one of its generations, that ended before the window began, every
  superseded path whose successor bound its first backup is removed in the
  same run; until then each is trimmed by the same 14-day time retention,
  and the verify hold applies to the paths being trimmed. One instant
  decides the plan before any path's `info` is taken and again when the
  claim is written.
- Expiry claim `synveda-pitr-expiry-v2` lists each trimmed path's backups;
  an unsettled trim latches the next run (78), like the current path's.
  Removal progress lives in `path.json` instead: the guard records
  `removal_started_at` after re-proving coverage on the current path's
  state after its own expiry, and a removal that stops short exits 74 and
  is finished by the next authorised run whatever the window. Trims run
  before removals, so a removal that stops short never leaves a trim
  unstarted. v1 claims are refused as retired.
- A trimmed path's check requires its marked backup and WAL through the
  archive's maximum before the trim, the WAL archived until the move.
- The `pitr-path` wrapper gains `expire` (time retention only), `list` (the
  root listing) and `remove` (`stop` with no repository option, then
  `stanza-delete` against the one-shot's own empty data volume).
- Removal is confirmed when `info` reports the stanza missing (1, or 3
  where the store keeps directory markers) with no backup or archive, and
  the root listing holds only zero-size keys ending in `/`. The planning
  deviation that read code 3 as incomplete did not survive the probe: the
  sandbox's S3 store never returns 1 after `stanza-delete`, and a
  half-deleted stanza also reports 3, so the listing decides. `removed_at`
  is written before the kept configuration is deleted, so a stop between the
  two leaves a tombstone, which the next claim tidies.
- The reader also refuses a superseded path whose storage overlaps any other
  path's, since removal deletes the whole path; several generations on one
  path, as a KEK-only seal leaves, are one storage.
- Qualified live (sandbox, 2026-12-29, one-shot hardened as `pitr-path`):
  `stop` refuses repository options (31); `stop` then `stanza-delete` exits 0
  without a cluster, also on a stanza whose info files were already removed
  and on a deleted path; afterwards `info` reports 3 and the listing holds
  only directory markers.
- Live (2026-12-29, a4seal, the sandbox's own clock): `pitr-expire` refused
  the v1 claim the verify run left as retired (78, 5 s). Once it was removed,
  the drill that verified both superseded paths authorised one expiry
  (18 s) that trimmed the current path, then gen-4's path (13 full backups)
  and gen-5's (2) through `pitr-path`, removing no backup because all lie
  inside the window, and marked each checked in the v2 claim; the next run
  waited for a new drill (75).
- Live removal (2026-12-30, clock-advanced, not elapsed): a throwaway source
  in a sandbox created with `--guest-clock off` sealed gen-1 on path a, then
  moved to path b (gen-2) and path c (gen-3) at the real clock. With the
  clock advanced 15 days, a gen-3 drill that presented no superseded path
  passed in 304 s, and one `pitr-expire` (9 s) expired the current path's
  older backup, then removed gen-1's path and gen-2's: the bucket kept only
  directory markers under both, and each `path.json` became a tombstone. The
  next run waited for a new drill (75) without starting a `pitr-path`
  one-shot. In the long-lived sandbox the host's clock sync pulled an
  advanced clock back within minutes; the first attempt, on a4seal, ended at
  a drill record spanning the jump, which expiry refused (78) before any
  path changed.
- Probed at the real clock: the rebuilt image's `info`, `list` and `remove`
  arms, run with the `pitr-path` entrypoint and hardening against a
  throwaway stanza; `removal-check` refused their output before removal (74)
  and accepted it after, leaving the tombstone.
- Evidence: planner unit tests (record states, tombstones, overlap by
  storage, the actions at the window's boundary second, chains, unclosed
  records, removing paths, trims first, claim v2 and the latch, the bound
  anchor on a trimmed path, the WAL tail, the removal guard and the removal
  check matrix, the tombstone order) with each property's mutation failing a
  test, and fake-Docker lifecycle tests (a trim after a move, in order after
  the current path; a removal that stops short at 74, waits for the next
  drill and completes to a tombstone; a removed path left alone).

### Implemented (2026-12-29, source): superseded path verify

- Owner decisions (2026-12-29): expiry and removal of superseded paths land
  after this verify, in two PRs; a failed or missing superseded verify holds
  expiry on every path (75) but leaves the drill passed; a path eligible for
  removal will not need a passing verify; in a chain of moves, a path is
  removed only once the current path alone covers the window.
- `pitr-drill.sh` takes `SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR`, holding
  only `<generation>.conf` files (78 otherwise, before the restore). After a
  passing restore and full verify it runs `pitr-verify` per file with
  `SYNVEDA_PITR_VERIFY_GENERATION` and `SYNVEDA_PITR_VERIFY_CONFIG_FILE`:
  the generation's custody bundle is opened, the staged configuration must
  name that generation's repository with the escrowed passphrase, and a
  `pitr-path` one-shot runs `info` and a `verify` without `--set` (the new
  `verify-all` arm). Drill record `synveda-pitr-drill-v4` adds
  `superseded_verify`, and expiry refuses v3 records as retired. The textfile
  gains per-generation success and duration gauges. The drill drops
  trailing slashes from the directory and refuses more than 64
  configurations, so a record stays inside the 16 KiB expiry reads.
- `pitr-expire` reads `pitr-superseded/` before any claim: each record must
  name a generation and successor the custody root holds (78), its stored
  configuration must name that generation's repository and not overlap the
  installed one, and the authorising drill must list a passing verify of
  every path (75). `superseded-record` refuses a record another successor
  wrote (73), which a reset into a new custody root could leave.
- Evidence: planner unit tests (record v4 and the retired v3, the hold, the
  path reader's refusals including an orphan record, the generation check,
  the record collision, and the drill's name refusals, verify loop, record
  and textfile) and fake-Docker lifecycle tests (verify mode after a move
  and from a restored target, a corrupt path, a configuration of another
  path refused before any one-shot, the hold, and the real-Compose render
  of `pitr-path` beside the custody opener).
- Live (2026-12-29, a4seal, final tree): gen-6 drills at latest presented
  the configurations `pitr-superseded/` kept for gen-4 (`/synveda/a4seal`)
  and gen-5 (`/synveda/a4seal-5`). With gen-5's passphrase edited, the drill
  passed in 290 s; gen-4's path verified 13 full backups in 15 s and gen-5
  was refused in 2 s because its passphrase differs from the escrowed one.
  With both as kept, the drill passed in 284 s and gen-5's path verified 2
  backups in 5 s. On the source, `pitr-expire` refused a v3 record as
  retired (78), held on the drill that failed gen-5 (75), and expired on the
  drill that verified both (0, nothing yet outside the window).

### Implemented (2026-12-29, source): repository move

- Owner decisions (2026-12-28): the move lands before expiry, removal and
  drill verification of superseded paths, and a production move waits for
  them; a rerun matches the replacement by SHA-256; a restored target's
  marker covering only the source paths known at its restore is a
  documented limit.
- `pitr-seal` takes `SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE`, checks it as the
  installed file, refuses storage overlapping any generation's (78) and,
  before the writer stop, runs `info` through the `pitr-path` one-shot: the
  path must report "missing stanza path" (73 otherwise). Without a
  replacement, a seal, scheduled backup or mark refuses an endpoint, port,
  bucket or path change (78), and a seal refuses a cluster other than the
  newest generation's.
- Inside the stop, `check` puts the ceremony position on the superseded
  path, its newest full backup is annotated with the successor's position
  and generation, and `pitr-superseded/<generation>/` receives the
  superseded configuration and `path.json` (`synveda-pitr-superseded-v1`).
  The replacement is installed by rename and PostgreSQL recreated to stage
  it; the stanza is created and checked on the new path before the KEK
  rewrap. Restore treats the annotation as a boundary. Ceremony record v2
  holds both configurations' digests, and a rerun resumes before or after
  the switch by which one is installed.
- Evidence: planner unit tests (address and overlap rules, preflight on the
  shapes pgBackRest 2.60.2 printed, record v1 normalisation, resume phases,
  successor boundary, superseded record) and fake-Docker lifecycle tests
  (refusals before the stop, a marker failure before the switch, a stanza
  failure after it, mismatched reruns, a move with a KEK replacement
  interrupted before its rewrap, and the real-Compose render of
  `pitr-path`).
- Live (2026-12-29, a4seal, final tree): an uninterrupted gen-5 move from
  `/synveda/a4seal` to `/synveda/a4seal-5` reached the end of its bound
  backup 18 s after the gateway stopped, the PostgreSQL recreate included.
  The gateway ran again after 6 min 19 s; the rest was the writer restart,
  and `compose-up` alone took 6 min 28 s later in the run. The host ran the
  local test suite throughout, so these times are not comparable with the
  4-minute gen-3 ceremony. A scheduled backup then bound to gen-5 on the
  new path.
  A gen-6 move with a KEK replacement to `/synveda/a4seal-6`, with the
  bucket stopped once the replacement was installed, failed at the new
  path's stanza (49) with the retiring KEK still installed and a record
  holding no passphrase. Reruns without the replacement and with gen-5's
  configuration were refused (64); the rerun with the opened inputs resumed
  after the switch and finished in 19 s, and `path.json` for gen-4 and
  gen-5 each name their successor's first bound backup. With the full
  custody root, a drill of gen-4 at latest was refused (78); with a custody
  root holding only gen-1 to gen-4, the annotation alone refused it the same
  way. Drills passed for gen-4 to `name:before-move5` on the superseded path
  (347 s) and gen-6 at latest on the new path (317 s). On a scratch path, a
  passphrase edited in place made `stanza-create`, which the seal runs
  before the writer stop, fail (95, "unable to load info file").

### Implemented (2026-12-28, source): every generation's repository path

- Owner decisions (2026-12-28): the cipher change lands in two PRs, this
  one working with one path per project; the operator presents a replacement
  `pgbackrest.conf`; any path, bucket or endpoint change goes through the
  ceremony; the weekly drill verifies each superseded path still in the
  window.
- `pitr-expire` reads the custody root, refuses (78) when the configured
  repository is not the newest generation's, and authorises only on the
  newest pass of a generation on that repository, while the newest record
  on any repository must still be a pass. The record's generation names the
  path its drill verified, so drill records keep their format.
- The restore marker (`synveda-pitr-restored-v3`) lists every generation's
  repository, and the archive guard refuses a target path equal to, inside
  or holding any of them on the same endpoint and bucket.
- A configured repository path has one spelling; sealed locators keep
  theirs and compare canonically. A seal refuses a path nested in or holding
  another generation's.
- Evidence: planner unit tests (overlap, path grammar, nested seals, expiry,
  marker and guard) and the fake-Docker restore and expiry lifecycle tests.
- Live (2026-12-28, a4seal): `compose-up` converged on gen-4's rewrapped
  KEK. A drill of gen-4 at latest passed with repository verify (282 s) and
  kept its target, whose marker listed `/synveda/a4seal`; `pitr-backup` on
  that target refused (78) naming the overlap. `pitr-expire` read the
  custody root and was authorised by that drill's record, removing no
  backup; a newer pass naming a generation the custody root does not hold
  left the next run waiting (75).

### Evidence

- Deterministic: Rust unit tests for custody sealing (wrong key, replaced
  header, transplanted body, truncation, closed names) and rewrap planning.
  A store DB test covers tenant-scoped compare-and-set under RLS. The planner
  unit tests use captured pgBackRest 2.59.1 output. Fake-Docker lifecycle
  tests cover backup/seal, mark, restore order and pre-mutation refusals, the
  restored-source archive guard and `kek-rewrap`. The full Compose gate passes
  (see the [record](../../demos/evidence/ops5-pitr-custody-rehearsal.json)).
- Native: on this Windows host, `synveda kms rewrap` against a fresh
  PostgreSQL 17.11 fixture rewrapped two tenant generations, refused a third
  KEK reference, was idempotent and appended one `tenant.key.rewrapped` event.
  `recovery-verify` then refused the retiring KEK.
- Local two-point rehearsal (`scripts/ops5-joint-custody-drill.sh`,
  2026-10-22, Docker Desktop on Windows 11). It used the source `pitr` image,
  a pinned local S3 server over private-CA TLS, the real product schema
  through a source CLI image, tenant keys and audit, and a stand-in identity
  database in the same cluster. Restores to `point-1`, `point-2` and `latest`
  reproduced 1/2/2 tenants and identity rows `1`/`1,2`/`1,2,3`. The frozen
  tenant audit prefix matched byte for byte, a new append verified, and the
  unarchived identity row 4 was absent. Rewrap on the restored copy passed
  and the retiring KEK was refused. Eight faults were refused with
  content-free diagnostics before any target state changed: wrong custodian
  key, wrong passphrase, expired credential, untrusted CA, unrecorded mark,
  missing WAL, corrupt object, and reuse after an interrupted restore. No
  restored target archived to the source repository. Custody open to
  promoted-and-verified took 26 seconds per target on this tiny database.
  That is the database-layer interval only. The repository and restore
  one-shots ran with the Compose service's read-only, dropped-capability
  hardening.
- Local application drill (2026-10-22, same host, source-built images; see
  the [record](../../demos/evidence/ops5-pitr-application-drill.json)). It
  used the real `compose.sh` actions against Docker Engine 29.7.2 and a local
  private-CA S3 server. The source was brought up with the full graph
  (gateway, worker, Keycloak, proxy), and a public-API seed was run.
  `pitr-backup` sealed custody gen-1, then `pitr-mark` recorded `point-1`
  (tenant audit head 245) and `point-2` (head 309). Further writes reached
  head 377 before the source PostgreSQL was killed and the graph taken down.
  `pitr-restore` then ran into two fresh projects. `name:point-1` restored
  head 245 exactly and reached browser login in 391 seconds. `latest`
  restored head 309 exactly in 439 seconds, so the 14 seconds of unarchived
  writes (heads 310–377) were lost, as the RPO definition predicts. On each
  target the key opened and the wrong key was refused, and `migration-check`
  passed without writes. The original administrator signed in, the six
  applied proposals were listed, and an audited workspace scope was created
  through the public API; `audit verify` stayed valid. Wrong custodian key,
  unrecorded mark and wrong confirmation were refused live before any target
  volume existed. `down` and confirmed `reset` worked on a restored target.
- Defects the application drill found and this branch fixes:
  - Docker Engine 29 stamps `enable_ipv4`/`enable_ipv6` on networks, which
    made the network preflight refuse every action on an existing project.
  - Only one of the two bootstrap services that build the shared PostgreSQL
    tag selected the `pitr` target, so PostgreSQL could start without
    pgBackRest.
  - The restored-source archive guard also blocked `config`, `down` and
    `reset`.
- pgBackRest findings that shaped the design: `verify` reports neither a
  missing middle WAL segment nor fails for some corrupt objects. A restore to
  `latest` across a gap promotes silently at the gap. A named target beyond a
  gap fails only after the target volume is filled.
- Restored-target acceptance (2026-12-21, source-built images in an Ubuntu
  24.04 arm64 microVM with Docker Engine 29.10.2; see the
  [record](../../demos/evidence/ops5-restored-target-acceptance.json)). A
  fresh development project passed `make compose-acceptance`. Deleting only
  its `browser-acceptance-state` volume reproduced both drill failures, at the
  same stages and for the cause given under the limits below. `make
  compose-restore-acceptance` passed on the source and again on that empty
  volume. It found the fixture in server state and composed fresh context that
  selected the reviewed revision. A fresh Knowledge change waited for review,
  the reviewer approved it and the author applied it. In a direct
  `verify-restored --json` run on the source, the apply's own audit event
  (382) fell between verified chain heads 366 and 386.

  The same microVM then ran it on a PITR-restored target. The S3 store was a
  SeaweedFS server in that guest, reached over TLS through a private CA. A
  second fresh source passed `make compose-acceptance` with archiving on, then
  `pitr-backup` sealed generation `gen-1` and `pitr-mark` recorded `point-1`.
  `pitr-restore` into a fresh target stopped recovery at `point-1`, opened the
  tenant key from custody at audit head 327 and refused a wrong key. On that
  target, `make compose-restore-acceptance` passed; it prints only its result.
  A second, direct `verify-restored --json` run found the ten fixture IDs, all
  written during the source's acceptance, and its own change (383) fell
  between verified heads 368 and 385. The archive guard refused a smoke that
  would have archived to the source repository.

  The run found and fixed one defect: `pitr-backup` refused to start before a
  mark root existed, though only `pitr-mark` creates that root, so a first
  backup with the default roots failed.
- `pitr-drill.sh` rerun (2026-12-21, the same microVM and store, main at
  b7fbf193; see the [record](../../demos/evidence/ops5-pitr-drill-rerun.json)).
  It restored `gen-1` to `latest` into a disposable target. Both authority
  bootstraps ran as `run --rm` one-shots and passed, and so did
  `migration-check`, the key verifier and wrong-key refusal. The drill then
  failed at Keycloak realm convergence, which passed about 278 seconds after
  it started, 23 seconds after its health budget ran out. The restore kept the
  project lock, so the drill could not remove its target; an operator
  recovered the lock and removed it. The recorded 555 seconds include a
  206-second image rebuild.
- `pitr-drill.sh` pass (2026-12-22, the same microVM, store and generation,
  main at 868bac36 with the two fixes below; see the
  [record](../../demos/evidence/ops5-pitr-drill-pass.json)). The drill
  restored `gen-1` to `latest`, passed every check and browser acceptance in
  289 seconds, and removed its target; the record and textfile show a pass
  and a removed target. Convergence fitted inside the old budget this time,
  so the run does not show the longer start period was needed. A second run,
  with the guest copy's convergence health check shortened to force the
  failure, failed at the full-graph start as intended; the drill's `down`
  took over the kept lock, `reset` followed, and the record shows a failed
  drill with its target removed.
- pgBackRest 2.60.2 pin (2026-12-23, the same microVM; see the
  [record](../../demos/evidence/ops5-pgbackrest-2-60-2-rehearsal.json)).
  The pin moved from 2.59.1, whose reads of the repository at a target time
  fail once a prefix holds more than a thousand object versions. Both local
  rehearsal scripts passed on the new image; the two-point rehearsal restored
  `point-1`, `point-2` and `latest` and refused all eight faults.
  `pitr-drill.sh` then restored `gen-1`, which 2.59.1 wrote, through the
  lifecycle in 536 seconds and removed its target.
- Object lock on the pinned SeaweedFS 4.47 (2026-12-23, an ad hoc probe, not
  committed). A lock-enabled bucket turned versioning on and applied a
  default compliance retention. A plain delete wrote a delete marker. Deleting
  a locked version and shortening its retention were both refused, and the old
  version stayed readable. A lifecycle rule for noncurrent versions and
  expired delete markers was accepted, though its effect was not observed.
  Version listing paginated past 1000 entries under one prefix. Unlike S3,
  the server accepted an upload without `Content-MD5` or a checksum header,
  so the rehearsal cannot show that pgBackRest sends one.
- Custody generations (2026-12-23, the same microVM; see the
  [record](../../demos/evidence/ops5-custody-generations-rehearsal.json)).
  Planner tests pin known-answer vectors for the entry digest and binding MAC,
  which an independent implementation reproduced, and fake-Docker lifecycle
  tests cover the ceremony, scheduled backups, marks and selection with their
  refusals. The two-point rehearsal sealed `gen-1` with writers stopped,
  bound one backup and left a second unbound. It restored all three targets
  from the bound backup in 25 to 27 seconds and refused nine faults,
  including a forged annotation. A segment removed after planning ended a
  `latest` replay at `0/9000000` short of the planned WAL, and the restore was
  refused after promotion. Through Compose on a fresh source project,
  `pitr-seal` created the stanza and sealed `gen-1` in 253 seconds, a
  scheduled `pitr-backup` without the custodian key bound a second backup,
  and `pitr-drill.sh` restored a mark from that newer backup in 286 seconds
  and removed its target. Earlier passes on an existing source sealed `gen-2`
  and restored two more marks. That source's first generation, sealed in the
  earlier format, cannot be restored and was moved out of its custody root.

### Limits of this evidence

The two-point rehearsal did not start the gateway, Keycloak or browser; it
drove the planner, restore wrapper, CLI and metadata SQL directly. The
application drill ran `pitr-backup`, `pitr-mark`, `pitr-restore`, `down`,
`reset` and `pitr-drill.sh` against real Docker. `kek-rewrap` as a Compose
action has still run only against fake Docker; the rehearsal rewrapped
through the CLI. The application drill is a partial pass with these results:

- The product's own public-API demo verifier (`product-demo.mjs seed` and
  `verify`) failed on both restored targets, at the `product-demo` and
  `retry-review` stages. Login, `whoami`, proposal listing, an audited scope
  create and `audit verify` passed instead.

  The cause was isolated on 2026-12-21. The demo keeps its client receipt on
  the project's `browser-acceptance-state` volume, which `down` removes and a
  restore into a new project starts empty. `seed` then starts a new receipt and
  replays its stored responses up to the source Session. It then appends the
  fixture finding to that Session, which capture had already ended, and the
  gateway refuses with 409. `verify` refuses the partial receipt. No restore
  action runs the demo, so no shipped path fails. On restored targets, `make
  compose-restore-acceptance` replaces it: it reads no receipt and uses fresh
  idempotency keys for its writes.
- The first live `pitr-drill.sh` run failed after its pgBackRest restore. Compose
  `up --wait` ended with the one-shot `keycloak-database-bootstrap` exiting 0,
  and the script recorded the failure correctly. The same step passed in the
  two direct restores.

  The cause was found on 2026-12-20. When `up --wait` names only a one-shot,
  Compose waits for it to be running or healthy, not completed:
  - It refuses a one-shot that has already exited 0. On Compose 5.5.0 an
    immediate one-shot failed 20 runs of 20.
  - It returns while a slower one-shot is still running, and never checks its
    exit status. A one-shot that slept 4 seconds, then exited 3, returned 0
    after one second.

  The PITR restore and the logical restore smoke now run both authority
  bootstraps with `run --rm`, as the evaluation launcher's restore already
  did. A restore stops at the first failed bootstrap.
- Keycloak realm convergence took about 4.5 minutes, past its 4.25-minute
  health budget. The drill raised the retries in its copy only. The
  2026-12-21 rerun (above) overran it too; the budget is now 15 minutes
  (below).
- Index readiness has not been checked on a restored target.

The local S3 server is not off-host custody. No
owner-selected RPO/RTO, retention or drill cadence existed when it ran; the
owner decisions above now set them. RPO is defined as
commits after the last archived WAL segment at the loss instant, bounded by
`archive_timeout` (60 seconds in Compose, 10 in the rehearsal). RTO is defined
from the first restore command to promoted and verified, then on to browser
login for the application drill. Both exclude fetching the custody bundle and
reconciling identity. Neither is a target.

### Remaining live gate

Inputs that only the owner can supply:

1. one approved S3-compatible bucket and region (AWS S3 or compatible) with
   object lock enabled, a backup credential and a read-only restore
   credential, and its CA if private;
2. a retained-key custodian who holds the custodian key, installs it on the
   isolated restore host and moves each `custody.svrc` off-host;
3. an authorised isolated restore host or project with no access to the
   source storage.

The RPO, RTO, window and cadence the drill must meet are the owner decisions
above.

The published reference and consumer bundles do not yet carry the `pitr`
PostgreSQL image, its overlays or `pitr-recovery.mjs`, so this path runs from
a source checkout. Shipping it in a release is separate OPS-12 work that needs
publication approval.

Then, on a supported Linux host with the source `pitr` image and a product
image from this source:

```sh
export SYNVEDA_PITR_ENABLED=true SYNVEDA_RECOVERY_CUSTODIAN=<custodian>
export SYNVEDA_RECOVERY_CUSTODY_KEY_FILE=/custodian/synveda-custody.key
export SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance
make compose-acceptance                            # source with product state
SYNVEDA_CUSTODY_GENERATION=gen-1 make compose-pitr-seal
# write product state 1 through the public API, then
SYNVEDA_PITR_MARK=point-1 make compose-pitr-mark
# write product state 2, then
SYNVEDA_PITR_MARK=point-2 make compose-pitr-mark
make compose-down                                  # source storage unavailable from here
# on the isolated target, once per point (fresh suffix and /24 each time):
SYNVEDA_PITR_TARGET=name:point-1 SYNVEDA_RESTORE_SOURCE_PROJECT=<source> SYNVEDA_CUSTODY_GENERATION=gen-1 \
  SYNVEDA_CONFIRM_RESTORE=<source>:gen-1:<target> make compose-pitr-restore
make compose-restore-acceptance                    # same target selectors
```

Before that run, `pitr-drill.sh` had to pass live. The weekly drill gates
expiry, so two drill findings were prerequisites. Both are fixed in source
(2026-12-22), and the drill then passed live (above):
1. Keycloak realm convergence overran its health budget. Every start that
   creates the convergence container now has the evaluation bundle's
   15-minute start period
   ([Upgrade and rollback discipline](OPS-6.md#new-convergence-containers-share-the-evaluation-start-budget-2026-12-22)).
2. A restore that failed after its first mutation kept the project lock, so
   neither the drill nor `down` could remove the target. Retention is
   unchanged; `down` or `reset` on the same Docker endpoint now takes over a
   lock kept after a definite Docker failure under the rules in the
   [Compose guide](../../deploy/compose/README.md#logical-backup-and-isolated-restore),
   and lifecycle tests cover the takeover and each refusal. The drill now
   names a target it could not remove, shows the `down` and `reset` output,
   exits non-zero and writes `synveda_pitr_drill_target_removed`.

The narrow acceptance criterion still unmet is this. Against the owner's
bucket and custodian, restore both marks into isolated targets whose source
storage is unavailable. Then, through ordinary public APIs, log in, open
sealed data, read the exact Knowledge revisions and sources, compose context
and complete one governed mutation. Verify forced RLS, the frozen audit
prefix, new appends and index readiness. Record achieved RPO and RTO under the
definitions above, then run `pitr-drill.sh` on the owner's schedule. OPS-5
stays open, and no DR claim is made, until that passes. The Helm/CNPG route
keeps its separate live qualification below.

## Scope

- Encrypt and retain PostgreSQL base backups plus WAL in an owner-selected
  object store for the installed-host and Helm deployment shapes in scope.
- Restore to a chosen point into an isolated deployment with the exact schema
  epoch, deployment key and tenant-key custody material.
- Verify tenant admission, immutable Knowledge heads/history, session and
  capture state, VedaFlow refs, forced RLS inventory and the complete audit
  prefix after restore.
- Rebuild or verify derived pgvector indexes and report readiness only after
  the restored service passes its post-restore checks.
- Automate a recurring drill and measure achieved RPO/RTO.

## Non-goals

- No invented RPO/RTO, retention or legal-hold policy.
- No multi-region active/active or residency failover.
- No backup of an unrecoverable database without its key material.
- No destructive retention cleanup before at least one restore has verified
  the retained generation.
- No KMS/HSM framework until a customer selects a provider.

## Architecture seam

Postgres remains the durable source of truth. Deployment tooling schedules and
restores backups. Key custody stays outside the database and the bucket, as
[ADR-0094](../adr/adr-0094-context-platform-key-and-secret-plane.md) and
ADR-0154 require. Post-restore verification uses existing schema, RLS,
Knowledge, audit and key checks. It must not bypass the gateway for
application acceptance.

## Acceptance criteria

- Encrypted base backup plus WAL restores to selected instants before and
  after committed writes, within documented RPO/RTO.
- Correct database/key pairs start and open sealed data; missing, stale or
  wrong keys fail closed with actionable diagnostics.
- A frozen audit prefix verifies byte-for-byte before backup and after restore,
  and new events append to the same valid chain.
- Public-API acceptance proves Sessions, Knowledge, context and governed
  mutation against the restored deployment.
- Restore recreates no cross-tenant visibility and every tenant table remains
  enabled and forced RLS.
- A scheduled isolated drill publishes age, duration and result metrics and
  alerts on missed or failed evidence.

## Required tests

- PITR tests across multiple write points and a failed/incomplete backup.
- Joint database/KMS restore, wrong-key and lost-key tests.
- Restore followed by RLS adversarial, audit verification and index search
  checks.
- Corrupt archive, expired credential, object-store outage and retention-race
  fault injection.
- Weekly production-shaped drill outside the source cluster, followed by
  guarded window expiry.

## Rollout and rollback

Enable backups in a non-production deployment, restore them independently, then
stage retention. Keep at least one previously verified generation while
changing format, provider or keys. Rollback disables new scheduling without
deleting valid backups; restoration never writes into the source deployment.

### Helm/CNPG route

ADR-0122's opt-in CNPG chart seam binds an operator-owned Barman Cloud
ObjectStore as WAL archiver and renders a ScheduledBackup. Static render and
refusal tests cover it. It has not been installed or exercised in a live
cluster. The OPS-11 / ADR-0112 Kind drill proved only quiesced logical
archives with original KEK/issuer custody. Qualify it separately with the
same custody and verification checks.

## Dependencies

The owner chose the destination type, custody, window, RPO/RTO and drill
cadence on 2026-11-01 (above). Incident ownership and the concrete bucket,
region and custodian for the qualifying drill remain open. OPS-3 constrains residency;
AUD-3 constrains WORM audit retention; TEN-5 constrains tenant erasure and
legal holds. OPS-15 consumes the drill signals.
