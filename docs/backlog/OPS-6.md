---
title: "OPS-6: Upgrade and rollback discipline"
labels:
  - epic:OPS
  - phase:4
size: S
---

# OPS-6: Upgrade and rollback discipline

**Epic:** OPS — Deployment & operations · **Phase:** 4 · **Size:** S

## Problem and evidence

The pre-1.0 epoch-3 hard cut intentionally refuses older databases and the
Helm gateway still upgrades with Recreate. There is no N-1 compatibility
window, production upgrade/rollback drill or application/database ordering
contract. [ADR-0069](../adr/adr-0069-schema-epoch-and-local-reset.md) governs
the current reset boundary; it is not a post-1.0 migration strategy. The gap
is tracked in [production readiness](../PRODUCTION_READINESS.md).

OPS-11 / ADR-0112 found and fixed concurrent epoch stamping after SQLx released
its migration lock. The existing lock now covers preflight, DDL and stamping
on one owned connection; database tests cover concurrent install and cancelled
stamping, and the Kind drill runs two ordinary migrators. Same-source Helm
updates and retained reinstall preserve identities/content. Public v0.2.0
predates epoch 3 and has no current chart/reference set, so it is not a
supported N-1. The release owner must first supply a published compatible pair;
then run the declared upgrade and failure-recovery matrix. Do not manufacture
compatibility by resetting an existing database.

Published v0.4.0 and v0.4.3 are not a compatible pair: both report epoch 3 and
baseline revision 3, but the latter changes `0001_context_platform.sql`
(`source_payload_hash`). Their published checksums remain immutable; v0.4.0 is
still refused. ADR-0121 selects v0.4.3 as the first forward-upgrade source.
The source candidate restores its exact `0001` bytes and moves CTX-6/CTX-8 DDL
to transactional `0002_context_restart_and_excerpt.sql`. The fast gate pins
both files. OPS-7 / ADR-0126 now appends `0003_one_time_login_ledger.sql`;
the read-only candidate check distinguishes exact `0001`, `0002` and current
`0003` heads. The gateway refuses the earlier heads until migration stamps
`0003`. Head-specific catalogue proofs flank SQLx DDL, with exact-prefix
crash recovery. This is an implementation candidate, not a published upgrade
claim.

An isolated exact-role PostgreSQL run passed 26 focused epoch tests, including
an exact published-baseline SQLx prefix, retained tenant data and baseline
ledger row, exact `0002` advancement, read-only preflight, interrupted-stamp recovery, missing-ledger
preservation and old-catalogue drift refusal. SQLx generated-metadata
verification passes on a fresh three-head database. On 2026-09-30 the full
isolated `bash scripts/db-test.sh` suite passed at `0003`, including the
workspace integration tests, serial authority/tamper checks and all 26 epoch
cases. Its first run exposed a stale two-row count in the concurrent-install
test; that assertion now compares successful ledger rows to the embedded
migrator's length. The corrected full rerun passed and removed its disposable
volumes. This still has not tested a published application binary, populated
audit/key state or a joint restore at `0003`.

On 2026-09-29, a disposable macOS/OrbStack rehearsal used the published
v0.4.3 product image at
`sha256:071bd209cdd26497c3c928949f38a8f2114c49384bea32eb3196952377ab47f3`
and checksum-matched `synveda-reference-0.4.3.tar.gz`. The release's
`SHA256SUMS` passed GitHub attestation verification for the exact release
workflow, tag and source commit `2acc66f02625727b2ccdfe223358468bf10eef85`;
the image digest matched the checksummed release overlay. The published stack
passed its public-API sample, leaving a pending governed proposal. A linked
PostgreSQL/Keycloak/key backup verified, and its independent private restore
recovered 58 audit events, opened the original tenant key, refused a wrong key
and passed browser/OIDC/API/logout acceptance. The sample-specific rerun on
the new browser fixture returned `product-demo failed`; that client-receipt
continuity remains unverified.

The source product image built from
`dc77956b94e0f256125baa49dadbd578db8f861d` with local image ID
`sha256:75107e28325338f5aa4087d13d8330402db2149bb98d619e7e5e523bb8255b08`.
Its read-only check classified the released head as upgradeable while refusing
to serve it. On the restored copy, the old gateway and worker stopped, `0002`
applied, and the candidate's read-only check passed. The published binary
refused the advanced schema. Candidate gateway and worker became healthy from
the exact local image ID; its recovery verifier validated the continuing
81-event audit chain, opened the original key and refused the wrong key. The
published private browser/OIDC/API/logout check passed against the candidate.
A second fresh restore from the same pre-migration set recovered the original
58-event chain and key, refused the wrong key, started the published gateway
and worker, passed its schema check and browser/API acceptance. The migrated
copy and original source were never overwritten.

This is source-candidate, local logical-recovery evidence. It does not prove
the frozen audit prefix byte-for-byte after migration, complete
Knowledge/Skill/proposal continuity, failure injection, production-sized lock
or maintenance time, off-host PITR, Helm ordering or a published N-1/N pair.
Next run those checks against representative data and the OPS-5 off-host
recovery set, then publish and qualify the pair. No old binary may serve the
advanced database; rollback restores the verified recovery set.

The released-byte rehearsal above ended at `0002`, before the OPS-7 login
ledger existed. It is historical evidence for that prefix. On 2026-09-30 a
second isolated macOS/OrbStack rehearsal used the checksum-matched published
v0.4.3 reference archive (SHA-256
`ca95e99e98eab2046a223ba870b7d657591f76762aa4ef6a525eb6942415927a`)
and its pinned product image, then a local source image
`sha256:89c56dd8d63072be5d4c8210c615eb7031a81d285f664340c04965853f8e670c`.
The published public-API sample created one Knowledge item/revision, five
proposals and 52 audit events. A linked PostgreSQL/Keycloak/key recovery set
was verified before stopping all old writers. The source image's read-only
check classified exact head `0001` as upgradeable but unable to serve; after
the declared database/peer bootstrap refreshed its postmaster witness,
`0002` and `0003` applied and the source check passed. The published binary
refused the advanced schema. The current gateway and worker became healthy,
and the released browser fixture passed OIDC, API, logout and post-logout
refusal. The current recovery verifier opened the original tenant key and
refused an unrelated key. A pending login was stored as sealed bytes, survived
a gateway process restart and was consumed once by an IdP-denial callback.

The untouched pre-upgrade recovery set restored into a distinct empty project:
the published binary accepted head `0001`, the original key opened, a wrong
key was refused, and the released browser/OIDC/API/logout check passed.
The SHA-256 digest of all serialized fields of the original 52 audit rows was
identical on that restored copy and the migrated source
(`a6e6b4297dd87f870ab8ef5ce58033421361d2bcee73f54c363be3404171ec7a`).
The source's read-only `retry-review status` found the original Knowledge,
capture and pending proposal. Re-running the published sample, however, hit
an idempotency conflict: its fixed `configuration.create` key carried the
current template document rather than the document submitted before upgrade.
The CPR-45 client now reads and validates the recorded Configuration and
Sessions before resuming, preserving their original version and ownership
without resubmitting a changed body under the same idempotency key. Its rebuilt
browser image replayed the v0.4.3 receipt against the migrated source gateway;
`product-demo.mjs sample` passed and remained `learning_pending`. The sample's
complete Skill/approval journey was not seeded before backup, so Skill
continuity was outside that first drill. This is a
same-host source-candidate drill, not a published N-1/N pair or off-host PITR.

A second isolated v0.4.3 project completed the full four-person demo: reviewed
Knowledge, a distinctly approved Skill version and binding, provenance-bound
context, and a verified audit chain. Its released full-seed browser path exposed
a loopback-origin assumption that the published `sample` path did not have;
the candidate acceptance client now passes the configured origin through every
receipt check. A verified linked recovery set was taken before the source
candidate applied `0002` and `0003`. The upgraded browser read-only receipt
check passed. A new CLI rerun initially conflicted on the old context-run
idempotency key: the new gateway had included omitted optional fields in its
digest. The candidate gateway now preserves the v0.4.3 digest for omitted
options and includes non-default restart/tokenizer/required-revision options.
The rerun then verified the same Knowledge revision, Session-event provenance,
Skill version and binding, context run, and audit chain through public APIs.

An independent restore into an empty project passed the published binary's
browser/OIDC/API/logout check. Tenant-scoped read-only transactions under the
ordinary `synveda_app` role found two Knowledge items, one Skill version, one
binding, six proposals and one context run in both copies. Audit rows 1–384
matched by serialized-row checksum and chain hash between the restored and
migrated databases; each copy appended a different row 385 during its own
post-backup verification. The source and restore volumes and recovery set are retained,
with all containers stopped. This remains one macOS/OrbStack source-candidate
drill, not a published N-1/N pair or off-host PITR. Next recover an in-flight
pending login from a joint `0003` set, inject migration failures, measure
production-shaped locks/outage and run the OPS-5 off-host restore before a
supported upgrade claim.

