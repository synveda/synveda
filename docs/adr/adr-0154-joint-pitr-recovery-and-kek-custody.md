# ADR-0154: Joint PITR recovery with sealed custody and KEK replacement

- **Status**: Accepted; amended once (scheduled backups, custody generations,
  window expiry and object lock)
- **Date**: 2026-10-22
- **Feature(s)**: Backup/restore & DR, Docker-first portable reference deployment
- **Deciders**: Synveda maintainers

## Amendment 1 (2026-12-21): scheduled backups, custody generations, window expiry and object lock

For the first small-team offer, the owner chose a 14-day point-in-time
window, a daily full base backup, a bucket with compliance-mode object lock
for the window plus one backup interval, and a weekly isolated restore drill.
The owner also chose to seal custody once per key change and to keep the
custodian key on the isolated restore host. Decisions 2 and 4 cannot run on
that schedule. Every backup seals its own bundle with the custodian key, and
nothing expires without an operator. This amendment replaces both decisions
for scheduled operation. Decisions 2, 3 and 7 are implemented. Decision 1 is
implemented for the KEK, which now changes inside the seal's writer stop. A
cipher passphrase change does not yet start a new repository path, and
database and convergence credentials still change before the seal (see the
second set of 2026-12-26 notes). Window expiry (4) is implemented on the current
repository path and on superseded paths, which drills verify and which are
removed once the current path alone covers the window. Object lock (5) is not
implemented. None of it counts as evidence until the object-lock rehearsal
and the live drill pass.

1. **Custody generations.** A new generation is sealed only when an
   escrowed entry changes: the KEK or its reference, the repository cipher
   passphrase, or a database or convergence credential; or when the
   repository locator the header records changes. Bucket credentials
   stay unescrowed and can rotate without a new generation.
   - The sealed header keeps only what holds across backups:
     - the source project, tenant and custodian;
     - the repository locator and stanza;
     - the system identifier, WAL segment size and database names;
     - the KEK references and entry names;
     - a digest of the entries, keyed by a value derived from the KEK for
       this purpose only.
   - The header's SHA-256 is still the envelope row key, and it names the
     generation.
   - Sealing still needs the custodian key, so a seal happens only inside the
     ceremony that changes an entry. The ceremony stops product and identity
     writers under the project lock and records the WAL position before it
     changes anything. It then changes the entries, seals the new generation
     with that position in its header, and takes a full base backup bound to
     it. Writers resume only after that backup completes, so only the
     ceremony's own commits fall between the change and the first bound
     backup.
   - A cipher passphrase change also starts a new repository path, because
     the repository's existing files stay encrypted under the old passphrase.
     The new generation's header names that path. Expiry (item 4 of this
     amendment) keeps running on the old path. Once the window begins after
     the new path's first backup ended, expiry removes the whole old path.
2. **Per-backup binding.** A scheduled backup runs without the custodian key.
   - It recomputes the keyed digest. If the entries differ from the newest
     sealed generation, it refuses and raises an alert. `pitr-mark` refuses
     in that state, and until the first backup bound to the newest
     generation completes.
   - Otherwise it records these facts as pgBackRest annotations on the backup:
     - the generation's name;
     - the product and PostgreSQL image references;
     - the server and pgvector versions;
     - the migration head and ledger digest;
     - the key generation counts;
     - a MAC over those facts and the backup label, under a second key
       derived from the KEK for this purpose only.
   - Annotations live in `backup.info`, which the repository cipher encrypts
     but does not authenticate. The MAC authenticates them, and a restore
     checks it once the generation is open, before the target changes.
   - The backup label, LSNs and WAL range still come from pgBackRest's own
     `info`.