The published v0.4.3 consumer recovery launcher pins its released product
verifier, which correctly refuses a `0003` database. A head-`0003` candidate
reference bundle was therefore needed to park one login, back up the linked
database/identity/key set, restore into an empty project with that same
candidate, then consume the state once and refuse replay. Repeating the result
with a published compatible N pair remains a separate promotion gate.

That source-candidate drill passed on 2026-09-30. An isolated
`0.4.3-ops6-head3` consumer bundle (archive SHA-256
`3b7eb0f1f3785d389d1d31c66ddc6c417e3ed87706a2c129f587fe47b82ee89a`)
used the prior head-`0003` product image
`sha256:5842486bd6774efa18b56385177e05e51845b044d27b28578cb0a6ef7f442e66`,
local browser image
`sha256:8ae942c79ccdbd47184033f3a2b3b8b5a18987bcdda9d83ea88b5ecbd2a70b8f`,
and the already verified v0.4.3 PostgreSQL, Keycloak and proxy image bytes.
These are local digest aliases with mixed source provenance, not a published
single-source release. The fresh project passed browser OIDC/API/logout
acceptance. A JSON login then left exactly one unexpired 236-byte sealed
`pending_logins` row when read as `synveda_gateway`.

The candidate recovery launcher quiesced the source, verified the linked
PostgreSQL/Keycloak/key backup `before-0003-pending`, and restored it into a
distinct empty project. Recovery verified the five-event audit chain, opened
the original tenant key and refused a wrong key. The restored gateway-role
read found one pending row with 286 seconds remaining after the private stack
became healthy. Its callback opened the sealed state, returned the uniform 401
for a deliberate IdP `access_denied`, and changed the pending-row count from
one to zero. Replaying the same opaque state returned 401 and left zero rows;
a fresh browser OIDC/API/logout flow still passed. Both projects are down with
their installation, database and browser volumes retained; the source also
retains its linked recovery volume. This proves one-time rejection-path state
survival through joint logical restore, not successful in-flight code exchange,
off-host PITR, a published N pair, production-shaped outage or locks. Next
measure lock/outage on representative data, and
repeat with an owner-selected off-host OPS-5 set and published compatible pair.

An exact-role 2026-09-30 failure-injection case installed the published
v0.4.3 `0001` prefix and a tenant, then held a read lock on
`context_candidates` after `0002` had altered earlier tables. It observed
the later access-exclusive DDL wait and separately cancelled the client task
and terminated the PostgreSQL migrator backend. Each interruption rolled
back the earlier `session_context_runs` change, preserved the released SQLx
ledger, marker and tenant, and retried cleanly to `0003`. The full disposable
`bash scripts/db-test.sh` gate passed with all 26 serial epoch cases and
removed its isolated volumes. These two mid-DDL failure points do not measure
a production dataset, application outage, database pod/process crash or
off-host restore. Next size the dataset and outage budget with the deployment
owner, then measure lock waits, migration time and restoration on an isolated
production-shaped copy.

ADR-0153 adds the first extension-package transition to this discipline: the
[retained pgvector ceremony](../DEPLOYMENT_CONTRACT.md#retained-pgvector-transition).
Package replacement and the PostgreSQL restart come first, with the catalogue
unchanged. Both the previous release and the new one admit that state. The
DBA's transactional `ALTER EXTENSION` comes after the application upgrade.
From then on, a release without ADR-0153 refuses readiness and rollback means
restoring the pre-transition recovery set. The `pgvector-transition-*`
database tasks prove each boundary on the published (v0.4.6 `0010` →
`0012`) and portable lineages. Writers are stopped, a cold copy is taken, the
package is swapped on the same volume, an interrupted update rolls back, the
completed update and a restart follow, the prior admission query refuses, and
the copy is restored onto the 0.8.6 package. Exact Knowledge revisions,
retrieval, the audit head and sealed-secret opening match throughout. This is
fixture-tier evidence on Docker volumes. It is not a production-sized dataset,
an off-host restore or a measured outage.

### Published v0.4.6 to v0.4.7 pair (2026-10-23)

v0.4.6 (`58009f38`, published head `0010`, PostgreSQL 17) and v0.4.7
(`42308fd6`, head `0012`) are the first genuine published pair. Both
`SHA256SUMS` files passed `gh attestation verify` for their exact tag, release
workflow and source. The bundles, chart, image manifests and client archives
matched them, and every image was pulled by its published digest. v0.4.7 adds
`0011` and `0012` and swaps the bundled pgvector package to 0.8.7. The
Keycloak version is unchanged at 26.7.2; its image was rebuilt.

[ADR-0156](../adr/adr-0156-quiesced-release-upgrade-and-restore-rollback.md)
and the new [upgrade guide](../UPGRADING.md) define the contract: a closed
compatibility table, a planned interruption with no mixed-version serving, and
a recovery direction for every phase. The source now has these pieces:

- **Writer drain.** When a run would change an installed schema, the migrator
  refuses DDL while any gateway or worker session is connected. It waits up to
  120 seconds first, configurable from 1 to 600 through
  `SYNVEDA_MIGRATION_WRITER_DRAIN_SECONDS`.
- **Lock bounds.** The boundary lock and each migration's lock waits have
  server-side limits of 60 and 10 seconds. A wait past either fails with
  `55P03`.
- **Phase-named errors.** Every failure names its phase, SQLSTATE and
  migration. `db migrate` prints each wait and duration.
- **Helm drain sizing.** The install Job's drain is sized from the longer
  shutdown grace.
- **Installed-host command.** `./synveda-compose upgrade <backup-id>` stops
  writers and backs up with the installed release's own tooling. It runs the
  read-only check before one `migrate`, and resumes from a private receipt.

No migration was added.

Five new exact-role epoch cases pass, and the full serial epoch suite passed
48 of 48 on a disposable PostgreSQL 17.11 fixture with pgvector 0.8.7. The new
cases prove:

- a connected writer holds the upgrade with no DDL, and a late writer is waited
  out;
- an unchanged head reruns beside live writers;
- a held boundary and a held table lock each fail within their bounds and retry
  to `0012`;
- committed `0011`/`0012` with a trailing `0010` stamp is refused for serving
  and is repaired only after writers leave;
- a published stamp ahead of its ledger is refused without writes.

Two existing tests now close their gateway pool before an older-head
migration. The gateway `source_upgrade` test passes. Four fake-engine launcher
tests pass on Linux: ordering, refusals, check failure and resume, and
migration failure and roll-forward.

The [published-pair drill](../../demos/evidence/ops6-published-upgrade-drill.json)
ran on one Linux Docker VM (Docker Desktop). It used the published bundles and
images, with only the target bundle's launcher replaced by the candidate. A
v0.4.6 installation was seeded through the four-person public-API journey.
That gave 313 audit events, reviewed Knowledge, a distinctly approved Skill
version and binding, Context, six proposals, 11 grants and one tenant key.

- **First upgrade.** It hit one real defect, which was fixed: the target
  preflight needs the Keycloak peer bootstrap after PostgreSQL is recreated.
  That attempt stopped before any schema change. The drill then held a table
  lock, killed the published migrator during its wait and restarted PostgreSQL
  under a competing migrator. A killed client's server backend kept waiting and
  kept the boundary until the restart, which is why the new bounds are
  server-side. Every injected change rolled back: ledger 10, marker `0010`,
  views present. The same command then rolled forward.
- **After the upgrade.** The published v0.4.7 browser verify passed. Every
  tenant-table digest and the frozen audit prefix 1–313 matched the
  pre-upgrade state. The published v0.4.6 gateway, check and migrator each
  refused `0012` before serving or writing. With the stamp set back to `0010`
  over the `0012` ledger, the v0.4.6 gateway passed its epoch check but was
  refused by its role/catalogue proof. The v0.4.7 migrator repaired only the
  stamp.
- **Rollback.** A post-upgrade backup was kept and the drill volume was reset.
  The v0.4.6 bundle restored `pre-v047` in 382 seconds and opened the original
  key. Its browser verify passed, and every digest, including the ledger and
  views, matched the original.
- **Clean second upgrade.** 384 seconds end to end, with a 377.9-second
  readiness gap. Writer stop took 13 seconds, backup 2, preparation 1,
  PostgreSQL swap, bootstrap and check 14, and migrate 1 (DDL 6.3 and 3.6 ms).
  Keycloak's restart took the remaining 353 seconds. Pools stayed at 8 gateway
  and 8 worker sessions. The dataset is small, so the lock times are not a size
  envelope.

### Published v0.4.7 to v0.4.8 pair (2026-11-05)

v0.4.8 (`5715df5f`) publishes the upgrade command, the writer drain and the
lock bounds. That closes the first gate below. Its `evaluation.sh` is
byte-identical to the candidate launcher used by the v0.4.6 → v0.4.7 drill.
This drill used both releases' published bundles, images and launchers.

- **Artifacts.** Both `SHA256SUMS` files passed `gh attestation verify` for
  their exact tag and source. Each reference tarball matched its line, and
  every image was pulled by its published digest.
- **Engine.** Both launchers fix the project at `synveda-evaluation`, and this
  macOS/OrbStack host already holds volumes under that name. The drill
  therefore ran on its own empty Linux arm64 engine (`docker:29-dind`, Docker
  29.9.3) inside one container, as uid 1000. The host's own volumes kept their
  creation times.
- **Installation and lineage.** The published v0.4.7 `up` made a fresh
  installation, which is on the portable lineage (`0011`–`0012`). Its seed,
  sample and verify fixtures produced the starting dataset: 339 audit events,
  six proposals with five approvals, a Skill and its binding, two Knowledge
  revisions, a Capture batch, sessions and a context run. Across 30 idle
  seconds, all 121 tables stayed identical.

The same `upgrade before-0-4-8` ran three times from the v0.4.8 bundle:

1. **Lock bound.** A read lock was held on `public.scopes`. `0013` committed;
   `0014` waited 10 seconds for `AccessExclusiveLock`, failed with `55P03` and
   rolled back. The launcher reported the after-schema-change direction. The
   v0.4.7 read-only check then refused the half-migrated database without
   writing.
2. **Writer drain.** A session was planted under the `synveda_gateway` login.
   The resumed run waited 120 seconds in `writer-drain`, then refused with the
   ledger at `0013` and the marker at `0012`.
3. **Resume.** With that session ended, the run applied `0014`–`0018`, stamped
   `0018` and started every service. The migrator reported 0.3 seconds in
   total.

The published v0.4.8 browser verify then passed. Using the pre-upgrade column
sets, 117 of 121 tables matched the pre-upgrade digests. The other four were
the ledger, the marker, and the audit log and its head row, which verify's
traffic extended. The 339-event audit prefix and the first two ledger
checksums matched.

Refusals and the interrupted stamp:

- With writers stopped, the published v0.4.7 gateway, check and migrator each
  refused `0018` without writing. The gateway refused at its epoch stage.
- With the marker set back to `0012` over the `0018` ledger, the v0.4.7 gateway
  passed its epoch stage and was refused at its role stage. The v0.4.8 gateway
  was refused at its epoch stage, and the v0.4.8 read-only check refused.
- The v0.4.8 migrator then repaired only the stamp; every other table, the
  ledger and the audit chain matched.
- Both gateways logged `listening` about 100 ms before refusing. They ran as
  one-off containers outside the proxy, and no request was sent to them.

Rollback and the clean second upgrade:

- **Rollback.** The v0.4.8 `backup after-0-4-8` took 199 seconds, and `reset`
  removed only the database volume. The v0.4.7 bundle restored `before-0-4-8`
  in 218 seconds and opened tenant key version 1 with 339 audit events. The
  v0.4.7 verify passed. 118 of 121 tables and the audit prefix matched, and
  the restore rewrote only `schema_metadata.updated_at`.
- **Clean second upgrade.** From the restored installation, the run took 230
  seconds end to end, with a readiness gap of about 225 seconds (sampled every
  2 seconds). Writer stop took 13 seconds, backup 1, preparation 0, the
  PostgreSQL swap, bootstrap and check 9, and migrate 1. The final start took
  206 seconds, mostly Keycloak. Snapshots taken immediately before and after,
  with no verify between them, matched in 119 of 121 tables and all 408 audit
  events. Only the ledger and the marker changed. The v0.4.8 verify passed.

The [retained record](../../demos/evidence/ops12-048-upgrade-drill.json) has
the artifact identities, receipts, refusal texts, digests and timings. Not
repeated against the bounded v0.4.8 migrator: a killed migrator client, a
competing migrator and a PostgreSQL restart under a waiting migrator. The
first drill ran those against v0.4.7's migrator.

OPS-6 stays open. Remaining gates:

1. Drill the published-lineage v0.4.7 → v0.4.8 pair: a v0.4.7 installation
   that was itself upgraded from v0.4.6.
2. Run the Kubernetes published-chart pair on a disposable cluster: scale to
   zero, `helm upgrade`, injected Job failures and a restore.
3. Replace the same-host logical set with the backup/restore & DR off-host
   PITR set.
4. Measure lock and migration time on an owner-sized dataset.
5. The owner must choose the support window, outage budget and minimum
   rehearsal dataset. The guide proposes N-1 only, with a measured maintenance
   window.

### Published lineage v0.4.6 to v0.4.7 to v0.4.8 (2026-11-07)

This closes the first gate above. A fresh published v0.4.6 installation was
taken through both published pairs with each release's own bundle, images and
launcher. All three `SHA256SUMS` files passed `gh attestation verify` for their
exact tag and source, each reference tarball matched its line, and all 15
images were pulled by their published digests. The drill ran on its own empty
Linux arm64 engine (`docker:29-dind`, Docker 29.9.3), as uid 1000, for the
same reason as the 2026-11-05 drill.

- **Starting point.** The v0.4.6 `up` took 291 seconds and made a published
  installation: ledger `0001`–`0010`, marker `0010`, pgvector package and
  catalogue 0.8.6. v0.4.6's own seed, sample and verify fixtures produced 337
  audit events, six proposals with five approvals, a Skill and its binding,
  two Knowledge revisions, a Capture batch, sessions and a context run. All
  121 tables stayed identical across 30 idle seconds.
- **v0.4.6 → v0.4.7 with the published commands.** The
  [UPGRADING.md](../UPGRADING.md#v046-to-v047-with-only-the-published-commands)
  order ran as written: v0.4.6 `backup before-0-4-7` (204 s), v0.4.6 `stop`
  (13 s) and v0.4.7 `up` (219 s). The ledger became published `0001`–`0012`
  and the marker `0012`. Migration `0011` dropped the two published-lineage
  views, as designed. The package moved to 0.8.7 while the catalogue stayed
  0.8.6, which is step 4 of the retained pgvector transition. 119 of 121
  tables and the 337-event audit prefix matched; only the ledger and the marker
  changed. The v0.4.7 verify passed. Sampled every 2 seconds, v0.4.6 gateway
  and worker sessions were back from 12:20:29 to 12:20:43, and `/readyz`
  returned 200 twice, between the backup's restart and `stop`. That is the gap
  the guide warns this route has; nothing was sent to it.
- **First v0.4.7 → v0.4.8 upgrade, on the legacy catalogue.** It ran clean in
  244 seconds end to end: writer stop 12, backup 1, preparation 7, PostgreSQL
  swap, bootstrap and check 12, migrate 1 and start 211. The readiness gap was
  about 239 seconds. The migrator applied `0013`–`0018` in 0.3 seconds and
  printed the legacy 0.8.6 profile advisory (admitted until 2027-01-31). Before
  any verify, 119 of 121 tables matched; only the ledger and the marker
  changed. The v0.4.8 verify passed. A read lock was meant to be held on this
  run too, but the helper looked up the target PostgreSQL image before this
  new engine had pulled it, never took the lock, and the run was clean. The
  injections moved to the second upgrade below.
- **Refusals and the interrupted stamp.** With writers stopped, the published
  v0.4.7 gateway, read-only check and migrator each refused `0018` without
  writing. With the marker set back to `0012` over the `0018` ledger, the
  v0.4.7 gateway was refused at its role stage, and the v0.4.8 gateway at its
  epoch stage. The v0.4.8 check refused, and the v0.4.8 migrator repaired only
  the stamp.
- **The DBA's catalogue update.** With writers still stopped, the extension
  owner's `ALTER EXTENSION vector UPDATE TO '0.8.7'` took 35 ms. The next
  migrate was a no-op and printed no advisory, every table matched apart from
  the marker row's `updated_at`, and the restarted v0.4.8 passed its verify. The 2026-11-05 drill could not run this
  step because its fresh catalogue was already 0.8.7.
- **Rollback by restore.** The v0.4.8 `backup after-0-4-8` took 209 seconds and
  `reset` 13. The v0.4.7 bundle then restored `before-0-4-8` in 213 seconds and
  opened tenant key version 1 with 398 audit events. The ledger and marker
  were back at `0012`. 120 of 121 tables and the audit prefix matched, and the
  restore rewrote only `schema_metadata.updated_at`. The catalogue came back
  at 0.8.7, not 0.8.6: the logical dump records `CREATE EXTENSION` without a
  version, as [DEPLOYMENT_CONTRACT.md](../DEPLOYMENT_CONTRACT.md#retained-pgvector-transition)
  says. v0.4.7 accepted it, and its verify passed.
- **Second v0.4.7 → v0.4.8 upgrade, with injections.** From the restored
  installation, a read lock was held on `public.scopes` once the v0.4.8
  PostgreSQL was healthy. `0013` committed; `0014` waited 10 seconds for
  `AccessExclusiveLock`, failed with `55P03` and rolled back, and the launcher
  named the after-schema-change direction. The v0.4.7 read-only check then
  refused the half-migrated database. A session planted under the
  `synveda_gateway` login held `writer-drain` for 120 seconds, and the run
  refused with the ledger at `0013` and the marker at `0012`. With that session
  ended, the same command applied `0014`–`0018`, stamped `0018` and started
  every service. 119 of 121 tables and the 461-event audit prefix matched, and
  the v0.4.8 verify passed.

The [retained record](../../demos/evidence/ops6-published-lineage-drill.json)
has the artifact identities, receipts, refusal texts, digests and timings. It
also notes that one stopped helper script ran on for about 30 seconds (one
read-only check, two no-op reruns of the completed upgrade and one verify).
Still not repeated against the bounded v0.4.8 migrator: a killed migrator
client, a competing migrator and a PostgreSQL restart under a waiting
migrator.

OPS-6 stays open. Remaining gates:

1. Run the Kubernetes published-chart pair on a disposable cluster: scale to
   zero, `helm upgrade`, injected Job failures and a restore.
2. Replace the same-host logical set with the backup/restore & DR off-host
   PITR set.
3. Measure lock and migration time on an owner-sized dataset.
4. The owner must choose the support window, outage budget and minimum
   rehearsal dataset. The guide proposes N-1 only, with a measured maintenance
   window.

### Published v0.4.8 to v0.4.9 pair (2026-11-18)

v0.4.9 (`4f692bda`) adds one migration, `0019`. It replaces three CHECK
constraints with wider value sets and changes no table or column. The drill
used both releases' published bundles, images and launchers. As before, it ran
on its own empty Linux arm64 engine (`docker:29-dind`, Docker 29.10.0), as uid
1000.

- **Artifacts.** Both `SHA256SUMS` files passed `gh attestation verify` for
  their exact tag and source. Each reference tarball matched its line, and
  every image was pulled by its published digest. The v0.4.8 values equal the
  target values of the 2026-11-05 drill.
- **Installation.** The v0.4.8 `up` made a fresh installation in 300 seconds,
  which is on the portable lineage (`0011`–`0018`). Its seed, sample and verify
  fixtures produced 334 audit events. All 126 tables stayed identical across 30
  idle seconds.
- **Snapshots.** `0019` moves no table digest, so the snapshots also record
  every public constraint's definition.
- **Host load.** Work outside the drill loaded the macOS host to a one-minute
  load average of up to 85 on 18 cores. The timings are measurements under
  that load, not a capacity measurement or a planning bound.

The same `upgrade before-0-4-9` ran five times from the v0.4.9 bundle:

1. **Lock bound.** A read lock was held on `public.context_selections`. `0019`
   waited 10 seconds for `AccessExclusiveLock`, failed with `55P03` and rolled
   back whole, so the ledger and the marker stayed at `0018`. Every table,
   constraint and audit event matched the pre-upgrade snapshot. The launcher
   still said the installed release refuses the database, but v0.4.8's
   read-only check accepted it.
2. **Writer drain.** A session was planted under the `synveda_gateway` login.
   The resumed run waited 120 seconds in `writer-drain`, then refused with the
   database unchanged (exit 78).
3. **Resume.** With that session ended, the run applied `0019` and stamped it
   in 0.6 seconds. Keycloak became healthy, but realm convergence failed its
   final open-realm check ("open projection was refused"). After 34 minutes,
   the launcher reported the convergence container unhealthy and stopped at
   `migrated`.
4. **The guide's recovery: rerun.** The same command failed in 9 seconds on
   the same unhealthy container. While the convergence supervisor can read
   the same Keycloak generation, it does not run convergence for it again; a
   Keycloak or container restart does, and Compose `up` leaves a running
   container in place.
5. **Stop, then rerun.** The v0.4.9 `stop` took 8 seconds. The same command
   then restarted the graph, realm convergence passed, and the upgrade
   completed. The v0.4.9 verify passed.

The cause of the convergence failure is not established. The script, its
timeouts and Keycloak 26.7.2 are unchanged from v0.4.8, though the Keycloak
image digest differs. Its projection helper ran in about 300 ms at load 83.
The clean upgrade below converged normally.

Before any v0.4.9 process served, 124 of 126 tables and the 334-event audit
prefix matched the pre-upgrade snapshot. Only the ledger and the marker changed,
plus exactly the three constraints `0019` replaces.

Refusals and the interrupted stamp:

- With writers stopped, the published v0.4.8 gateway (at its epoch stage),
  read-only check and migrator each refused stamped `0019` without writing.
- With the marker set back to `0018` over the `0019` ledger, the **v0.4.8
  gateway accepted the database authority and reported ready**. Its own
  readiness probe passed 6 seconds after start; no request was sent, and
  nothing was written. Its authority proof covers roles, ACLs, routines,
  triggers and forced RLS, and its epoch stage reads the marker. `0019`
  changes none of these. The v0.4.8 check and migrator, which read the ledger,
  refused, and so did the v0.4.9 gateway and check. The v0.4.9 migrator
  repaired only the stamp.
- In Compose, the gateway waits on `tenant-convergence`, which waits on
  `migrate`. v0.4.8's `up` against this state was not run. The chart's gateway
  Deployment does not wait on the install Job; that is a source reading, not a
  drilled result.

Rollback and the clean second upgrade:

- **Rollback.** The v0.4.9 `backup after-0-4-9` took 246 seconds, including the
  restart it ends with, and `reset` 14. The v0.4.8 bundle restored
  `before-0-4-9` in 367 seconds and opened tenant key version 1 with 334 audit
  events. Before verify, 125 of 126 tables, the ledger and the audit prefix
  matched, and the three constraints were back at their `0018` definitions. The
  restore rewrote `schema_metadata.updated_at`. The logical round trip also
  flattened a nested `AND` in `capture_batches_retry_check`; the expression is
  the same, and both releases accepted it. The v0.4.8 verify passed.
- **Clean second upgrade.** It took 303 seconds end to end, with a 300-second
  readiness gap (sampled every 2 seconds). Writer stop took 12 seconds, backup
  1, preparation 0, the PostgreSQL swap, bootstrap and check 9, and migrate 1
  (0.3 seconds in the migrator). The final start took 280 seconds. Snapshots
  taken immediately before and after, with no verify between them, matched in
  124 of 126 tables and all 395 audit events. The v0.4.9 verify passed.

The [retained record](../../demos/evidence/ops12-049-upgrade-drill.json) has
the artifact identities, receipts, refusal texts, digests, constraint changes
and timings. Not repeated against the bounded migrator: a killed migrator
client, a competing migrator and a PostgreSQL restart under a waiting
migrator. The published lineage pair to `0019` is not drilled.

OPS-6 stays open. Remaining gates:

1. An interrupted stamp must stop the installed release's gateway and worker
   before readiness, whatever the new migrations change. The v0.4.8 gateway
   served one, because they read the marker and only the migrator and check
   read the ledger. The open transition below addresses this in source.
2. A failed Keycloak realm convergence must be retried without an operator
   `stop`. The upgrade guide lists stop-then-rerun as a known limitation. The
   retry below addresses this in source.
3. The launcher's message after a refusal in `migrating` should follow the
   ledger: it says the installed release refuses the database even when the
   only pending migration rolled back. With the open transition below, it is
   wrong only when a first attempt fails before the transition commits.
4. Run the Kubernetes published-chart pair on a disposable cluster: scale to
   zero, `helm upgrade`, injected Job failures and a restore.
5. Replace the same-host logical set with the backup/restore & DR off-host
   PITR set.
6. Measure lock and migration time on an owner-sized dataset.
7. The owner must choose the support window, outage budget and minimum
   rehearsal dataset. The guide proposes N-1 only, with a measured maintenance
   window.

### An interrupted schema change refuses the installed release (2026-11-18)

Runtime logins deliberately cannot read the SQLx ledger; the worker's
authority proof requires that. So the installed release cannot compare the
ledger with the marker. Instead, before its first schema change the migrator
now rewrites the head as an open transition (`<stamped>..<target>`), which
every release from v0.3.0 on refuses.
[ADR-0156 amendment 1](../adr/adr-0156-quiesced-release-upgrade-and-restore-rollback.md#amendment-1-2026-11-18-an-open-transition-not-a-trailing-stamp)
records the decision, how this build resumes from it, and the accepted cost:
a lock refusal, a cancelled client or a lost backend now leaves the transition
even when the failing migration rolled back whole.

The premise was checked with the published images in the retained v0.4.9
drill engine. With the marker set by hand to `0019..0020` over the `0019`
ledger:

- the v0.4.9 and v0.4.8 gateway and worker each refused at their epoch stage
  ("schema marker or migration ledger is incompatible; preserve the data"),
  with no reset advice, and never reported ready;
- both releases' read-only check and migrator refused ("marker cannot be
  read … do not reset it");
- the launcher's `restart` left the gateway and worker restarting on the same
  refusal, and its `up` failed at `migrate`;
- v0.4.9's `database-preflight`, `database-bootstrap` and
  `keycloak-database-bootstrap` do not read the marker and passed, so a target
  release's resume path is not blocked by them.

The marker was then set back to `0019` by hand, and the v0.4.9 verify passed.

The epoch suite passed on the db-test fixture's exact-role cluster. That
includes a stamp repair under either marker, a newer transition refused
without writes, and the lock-bound, cancelled-client and lost-backend cases
leaving the transition. Two existing tests changed to assert that on purpose.
The full `make db-test` then ran 137 test binaries, 2,354 tests passed and
none failed, including both epoch runs, `source_upgrade`, `vector_transition`
and `tenant_archive`. Only the ingest throughput benchmark did not run: on
this macOS host its release-profile build of the SQLx macro library fails to
load (`mis-aligned LINKEDIT string pool`) before any workspace code compiles.

Not yet established: a release that carries this, the published-pair drill
that exercises it, and a Kubernetes rollout against an open transition.

### A failed realm convergence is retried (2026-11-18)

The Keycloak realm supervisor no longer latches a failed convergence for the
Keycloak start that produced it. It retries the same start after 10 seconds,
doubling the delay up to 5 minutes. Each failure's log line keeps the text
the guides quote and adds the attempt number and the delay. The schedule
resets whenever the generation changes and after a pass. A restarted
supervisor already reran convergence against the same start, so this adds no
new path into the convergence script. The waits are short ticks against a
deadline, so shutdown, a Keycloak restart and a management outage are still
seen within seconds.

Evidence:

- **Contract check.** `keycloakRealmSupervisorFindings` now pins the wait
  before every launch, the failure path's doubling and cap, the reset on a new
  generation and after a pass, and a first delay of at least 1 second under a
  cap of at most 5 minutes. A mutant for each, and one that restores the latch
  in the failure path, is refused.
- **Behaviour.** Three tests run the reviewed supervisor against the real
  generation gate, with a stub convergence child. They show:
  - three failures followed by a pass, with delays of 1, 2 and 2 seconds
    under a test cap, and gaps between the later attempts that honour them;
  - a Keycloak restart during a 300-second delay converging the new
    generation at once;
  - a TERM during that delay exiting cleanly within seconds.

  A mutant that skips the delay fails the first, and one that keeps the
  delay across a Keycloak restart fails the second.
- **Real stack.** This branch's Keycloak image ran against PostgreSQL 17 on
  one local Docker engine, started with `docker run` to mirror the Compose
  services' read-only root, dropped capabilities and file-backed secrets:
  - The first convergence passed in 73 seconds.
  - After a Keycloak restart, the re-convergence child was sent TERM
    8 seconds into its run. The supervisor logged `(attempt 1); retrying in
    10s`, started the retry 11 seconds later and passed 43 seconds after that.
    The Keycloak generation and start time did not change.
  - The same kill under `main`'s supervisor logged the failure, then started
    no further attempt in 120 seconds, and the gate stayed closed.

Not yet established:

- whether a same-start retry heals the v0.4.9 drill's failure ("open
  projection was refused"), whose cause is unknown;
- a Compose rerun after the container was reported unhealthy: the real-stack
  check used `docker run`, without the health check or `depends_on`;
- a release carrying this, and its drill;
- the convergence health check's budget, which still decides when a
  persistent failure is reported. Every start that creates the convergence
  container has had the evaluation bundle's 15-minute start period since
  2026-12-22
  ([below](#new-convergence-containers-share-the-evaluation-start-budget-2026-12-22)).

### A refused open projection names its step (2026-11-19)

The v0.4.9 drill's convergence failed its final open-realm check with only
`open projection was refused`. That check reads the realm, client, mappers
and administrator group back from Keycloak, checks each against the reviewed
projection, then proves the scoped convergence login. The refusal now names
the step that failed, as in `open projection was refused at stage
client-read`. A stage ending in `-read` is a Keycloak request that failed or
timed out, and the stage after it is the check of what it read. Two stages
cover both: `user-profile` reads and checks the user profile, and
`scoped-authority/<stage>` carries the scoped login proof's own stage, which
spans several reads and checks. A failed request does not yet say whether it
timed out. Stage names are fixed words, so the line still carries no realm
content.

Evidence:

- **Contract check.** The pinned proof body includes every stage, and the
  refusal line is pinned. A mutant that restores the unnamed message is
  refused.
- **Behaviour.** A test runs the pinned proof with each of its 18 steps
  failing in turn and checks the stage named. Dropping a stage, moving one
  after its step or losing the scoped login's stage fails it.
- **Real stack.** This branch's Keycloak image ran with the same `docker run`
  setup as the retry check above. The first convergence passed in 164
  seconds. A realm setting was then changed so the next convergence had to
  repair, and a child group was added under `synveda-admins` as soon as the
  repair reopened the realm. The final check logged `open projection was
  refused at stage admin-group`, and the supervisor logged `(attempt 1);
  retrying in 10s`. The second attempt refused the group during repair. Once
  the child group was deleted, the third attempt passed, on the same Keycloak
  start.

Not yet established: the v0.4.9 drill's cause. The stage is named only when
the failure recurs.

### Published v0.4.8 to v0.4.9 chart pair on Kubernetes (2026-11-19)

The first Kubernetes drill of a published chart pair. It used the published
v0.4.8 and v0.4.9 charts and images on one disposable single-node Kind
cluster (Kubernetes 1.36.1) on macOS arm64 under OrbStack. It took the
guide's local evaluation route, which bundles PostgreSQL as a StatefulSet and
packages Keycloak. Both releases' assets passed the chart guide's publisher
and checksum verification, and the cluster pulled each image by its published
digest. The installation was fresh, so it ran the portable lineage, `0018` to
`0019`.

- **Install and data.** The operator preflight failed only on kubectl
  version skew, since OrbStack's bundled 1.33.9 is outside the chart guide's
  [one-minor prerequisite](../../deploy/helm/synveda/README.md#2-check-prerequisites-with-your-cluster-administrator),
  and the drill went on. v0.4.8 installed in 73 seconds, and the operator
  verify and `helm test` passed. Four CLI sign-ins and the sample fixtures
  gave 126 tables (55 non-empty) and 100 audit events.
- **Upgrade, in the guide's order.** v0.4.9's read-only `migrate --check` ran
  in a one-off pod and reported `0018` upgradeable. The writers then stopped
  in 10 seconds with no runtime session left. The recovery set followed, then
  `helm upgrade` to the v0.4.9 chart, which returned after 336 seconds.
- **Injected Job failures.** The install Job has `backoffLimit` 3 and a
  115-second writer drain. Each injected attempt left the marker, the ledger
  and `0019`'s three constraints unchanged:
  1. A held lock: `0019` waited 10 seconds, failed with `55P03` at
     `schema-change` and rolled back.
  2. A session under the gateway login: the attempt waited out the drain and
     refused at `writer-drain` with the database unchanged.
  3. The migrator killed during its lock wait (exit 137). Its server backend
     kept the boundary lock and two `AccessExclusiveLock`s for about 9.5
     seconds, then ended, consistent with the 10-second server-side bound.
  4. The fourth attempt applied `0019` in 0.3 seconds.
- **After the upgrade.** 124 of 126 tables were identical. Only the ledger
  and the marker changed, plus exactly the three constraints `0019` replaces.
  The 100-event audit prefix and all 100 Keycloak tables were identical.
  v0.4.9 served governed writes and a context run, and the audit chain and
  the sample verify passed.
- **Previous release.** v0.4.8's check and migrator, and after `helm
  rollback` its gateway and worker, each refused `0019` (finding 5). Nothing
  was written, and rolling forward took 8 seconds.
- **Restore.** The pre-upgrade set was restored into a new namespace, in
  external-database mode (finding 2). The restored database matched the
  pre-upgrade snapshot in all 126 tables, the ledger, the marker and the
  audit prefix. All four people signed in with their original subjects, the
  sample verify passed and the viewer was denied.
- **Clean upgrade of the restored installation.** Writer stop took 13
  seconds, Keycloak stop and backup 7, and the Job 7 (migration 0.6). From
  writer stop to `helm upgrade` returning took 49 seconds, and the readiness
  gap was 52 seconds. The result was again 124 of 126 tables and the three
  constraints. The host's load average was 13 to 18 from other work, so the
  timings are not a planning bound.

Findings:

1. **The backup's Keycloak wait matched nothing.** `OPERATIONS.md` waited on
   `app.kubernetes.io/name=keycloakx`. The chart aliases that subchart as
   `keycloak`, which names its pods, so the wait returned at once with exit 0.
   The next step's zero-connection query then showed 3 connections, and only
   an operator who stops on a nonzero count is protected. The drill set that
   recovery set aside and took another. The v0.4.10 chart guide fixes the
   selector (#164).
2. **There is no same-mode Kubernetes restore.** The guide's only restore
   targets an independent PostgreSQL with the chart in external-database
   mode, so a bundled installation changes ownership mode on restore. The
   drill provisioned roles with the image's `synveda-database-bootstrap`; the
   DBA's commands for that target appear only in the fixture.
3. **`helm upgrade` undoes the scale-down.** The gateway, worker and Keycloak
   all returned to one replica when the upgrade was applied, not Keycloak
   first as the backup's resume step says. The new gateway and worker
   restarted until the stamp. After the long injected Job, the worker's
   crash-loop back-off held readiness for 144 seconds after the Job finished.
4. **The guide does not say which image overlay an upgrade takes.** The
   v0.4.9 overlay changes the PostgreSQL and Keycloak digests, while
   `OPERATIONS.md` says to keep them fixed on an application-only upgrade.
   With the target overlay, PostgreSQL stayed on v0.4.8's image (`OnDelete`)
   and Keycloak moved to v0.4.9's.
5. **`helm rollback` reruns the previous migrator** by recreating its install
   Job; it refused on all 3 attempts. Without `--wait`, the rollback reports
   success while the previous pods refuse readiness.
6. **The Job's log does not show the writer drain wait**, only its final
   refusal.

The [retained record](../../demos/evidence/ops6-published-chart-pair-drill.json)
has the artifact identities, commands, refusal texts, digests and timings.
Not run: a competing migrator, a PostgreSQL restart under a waiting migrator,
an interrupted stamp on Kubernetes, CNPG mode, the published lineage, a
multi-node cluster, browser sign-in, a bundled-mode clean timing, and an
off-host or encrypted recovery set.

OPS-6 stays open. Remaining gates:

1. A release that carries the open transition and the realm convergence
   retry, and their drills: v0.4.10 runs no migration, so the open transition
   needs the first pair that does.
2. The launcher's message after a refusal in `migrating` should follow the
   ledger.
3. A same-mode Kubernetes restore, the overlay rule for an upgrade, and the
   replica order during `helm upgrade` (findings 2 to 4 above).
4. Replace the same-host logical set with the backup/restore & DR off-host
   PITR set.
5. Measure lock and migration time on an owner-sized dataset.
6. The owner must choose the support window, outage budget and minimum
   rehearsal dataset.

## Scope

- Define the first supported schema/application compatibility window.
- Require expand/backfill/contract sequencing where simultaneous N-1/N serving
  is promised, with bounded resumable backfills and preflight checks.
- Test installed-host and Helm upgrade, failure and rollback using production-
  shaped data and key custody.
- Refuse an incompatible binary before readiness or traffic.
- Record an explicit outage when a safe zero-downtime path is unavailable.

## Non-goals

- No compatibility shim or data translator for retired pre-1.0 epochs.
- No claim of zero downtime while OPS-7 keeps one gateway replica and Recreate.
- No rollback by reversing destructive SQL after it has removed information.
- No manual edits to the epoch baseline, SQLx cache or generated API contract.

## Architecture seam

The provider administrator provisions extensions and the exact role contract;
schema admission/migration uses the separate ordinary migrator. Runtime
requests use the non-BYPASSRLS application roles. Migration metadata, SQLx
queries, OpenAPI/client generation and release compatibility are one reviewed
change. Backfills use durable bounded state and do not hide authorisation or
tenant work behind application handlers.

## Acceptance criteria

- A declared N-1 dataset and key set upgrades to N without data, audit or
  tenant-isolation loss, and the supported mixed-version period is tested.
- Failure at every migration phase either resumes safely or restores through
  the measured OPS-5 procedure within the owner-approved window.
- Incompatible schema/binary pairs fail readiness before serving.
- Backfills are bounded, observable, idempotent and safe under interruption.
- Contract/SQLx/RLS checks pass before and after; any API change is versioned
  and generated.
- True zero-downtime acceptance includes rolling multi-replica traffic after
  OPS-7; until then the documented result is a measured maintenance window.

## Required tests

- Upgrade matrix for every supported N-1/N binary/schema pair.
- Failure injection before/after DDL, during backfill and before contract.
- Production-sized lock-duration, pool-pressure and request-latency tests.
- Backup restore and rollback rehearsal with audit-prefix verification.
- CI lint for migration ordering and prohibited destructive operations, kept
  small enough to produce actionable findings.

## Rollout and rollback

Canary on a restored copy, then one non-production deployment, then production.
Retain the previous binary and verified backup until the compatibility window
closes. Contract cleanup ships only after every old binary is excluded.
Rollback means run the still-compatible binary or restore; never fabricate
down-migrations for irreversible changes.

## Dependencies

OPS-5 is required for recovery; OPS-7 is required for a zero-request-downtime
claim.

Owner decisions for the first small-team offer (2026-11-01):

- Supported release window: the current release and the one before it. A
  supported installation upgrades directly from N-1 to N. Before 1.0 releases
  advance by patch number, so N-1 is the immediately preceding published
  release; no supported pair crosses the epoch-3 baseline.
- Upgrade outage: a planned maintenance window, stated in each release's notes,
  of at most 30 minutes (owner decision, 2026-12-20).

Still open: the minimum rehearsal dataset and the date the pre-1.0 reset
policy ends.

### Published v0.4.9 to v0.4.10 pair (2026-11-19)

v0.4.10 (`1887deb6`) adds no migration: both releases require `0019`. It
carries the realm convergence retry and the open transition, which takes
effect only before a schema change. The drill used both releases' published
bundles, images and launchers on a new empty Linux arm64 engine
(`docker:29-dind`, Docker 29.10.0), as uid 1000.

- **Artifacts.** Both `SHA256SUMS` files passed `gh attestation verify` for
  their exact tag and source. Each reference tarball matched its line, and
  every image was pulled by its published digest. v0.4.10's `evaluation.sh`
  is byte-identical to v0.4.9's; only `synveda-compose` differs.
- **Installation.** The v0.4.9 `up` made a fresh installation in 303 seconds,
  on the portable lineage (`0011`–`0019`). Its seed, sample and verify
  fixtures produced 339 audit events. All 126 tables stayed identical across
  30 idle seconds.

Runs of `upgrade` from the v0.4.10 bundle:

1. **Clean.** 340 seconds by the receipt, 315 of them after `migrated` while
   Keycloak restarted and its realm converged on the first attempt. The
   public readiness gap was 338 seconds, while repository test suites also
   ran on the host. The migrator reported
   `0019 -> 0019` in 0.3 seconds. Before verify, 125 of 126 tables and the
   339-event audit prefix matched; `schema_metadata` changed only its
   `updated_at`. v0.4.9's read-only check accepted the upgraded database. A
   v0.4.10 `migrate` with nothing pending, run with the gateway and worker
   connected, again changed only `updated_at`.
2. **Transient realm failure.** A child group planted under
   `synveda-admins` made every convergence attempt refuse. Four attempts
   failed, retried after 10, 20, 40 and 80 seconds. The drill's watcher saw attempt
   1 but could not remove the group, because the Keycloak image it used has
   no `awk`; it was removed by hand after attempt 4. Convergence then passed,
   and the same `upgrade` completed, 621 seconds after `migrated`.
3. **Held realm failure.** With the group left in place, six attempts
   failed, the last retry delay at the 300-second cap. The launcher refused at
   `migrated` after 943 seconds ("timeout waiting for dependencies", exit
   78), while the container's health was still `starting`; the health check
   never reported it unhealthy. The group was removed 8 seconds into the next
   attempt, before its group step, so that attempt passed 2 minutes 39
   seconds later on the same container. The same command, rerun without
   `stop`, completed in 20 seconds.

In both injected runs the bracketing snapshots matched apart from
`updated_at`, and v0.4.10's verify passed. Each started from the v0.4.9 bundle's restore of the pristine
`before-0-4-10` set, so no planted group reached a restored set. The two
restores, 325 and 267 seconds, matched the pre-upgrade snapshot apart from
`updated_at` and the flattened `capture_batches_retry_check` text the
v0.4.8 → v0.4.9 drill also saw. The v0.4.9 verify passed both times.

After the held failure, the launcher said the schema change began and the
installed release refuses the database. No schema change ran: this is the
known limitation that its direction ignores the ledger. Rerunning, which the
message also offers, was right.

The [retained record](../../demos/evidence/ops12-0410-upgrade-drill.json)
lists the deviations. Remaining gates: the open transition on a pair that runs a
migration, the launcher's direction, the published lineage, Kubernetes, the
off-host recovery set and an owner-sized dataset.

### Published v0.4.10 to v0.4.11 pair (2026-11-25)

v0.4.11 (`90e89eb6`) adds `0020` and `0021`, identical on both lineages, so
its migrator opens the transition `0019..0021` before the first schema change
([ADR-0156 amendment 1](../adr/adr-0156-quiesced-release-upgrade-and-restore-rollback.md#amendment-1-2026-11-18-an-open-transition-not-a-trailing-stamp)).
The drill used both releases' published bundles, images and launchers on a
new empty Linux arm64 engine (`docker:29-dind`, Docker 29.10.0), as uid 1000.

- **Artifacts.** Both `SHA256SUMS` files passed `gh attestation verify` for
  their exact tag and source. Each reference tarball matched its line, and
  every image was pulled by its published digest. v0.4.11's `evaluation.sh`
  is byte-identical to v0.4.10's; only `synveda-compose` differs.
- **Installation.** The v0.4.10 `up` made a fresh installation in 294 seconds,
  on the portable lineage (`0011`–`0019`). Its seed, sample and verify
  fixtures produced 332 audit events. All 126 tables stayed identical across
  30 idle seconds.
- **Snapshots.** Besides every row, the ledger, the stamp and the audit
  prefix, each snapshot holds the catalogue: constraints, columns, indexes,
  triggers, policies, functions and relations. Each comparison was checked
  against the object names the migrations create or replace.

Runs of `upgrade` from the v0.4.11 bundle:

1. **Clean.** 235 seconds by the receipt, 212 of them after `migrated` while
   Keycloak restarted and its realm converged on the first attempt. The
   public readiness gap was 233 seconds. The migrator reported
   `0019 -> 0021` in 0.3 seconds. Before verify, every pre-existing row apart
   from the ledger and the marker, and the 332-event audit prefix, matched.
   The catalogue's object names changed by exactly those `0020` and `0021`
   create or replace. Both new tables force row-level security; the
   product logins can select and insert but not update or delete. v0.4.10's
   gateway, worker, check and migrator each refused stamped `0021` without
   writes. A v0.4.11 `migrate` with nothing pending, run with the gateway and
   worker connected, changed only `updated_at`.
2. **Hand-set stamp.** With the marker set to `0019..0021` over the `0021`
   ledger, both releases' gateway and worker refused at their epoch stage
   ("a schema migration began and has not been stamped"), and v0.4.10's check
   and migrator refused. The v0.4.11 migrator then changed only the stamp.
3. **Injected.** From the restored v0.4.10, one backup id, four attempts:
   - A planted gateway session held `writer-drain` for 120 seconds. It
     refused before the transition opened: the marker stayed `0019`, and
     v0.4.10's check accepted the database.
   - A read lock on `public.knowledge_changes` made `0020` refuse after
     10 seconds (`55P03`). It rolled back whole, leaving `0019..0021` over the
     `0019` ledger.
   - A read lock on `public.context_graph_steps` let `0020` commit, and
     `0021` refused and rolled back whole.
   - The same command then completed, in 221 seconds.

   After the second and third attempts, both releases' workers and v0.4.10's
   check and migrator refused. Both gateways stopped earlier, at their OIDC
   diagnostic, because the upgrade had stopped Keycloak.
4. **Installed launcher.** After an upgrade refused with `0020` committed,
   v0.4.10's own `up` recreated PostgreSQL on its image and started Keycloak,
   then refused at `migrate` after 9 seconds, writing nothing. A
   supplemental run repeated that state with Keycloak healthy. Both
   releases' gateways then refused it at their epoch stage.

Every probe was bracketed by snapshots that matched. Four restores with the
v0.4.10 bundle verified, two of the pristine `before-0-4-11` set (229 and
230 seconds) and two of the upgrade's own set after a mid-transition refusal.
Each matched its baseline apart from `updated_at`. The pristine set also
showed the flattened `capture_batches_retry_check` text the earlier drills
saw.

Two findings:
- After the refused writer drain, the launcher said the schema change began.
  Nothing had committed. This is the known limitation that its direction
  ignores the ledger.
- v0.4.11's read-only check exits 0 for an open transition over the `0019`
  ledger. It exits 1 over the `0020` or `0021` ledger, though its message
  still says to finish with this image's migrate. The evaluation launcher runs
  the check only at `prepared`, so `upgrade` was unaffected.

That establishes two of the three items left open by the
[open-transition checkpoint](#an-interrupted-schema-change-refuses-the-installed-release-2026-11-18):
a release that carries it, and the published-pair drill. The
[retained record](../../demos/evidence/ops12-0411-upgrade-drill.json) lists
the deviations. Remaining gates: the launcher's direction, the read-only
check's exit status, the published lineage, Kubernetes (including a rollout
against an open transition), the off-host recovery set and an owner-sized
dataset.

### The read-only check refuses every open transition (2026-11-25)

In source, both findings of the v0.4.10 → v0.4.11 pair are fixed. The
read-only check refuses every open transition, and after a failure in
`migrating` the launcher runs it and says a migration may be open only when
the check does not pass or cannot run.
[ADR-0156 amendment 2](../adr/adr-0156-quiesced-release-upgrade-and-restore-rollback.md#amendment-2-2026-11-25-a-passing-check-means-no-migration-is-open)
records the decision and why a pass must mean a completely stamped head.

Tests:
- **Store.** The epoch suite asserts that the check passes after a refused
  writer drain, and that it refuses every open transition the suite leaves:
  over the stamped head's ledger after rolled-back DDL or a lock refusal.
- **Launcher.** The upgrade tests cover a failure in `migrating` followed by
  a passing check and by a refusing check, a PostgreSQL start failure on
  resume that runs no check, and a `migrated` start failure that runs no check.

Neither change is published or drilled. Remaining gates:
- a published drill of both. Only a pair with a migration can refuse a writer
  drain, so a target with no new migration exercises only a hand-set
  transition and the refusing check;
- a launcher route back to the installed release without a restore when
  nothing committed. That needs the installed release's own check and a
  stale-backup guard that also covers `migrating`;
- the `migrated` message for a pair that runs no migration;
- the published lineage, Kubernetes (including a rollout against an open
  transition), the off-host recovery set and an owner-sized dataset.

### Published v0.4.11 to v0.4.12 pair (2026-11-26)

v0.4.12 (`9223f597`) publishes the
[read-only check and launcher change](#the-read-only-check-refuses-every-open-transition-2026-11-25).
Both releases require `0021`, so the pair runs no migration: no transition
opens and the writer drain does not run. The drill used both releases'
published bundles, images and launchers on a new empty Linux arm64 engine
(`docker:29-dind`, Docker 29.10.0), as uid 1000.

- **Artifacts.** Both `SHA256SUMS` files passed `gh attestation verify` for
  their exact tag and source, and each reference tarball matched its line.
  Both launcher files differ between the releases. Every image was pulled by
  its published digest, and all five bundle images are new in v0.4.12.
- **Installation.** The v0.4.11 `up` made a fresh installation in 333
  seconds, on the portable lineage (`0011`–`0021`). Its seed, sample and
  verify fixtures produced 336 audit events. All 128 tables stayed identical
  across 30 idle seconds.

Runs of `upgrade` from the v0.4.12 bundle, and probes:

1. **Clean.** 250 seconds by the receipt, 222 of them after `migrated` while
   Keycloak restarted and its realm converged. The public readiness gap was
   248 seconds. The migrator reported `0021 -> 0021` in 0.5 seconds. Before
   verify, only the stamp's `updated_at` had changed. The ledger, the
   catalogue, every other row and the 336-event audit prefix matched, as
   declared before the run. A v0.4.12 `migrate` with nothing pending, run
   with the gateway and worker connected, again changed only `updated_at`.
2. **Installed release.** v0.4.11's gateway and worker, run in v0.4.12's
   prepared graph against the upgraded database, accepted its authority and
   reported healthy within 8 seconds. v0.4.11's check passed, and its
   `migrate` changed only `updated_at`. No request was sent through them.
3. **Hand-set stamp.** With the marker set to `0019..0021` over the `0021`
   ledger, v0.4.12's gateway and worker refused at their epoch stage, and its
   check exited 1, naming this image's migrate. The v0.4.12 migrator then
   changed only the stamp. v0.4.11's check already refused this state in the
   v0.4.10 → v0.4.11 drill, so this shows only v0.4.12's message.
4. **Injected.** From the restored v0.4.11, one backup id, three attempts:
   - Another session held SQLx's migration boundary lock once PostgreSQL ran
     the target image. `migrate` refused after 60 seconds (`55P03`). The
     launcher's read-only check then passed, and it said the upgrade stopped
     with no migration open and to rerun.
   - With the marker set by hand to `0019..0021` and the same lock held,
     `migrate` refused the same way and the check refused. The launcher said
     a migration may be open and kept the restore alternative.
   - The same command then completed, repairing the stamp (`0019 -> 0021`).

   Neither refusal changed the database.

The v0.4.11 bundle restored the pristine `before-0-4-12` set in 227 seconds.
It matched apart from `updated_at` and the flattened
`capture_batches_retry_check` text the earlier drills saw, and the v0.4.11
verify passed.

One finding: after each completed upgrade the launcher said the installed
release cannot serve the upgraded database. For this pair, which runs no
migration, that is untrue: v0.4.11 accepted the upgraded database. After a
failure in `migrated` the launcher says the installed release refuses it;
that this is untrue too is inferred, because no `migrated` failure was
injected. That is not a supported route back; after `migrating`, rollback is
still the restore.

That drills the launcher's passing-check branch from published bundles. It
reached the refusing branch only on a hand-set state. This pair cannot
refuse a writer drain or leave a transition open over the `0019` ledger, the
case amendment 2 changed, so the published-drill gate stays open. The
[retained record](../../demos/evidence/ops12-0412-upgrade-drill.json) lists
the deviations. Remaining gates:
- a published drill, on a pair that runs a migration, of the launcher's
  refusing branch, a refused writer drain and the check over a transition left
  open on the old ledger;
- a launcher route back to the installed release without a restore when
  nothing committed;
- launcher completion and `migrated` messages that state only the direction,
  roll forward or restore, without saying the installed release cannot serve,
  or refuses, the database. Having the launcher know whether a migration
  committed, for example by recording the marker head before and after, would
  amend ADR-0156 decision 5;
- the published lineage, Kubernetes (including a rollout against an open
  transition), the off-host recovery set and an owner-sized dataset.

### The launcher states only the direction (2026-11-27)

In source, the launcher's completion message and its message after a failure
in `migrated` no longer say that the installed release cannot serve, or
refuses, the database. A preparation failure on a resume from `migrating` or
`migrated` gives the roll-forward and restore direction, not a restart of the
installed release.
[ADR-0156 amendment 3](../adr/adr-0156-quiesced-release-upgrade-and-restore-rollback.md#amendment-3-2026-11-27-the-launcher-states-only-the-direction)
records the decision. The upgrade tests assert each message and that none
makes those claims.

None of the three is published yet. Remaining gates:
- a published drill, on a pair that runs a migration, of the launcher's
  refusing branch, a refused writer drain and the check over a transition
  left open on the old ledger;
- a launcher route back to the installed release without a restore when
  nothing committed. Having the launcher know whether a migration committed,
  for example by recording the marker head before and after, would amend
  ADR-0156 decision 5;
- the published lineage, Kubernetes (including a rollout against an open
  transition), the off-host recovery set and an owner-sized dataset.

### New convergence containers share the evaluation start budget (2026-12-22)

The convergence service's health start period was 15 seconds in the base
Compose file. Its 48 checks, 5 seconds apart, marked a convergence slower
than about 255 seconds unhealthy, so `up`, acceptance and PITR restore
failed before a failed attempt's retry could run. Only the evaluation overlay
set 15 minutes. The 2026-12-21 PITR drill rerun converged in about 278 seconds
and failed on that ([Backup/restore & DR](OPS-5.md)).

The base file now sets 15 minutes and the overlay no longer overrides it, so
every start that creates the convergence container keeps it `starting`
through the lifecycle's 900-second wait. The first passing check still ends
the start period, so a healthy start is not slower. Each failed attempt is
still logged when it happens. The Compose contract pins the rendered `15m0s`,
and a mutant with the old 15 seconds is refused.

Limits:
- A persistent failure under `up`, whose lifecycle is 900 seconds, now ends
  at the lifecycle deadline instead of an unhealthy report after about four
  minutes. A deadline never lets `down` take over the kept lock, so that
  case still needs the manual lock recovery. Actions with the 3600-second
  lifecycle, PITR restore among them, still get the unhealthy report.
- The start period applies only when the container is created.
  Re-convergence after a Keycloak restart that keeps the container is
  unchanged.
- The 2026-12-22 PITR drill ran with this budget, but its convergence fitted
  inside the old one, so no live run has yet needed it.

### Published v0.4.13 to v0.4.14 pair (2027-01-01)

v0.4.13 published the
[messages that state only the direction](#the-launcher-states-only-the-direction-2026-11-27),
and v0.4.14 ships the same `evaluation.sh`. Both releases require `0021`, so
the pair runs no migration: no transition opens and the writer drain does not
run. The drill used both releases' published bundles, images and launchers on a
new empty Linux arm64 engine (Docker 29.10.2 in a microVM), as uid 2000. Its
expected results were written down before the first upgrade, and each held.

- **Artifacts.** Both `SHA256SUMS` files passed `gh attestation verify` for
  their exact tag and source, and each reference tarball matched its line.
  Every image was pulled by its published digest, and all five bundle images
  are new in v0.4.14.
- **Installation.** The v0.4.13 `up` made a fresh installation on the portable
  lineage (`0011`–`0021`). Its seed, sample and verify fixtures produced 348
  audit events. All 128 tables stayed identical across 30 idle seconds.

Runs of `upgrade` from the v0.4.14 bundle, and probes:

1. **Clean.** 283 seconds by the receipt, 256 of them after `migrated` while
   Keycloak restarted and its realm converged. The public readiness gap was
   281 seconds. That is inside the owner's 30-minute maximum, but on a small
   dataset, so it does not close that gate. Before verify, only the stamp's
   `updated_at` had changed. A v0.4.14 `migrate` with nothing pending, run with
   the gateway and worker connected, again changed only `updated_at`.
2. **Installed release.** v0.4.13's gateway and worker, run in v0.4.14's
   prepared graph, accepted the upgraded database's authority and reported
   healthy within 8 seconds. v0.4.13's check passed, and its `migrate` changed
   only `updated_at`. No request was sent through them, and running them is
   not a supported route back: after `migrating`, rollback is still the restore.
3. **Hand-set stamp.** With the marker set to `0019..0021` over the `0021`
   ledger, v0.4.14's gateway and worker refused at their epoch stage, and its
   check exited 1. The v0.4.14 migrator then changed only the stamp.
4. **Injected.** From the restored v0.4.13, one backup id, five attempts of
   the same command:
   - with SQLx's migration boundary lock held, `migrate` refused after 60
     seconds (`55P03`), the check passed, and the launcher said to rerun;
   - with the same lock held over a marker set by hand to `0019..0021`, the
     check refused, and the launcher kept the restore alternative;
   - with the new gateway stopped once `migrate` had completed, the launcher
     failed in `migrated` and gave the rerun and restore direction;
   - with the target's `evaluation.json` changed, preparation refused the
     resume, and the launcher gave the same direction, not a restart of the
     installed release;
   - with that file put back, the command completed.

   Across all five, only the stamp's `updated_at` changed.

The v0.4.13 bundle restored the pristine `before-0-4-14` set in 261 seconds.
It matched apart from `updated_at` and the flattened
`capture_batches_retry_check` text the earlier drills saw, and the v0.4.13
verify passed. The [record](../../demos/evidence/ops12-0414-upgrade-drill.json)
lists the deviations and what was not performed.

This is the first published run of the three messages amendment 3 changed, the
preparation failure only on a resume from `migrated`. None claims that a
migration ran or that the installed release cannot serve the database. The
refusing branch was reached only on a state set by hand, so the published-drill
gate stays open. The published v0.4.12 → v0.4.13 pair was never drilled; its
target is no longer the current release. Remaining gates:
- a published drill, on a pair that runs a migration, of the launcher's
  refusing branch, a refused writer drain and the check over a transition
  left open on the old ledger;
- a launcher route back to the installed release without a restore when
  nothing committed, which would amend ADR-0156 decision 5;
- an upgrade of an owner-sized dataset within the owner's 30-minute maximum;
- the published lineage, Kubernetes (including a rollout against an open
  transition) and the off-host recovery set.