3. **Restore under generations.** `pitr-restore` names a custody generation
   and a target. It opens the generation, then selects from `info` the newest
   backup that is bound to that generation and ends before the target.
   - It refuses in three cases:
     - the generation header and `info` disagree on the system identifier or
       repository;
     - the backup's annotations fail their MAC or name images other than the
       selected ones;
     - the target is a mark at or past the WAL position where a later
       generation's ceremony began, because that target needs the later
       generation's entries.
   - A ceremony that stops between the change and its bound backup leaves
     no trace in the repository. A `latest` restore with the older
     generation then fails the key and authority checks after promotion
     rather than restoring silently.
   - After selection, every other check in decision 3 still runs.
   - `verify` covers only the selected backup (`--set`), and the WAL listing
     starts at that backup, so restore time does not grow with the 15 to 22
     retained backups. The weekly drill adds a full-repository `verify`, so
     corruption in any retained backup is found within a week.
4. **Window expiry.** Backups keep `--no-expire-auto`, and expiry is a
   separate step.
   - It uses pgBackRest time retention: `repo1-retention-full-type=time` and
     `repo1-retention-full=14`, with archive retention left unset. pgBackRest
     measures age from a backup's stop time. It removes a full backup older
     than 14 days only while another backup at least that old remains, and it
     removes WAL older than the oldest retained full. The retained anchor
     therefore ended before the window began, and it and its WAL reach every
     instant in the window.
   - Expiry needs a passing record from the weekly `pitr-drill.sh`, which
     restores the newest backup and records that backup's label and the time
     the drill passed. Expiry reads records from one configured directory on
     the source host. The newest record there must be a pass at most eight
     days old, naming a backup still in the current repository path's `info`.
     Each pass authorises one expiry run, which also covers a superseded path.
     How records arrive is the operator's choice. Without such a pass, expiry
     waits and raises an alert, so the cost is storage, never recoverability.
   - After expiry, `info` must show three invariants:
     - the oldest retained full ended before the window began, or is the
       first backup of a younger repository;
     - WAL is contiguous from it to the newest backup;
     - the drill-verified backup is still present in the current path.

     A broken invariant raises an alert. Object lock keeps a wrong expiry
     recoverable for the lock period, once the `repo-target-time` path below
     is qualified.
   - No expiry names a backup set with `--set`.
   - The drill record is an operational guard. Object lock is the security
     boundary.
5. **Object lock.** The repository bucket has versioning on and a default
   compliance-mode retention: the owner's floor of the window plus one
   base-backup interval, plus the longest base backup's duration and the
   schedule's slack, rounded up to whole days. The extra covers a restore's
   backup, which is selected by its end but whose first objects are older by
   its duration. At the daily interval that is 16 days, as long as each backup
   completes within a day of its scheduled start.
   - Within that limit, every object the window can need, including the
     anchor's files and WAL, is still locked. A scheduled backup that is
     missed or exceeds the limit raises an alert, because the window's anchor
     can then age past the lock.
   - Since 2.55.1, pgBackRest sends `Content-MD5` with every upload. S3
     requires that header, or a checksum header, for uploads to a bucket with
     object lock.
   - On a versioned bucket, `expire` writes delete markers, and locked
     versions stay until their retention ends. The bucket contract therefore
     includes a lifecycle rule that expires a noncurrent version one day after
     it becomes noncurrent, and removes expired delete markers. S3 rounds that
     day up to the next midnight UTC and removes versions asynchronously, so
     the rule sets when a version becomes eligible, not when it is gone.
   - A stolen backup credential can hide or overwrite current objects but
     cannot destroy a locked version. Recovery then reads the repository as it
     stood before the incident with `repo-target-time`, so the restore
     credential needs read access to object versions.
   - Before pgBackRest 2.59.2, `repo-target-time` failed on a prefix with more
     than a thousand versions. The image pin moves to at least 2.59.2 before
     that path is qualified.
   - Each bucket behaviour is qualified first on the rehearsal server and then
     on the owner's bucket before it is claimed.
6. **Where the custodian key lives.** The source host holds the custodian key
   only during a seal. The isolated restore host holds it permanently, along
   with the custody bundles and a read-only restore credential, so that the
   weekly drill runs unattended. That host never has access to the source
   storage.
7. **Digest and MAC construction.**
   - Both keys come from HKDF-SHA256 over the 32 bytes the KEK file's hex
     encodes, with an empty salt and a 32-byte output. The labels are
     `synveda pitr custody entries v1` for the entry digest and
     `synveda pitr backup binding v1` for the MAC. A change to either
     construction changes its label.
   - Each value is HMAC-SHA256 over a sequence of UTF-8 strings, each
     prefixed with its byte length as a 32-bit big-endian integer.
   - The digest covers each escrowed entry's name and exact file content,
     trailing newline included, in the fixed sorted order of the twelve
     entry names.
   - The MAC covers the backup label, its start and stop LSN and its start
     and stop WAL segment, then nine facts in a fixed order: the generation's
     name, the product and PostgreSQL images, the server version number, the
     pgvector version, the migration head, the migration ledger digest and
     the deployment and tenant key generation counts. Every fact is a
     non-empty string without whitespace, because pgBackRest removes an
     annotation whose value is empty.
   - The annotations are named `synveda-` followed by the fact's name with
     hyphens for underscores, plus `synveda-binding-mac`. The planner tests
     pin a known-answer vector for each construction.

Implementation notes (2026-12-23):
- `pitr-seal` refuses, before it stops writers, when neither the entries nor
  the header's repository locator changed; scheduled backups and marks refuse
  a changed locator until a new generation is sealed. Its position
  is a restore point named `synveda.ceremony`, which no mark can be named, so
  every ceremony's position follows the previous one. The bound backup is
  taken before the header is sealed; both happen while writers are stopped.
  A ceremony that fails after the stop leaves writers stopped and the project
  lock held.
- A restore refuses a later generation found either in its `binding.json` or
  as a backup annotated with another generation that started after this
  generation's position. A restore host therefore keeps every generation's
  `binding.json`.
- After promotion, replay must have reached the last WAL segment the plan
  needed. A segment that cannot be fetched during replay, or that was removed
  after planning, ends a `latest` restore there and PostgreSQL promotes; no
  check before the restore can see that.
- Selection checks the binding, images and repository before `verify`, so a
  refused restore does not wait for it.
- Generations sealed under decision 2 cannot be restored. A custody root that
  still holds one is refused by name.

Implementation notes (2026-12-26):
- The weekly drill runs the full-repository `verify` as `pitr-verify`
  through the restored target's PostgreSQL, after the timed restore and only
  when it passed. A drill passes only when both pass, so a failed full verify
  also holds expiry. Records use `synveda-pitr-drill-v3`; expiry refuses
  older formats, another project's records and a record dated more than five
  minutes ahead of the source host's clock.
- `pitr-expire` records the `finished_at` of the pass it spends, and the
  backups present, beside the project's `pgbackrest.conf` before pgBackRest
  runs; only a later pass authorises the next run. A failed run therefore
  spends its pass. The claim is marked checked only after the window check
  passes; until then every run is refused, so an operator reconciles a
  failed or broken expiry against the recorded backups.
- Restore starts only from a bound backup, so the anchor is the newest
  bound backup that ended before the window began. Expiry waits while
  pgBackRest's own anchor is unbound or newer than the drill-verified
  backup, which pgBackRest would otherwise remove.
- The invariants are a lower bound. The anchor is the newest full backup
  that ended before the window began, else the oldest backup; it, every newer
  backup and the drill-verified backup must remain. The window is measured
  from a time read after `expire` returns, so it starts no earlier than
  pgBackRest's own.
- `compose.sh pitr-expire` exits 75 while it waits for a drill and 65 when a
  backup or WAL the window needs is missing afterwards; schedulers call the
  script, since make reports every failure as 2. Neither keeps the project lock, so
  scheduled backups continue.

Implementation notes (2026-12-26, ceremonies):
- `pitr-seal`, given a replacement KEK pair, replaces the KEK inside its
  writer stop. After the restore point it runs `synveda kms rewrap` with the
  installed KEK as the retiring one, then installs the replacement into the
  project secrets, key before reference, so an installed key shows that the
  rewrap finished. Before the stop it refuses unless the newest generation
  escrowed the installed KEK unchanged and the database names only that
  KEK's reference, so the retiring KEK stays escrowed in a generation. That
  does not repair an earlier unrestorable interval left by a credential
  changed before a seal (see the consequences below). Within one run the
  seal works from a private copy of the replacement files. Writers are
  recreated so they load the new KEK. Standalone
  `kek-rewrap` refuses while PITR is enabled or the project keeps a
  `pgbackrest.conf`.
- Right after the restore point, the ceremony writes `pitr-ceremony.json`
  beside `pgbackrest.conf` durably, with the generation, the position, the
  replacement's reference and a SHA-256 of its key, the PostgreSQL and
  product images, the custodian and the custody root. While it exists, only `config`, `down`,
  `reset` and `pitr-seal` run, besides the host commands, which start no
  containers. A rerun of `pitr-seal` must present those same inputs; it
  starts PostgreSQL alone and finishes from the recorded position. It keeps
  a backup that started after the position and a generation published with
  that position, and binds the backup again
  (pgBackRest annotations are idempotent). It closes the record and leaves
  the writers for `compose-up`. So the first backup bound to a generation is
  always the ceremony's own. The earlier recovery, `up` then `pitr-backup`,
  resumed writes before any backup was bound. `reset` removes the record with
  its cluster.
- The owner decided on 2026-12-26 that the ceremony changes only the KEK and
  the cipher passphrase. Only the KEK change is implemented: the ceremony
  still reads the passphrase from the existing configuration, and the switch
  to a new repository path is deferred to the next change. No command
  rotates database or convergence credentials; they change before the seal,
  and the consequence below about changes made outside the ceremony applies
  to them.

Implementation notes (2026-12-28, repository paths):
- The owner decided on 2026-12-28 that the cipher change lands in two parts;
  the first, implemented, works with one path per project. A drill reads
  exactly its generation's repository, because restore refuses any other, so
  a drill record needs no path of its own: expiry looks the generation up in
  the custody root. Expiry refuses when the configured repository is not the
  newest generation's, as scheduled backups do, and authorises only on the
  newest pass of a generation on that repository, while the newest record on
  any repository must still be a pass.
- The restore marker (`synveda-pitr-restored-v3`) lists the repository of
  every generation in the custody root, and the archive guard refuses a
  target path equal to, inside or holding any of them on the same endpoint
  and bucket. A path the source starts after the restore is not in the
  marker.
- A configured repository path has one spelling: no empty segment and no
  trailing slash. Locators sealed earlier stay readable, and comparisons use
  each path's canonical spelling, since pgBackRest drops a trailing slash and
  refuses an empty segment. A seal refuses a path that holds or lies
  inside another generation's path on the same endpoint and bucket. Expiry
  matches a generation to the configured repository by its whole locator,
  port included.
- The owner also decided that any change of path, bucket or endpoint goes
  through the ceremony, from a replacement `pgbackrest.conf`; that an
  in-place locator edit followed by a seal is refused once a generation
  exists, in the change that adds the ceremony route; and that the weekly
  drill verifies each superseded path still in the window.

Implementation notes (2026-12-29, repository move):
- The owner split the move once more on 2026-12-28: the ceremony route
  first, then expiry, removal and drill verification of superseded paths. A
  production move waits for the second part.
- `pitr-seal` takes a replacement `pgbackrest.conf`, matched on a rerun by
  its SHA-256, and runs `info` against it before the writer stop: it must
  open and hold no stanza. Its storage must not overlap any generation's, so
  a passphrase change always takes a new path. The port joins endpoint,
  bucket and path as what chooses the objects read: without a replacement, a
  seal refuses when any of them differs from the newest generation's, while
  region, URI style and credentials may change in place. A seal also refuses
  a cluster other than the one the newest generation sealed.
- Inside the stop, `check` puts the ceremony position on the superseded path
  and its newest full backup is annotated with the successor's ceremony
  position and generation. Restore treats the annotation as a boundary, a
  second signal behind the successor's `binding.json`; it carries no MAC,
  since a forged one can only refuse a restore. The superseded configuration
  and a `path.json` (`synveda-pitr-superseded-v1`) are written beside the
  project before the replacement is installed by rename, and PostgreSQL is
  recreated to stage it. Ceremony record v2 holds both files' digests, and
  the installed file tells a rerun which side of the switch it is on.
- The owner accepted on 2026-12-28 that a restored target's marker covers
  only the source paths known at its restore, as a documented limit.

Implementation notes (2026-12-29, superseded path verify):
- The owner split the follow-up on 2026-12-29: drill verification of
  superseded paths and the hold first, then their expiry and removal. A
  failed or missing superseded verify holds expiry on every path but leaves
  the drill passed, since the restore host cannot know which paths are still
  live. A path eligible for removal will not need a passing verify, and in a
  chain of moves a path is removed only once the current path alone covers
  the window.
- The drill presents each superseded path's configuration as
  `<generation>.conf`. The generation's custody bundle is opened, and the
  configuration must name that generation's repository with the escrowed
  passphrase before a `pitr-path` one-shot verifies every backup and the
  archive on the path. Drill record v4 lists each result, and expiry
  refuses v3 records as retired, with no compatibility reader.
- `pitr-expire` reads `pitr-superseded/` before it spends a pass: every
  record must name generations the custody root holds and a configuration
  for that generation's repository apart from the installed one, and the
  authorising drill must have verified every path.

Implementation notes (2026-12-29, superseded path expiry and removal):
- One expiry trims or removes every superseded path. Once the current path
  holds a full backup bound to one of its generations that ended before the
  window began, it alone covers the window, and every superseded path whose
  successor bound its first backup is removed without a verify; until then
  each is trimmed by the same retention, keeping its marked backup and the
  WAL archived until the move, and only the trimmed paths need the verify.
- Expiry claim v2 lists each trimmed path and latches on an unsettled trim.
  Removal records its start in `path.json`, so a removal that stops short
  (74) is finished by the next authorised run; it is confirmed from `info`
  and a root listing holding only directory markers, and `path.json` stays
  as the tombstone once the kept configuration is deleted.
- On a bucket with object lock, removal proves only that no current object
  remains; the erasure bound counts locked versions under the lifecycle rule,
  as for the current path.

Consequences:
- While drills pass, erased content in backups becomes eligible for removal
  within about 24 days: up to 22 days until the next expiry, then up to two
  under the lifecycle rule, with no deadline for the removal itself. It takes
  longer while drills fail. Compliance mode lets no one shorten a lock,
  including the bucket owner. Completed tenant erasures must be reapplied
  after any restore.
- The seal ceremony's writer stop lengthens the yearly KEK replacement's
  outage by the bound backup's duration and extends it to sign-in.
- A change to an escrowed entry made outside the ceremony, which today means
  a database or convergence credential, stops scheduled backups and marks
  and raises an alert. Instants from that change to the
  next ceremony hold product and identity commits and can never be restored,
  so the RPO does not hold for them.
- Anyone who compromises the restore host and has read access to the bucket
  can open every generation. That is the price of an unattended drill. The
  quarterly manual restore still times retrieval from the custodian.

Options considered:
- **Seal every backup with the custodian key on the source host** (the
  original decision 2). Rejected: the key would sit online on the source host.
- **Seal each generation to a custodian public key.** Backups could then seal
  without the private key. Rejected for this offer: it needs a new envelope
  and key format, and drills still need the private key.
- **The custodian presents the key for each drill.** Rejected by the owner:
  expiry would stall whenever a drill waited.
- **Restore across a generation boundary** (an older backup replayed past the
  change, with the newer generation's entries). Deferred: it is new
  mechanism, and the ceremony's writer stop closes the same gap.
- **Keep the newest drill-verified backup under monthly drills.** Rejected:
  retention could grow to about 45 days.
- **Treat a clean `verify` and a custody reopen as verification.** Rejected:
  no restore would prove the remaining set before older data goes.
- **Predict pgBackRest's keep set in a separate planner.** Rejected: it
  repeats time retention and would stall at every pin change. Invariants
  checked after expiry, with object lock behind them, do the same job.
- **Expire specific sets with `--set`.** Rejected: pgBackRest documents that
  option as overriding retention, and time retention already expresses the
  window.
- **Governance-mode lock.** Rejected: an administrator with bypass permission
  could delete locked versions. The owner chose compliance mode.

## Context

The first supported self-installed deployment is single-host Compose with the
bundled PostgreSQL 17 cluster. That one cluster holds both the `synveda` and
`keycloak` databases, and a file-backed local KEK wraps every deployment and
tenant data key. [ADR-0123](adr-0123-opt-in-compose-physical-backup.md)
added an opt-in pgBackRest image that archives encrypted WAL and full base
backups to an operator-owned S3-compatible bucket over verified TLS. It had no
restore command, no record of which keys and credentials a backup needs, and
no way to replace the KEK. The paired logical tools in
[ADR-0112](adr-0112-small-team-operational-evidence.md) remain unencrypted,
same-host and writer-quiesced, and two dumps are not one transaction.

A local pgBackRest 2.59.1 rehearsal (2026-10-22) found three behaviours that
any restore must work around:

- `verify` does not report a WAL segment missing from the middle of the
  archive, and it exits 0 even when it reports a corrupt object.
- A restore to the end of the archive across such a gap promotes silently
  at the gap and loses every later commit.
- A restore to a named target beyond the gap fills the target volume and only
  then fails with "recovery ended before configured recovery target was
  reached".

A physical copy also brings the source's `pg_authid` with it, so the restored
cluster accepts only the source's database role credentials.

## Decision

1. **Recovery mode.** For bundled Compose PostgreSQL, the supported recovery
   mode is pgBackRest base backups plus continuous WAL in one encrypted S3
   repository. One WAL stream covers both databases, so one recovery target
   gives a consistent product and identity point without pausing writers.
   Paired logical recovery stays as a planned-interruption fallback and is
   never called PITR. Use CNPG/Barman ([ADR-0122](adr-0122-provider-owned-object-store-backup-seam.md))
   only for an actual CNPG deployment. Customer-operated PostgreSQL keeps its
   own recovery service.
2. **Custody bundle.** Each `pitr-backup` generation produces
   `custody.svrc`. It holds the KEK and its reference, the Keycloak
   convergence credential, the source cluster's role credentials and the
   repository cipher passphrase. It is sealed with the existing XChaCha20-Poly1305
   envelope under a separate 256-bit custodian key and the new
   `recovery.custody` purpose. The clear header contains identifiers only:
   source/backup identity, product and PostgreSQL image references, the
   repository locator, backup label, LSN/WAL range, system identifier, server
   and pgvector versions, migration head, ledger digest, KEK references and
   custodian label. The header's SHA-256 is the envelope row key, so a
   replaced header or a body moved under another header does not open. The
   bundle never goes to the bucket. The custodian moves it off-host by their
   own route. Bucket credentials are not escrowed, because the owner can
   reissue them. For scheduled backups, amendment 1 seals one generation per
   change to the escrowed entries and moves per-backup facts to annotations.
3. **Restore ceremony.** `pitr-restore` targets only a fresh, confirmed
   project. Before it changes any target state it opens the custody bundle and
   requires the selected product and PostgreSQL images to match the header.
   Amendment 1 moves this image check to the selected backup's authenticated
   annotations. It reads `info`, `verify` and the WAL listing and refuses any
   non-zero verify counter. It proves every segment from the base backup's
   start to the target exists on one timeline. Supported targets are
   `latest` and a restore mark recorded by `pitr-mark`. The restore then
   installs the escrowed credentials into the target, restores with
   `archive-mode=off`, starts PostgreSQL with archiving off and waits for
   promotion. After that it reruns authority convergence, runs the read-only
   `migration-check`, the restored tenant/audit/key verifier and wrong-key
   refusal, and finishes with browser acceptance. The target records a
   restore marker. Every later PITR action on it is refused until its
   repository configuration names a different path.
   A restored cluster keeps the source system identifier, so without this it
   could archive into the source stanza.
4. **Retention.** Every base backup still runs with `--no-expire-auto`.
   Retention is an explicit operator expire, run only after an independent
   restore has verified a newer generation. No command deletes the last
   verified generation. Amendment 1 replaces this for scheduled operation:
   time-window expiry runs after each passing weekly drill.
5. **KEK replacement.** `synveda kms rewrap` reads the retiring KEK from
   `SYNVEDA_KMS_PREVIOUS_KEY[_FILE]`/`…_REF` and the replacement from the
   ordinary KMS settings. It rewraps every deployment and tenant generation,
   retired ones included, by compare-and-set from the previous reference. It
   refuses a row on any third reference, resumes after interruption, appends a
   content-free `tenant.key.rewrapped` event per changed tenant, and finishes
   only after every generation opens under the replacement. Product writers
   are stopped while it runs. For scheduled operation, amendment 1 runs this
   inside its seal ceremony, whose writer stop is wider and longer.
   Generations taken before the replacement keep their own custody bundle with
   the previous KEK.
   `recovery-verify` now requires every generation to name and open under
   the supplied KEK, so a stale or incomplete custody set is refused.

## Options considered

1. **pgBackRest PITR with a sealed custody bundle** — selected; one tool owns
   WAL, encryption and object-store protocol, and one Synveda envelope owns key
   custody.
2. **Encrypt and copy the paired logical archives off-host** — still not
   PITR, still two independent dumps, and still a writer outage per backup.
3. **Escrow the custody files unencrypted beside the bucket** — keys and
   database would then fail together. A SHA-256 list detects accidents but not
   replacement.
4. **A new KMS/HSM framework** — no customer requirement names a provider. The
   existing `Kms` boundary stays the seam.

## Consequences

- Positive: one consistent product and identity recovery point. A missing
  segment, corrupt object, wrong passphrase, untrusted CA, revoked credential,
  mismatched image or stale KEK is refused before the target changes. Reports
  and logs carry identifiers and timings, never credentials or content.
- Negative / accepted: RPO is bounded by WAL archive latency, with the
  60-second `archive_timeout` as a ceiling rather than an objective. RTO grows
  with database size and WAL replay. Physical restore preserves the source's
  database role credentials, so their rotation is a separate act after
  recovery. Only 16 MiB WAL segments and one timeline per generation are
  supported. Time and LSN targets are not offered.
- Reversal trigger: a live S3-compatible provider that fails integrity, TLS or
  restore objectives, or measured RTO above the owner's objective, reopens the
  tool choice. A customer that selects a KMS/HSM provider gets that provider
  behind `Kms`, with this ceremony retained for local custody.

## Compliance notes

Backup, custody, restore and rewrap are deployment-administrator acts. They
never serve application requests. A restored deployment is admitted only
through ordinary OIDC, Cedar, forced RLS, VedaFlow and content-free audit, and
the operator reconciles current external disables and policy before opening
traffic. A historical restore does not prove present-day authorization.
Rewrap audit events carry KEK references and counts only.
