---
title: "OPS-12: Consumer installation and harness setup"
labels:
  - epic:OPS
  - phase:4
size: XL
---

# OPS-12: Consumer installation and harness setup

## Problem and evidence

Start: `f9620cd2d51d18873523e9ab1abec1b3464c13ec`, clean `main`, workspace
version `0.4.0`. The owner subsequently authorized merging the CI fixes and
publishing a successor from latest main. v0.4.1 and v0.4.2 tagged publication
stopped before their final signed asset sets. The next immutable version,
v0.4.3, was published from `2acc66f02625727b2ccdfe223358468bf10eef85`
after exact-artifact draft recovery. Never replace the existing tags, images or
charts. The earlier v0.4.0 release remains at
`e59284619567d6a13b70ce3f3b3e81121b7621e6`.

Deliver authenticated local evaluation through the existing Compose graph and
native client-only installation. Keep external PostgreSQL, generic OIDC,
Keycloak, Cedar, forced RLS, VedaFlow, audit, session ownership, governed Skills
and durable spooling. Ordinary shutdown retains both databases and their keys.

Published commands: `./synveda-compose up|down|status|logs|credential|sample`,
`synveda login --gateway URL --profile NAME`, `synveda whoami --profile NAME
--json`, `synveda plugin install --scope user|project|local`, and
`synveda mcp install|uninstall --client CLIENT`. `synveda init` refuses.
The v0.4.3 client implements `up/down/status/logs/doctor/setup/adapter` under
[ADR-0116](../adr/adr-0116-native-consumer-commands.md); these were not in the
v0.4.0 binary. The [consumer command guide](../CONSUMER_CLI.md) owns their
exact scope, observation and receipt contracts.
The published reference launcher prepares host files before Compose. This
release adds a plain-Compose bundle with native named-volume recovery reports.
Release CI packages it and requires its separate lifecycle and recovery reports
before publication.

The v0.4.0 release used GHCR only. Current release builds six images once per
native Linux architecture: product, postgres, cnpg-postgres, keycloak, proxy and
browser-acceptance, then copies the same OCI candidates to Docker Hub and GHCR.
Native binary archives contain CLI, gateway and worker for
macOS arm64 and Linux x86_64. The plugin archive contains compiled Claude,
Codex and Copilot hooks but requires system Node. The installer downloads server
artifacts for every client. Credentials still assume HOME/XDG. The v0.4.3 client
fixes Claude removal/replacement scope and serializes credential refresh, login
persistence and logout across updated CLI processes; published v0.4.0 lacks both
fixes.

## Scope

1. Extend the existing release workflow with Docker Hub, immutable version
   refusal, registry-specific manifests, anonymous native pulls and existing
   full deployment gates. Authenticate release artifacts and document owner setup.
2. Make the same Compose graph start fresh through named-volume initialization
   and completed-successfully dependencies, without host secret preparation.
   Preserve missing-key refusal, identity, first-credential retrieval and paired
   recovery. Qualify plain Compose, then route native lifecycle commands to it.
3. Implement public-API setup and unified adapter routes through existing
   installers, exact scope, consent, private receipts, locks, atomic edits and
   conflict-safe removal. Use supported native commands and reviewed vendor
   versions. Distinguish configured, trusted, loaded, replayed and live evidence.
4. Package private pinned hook runtimes and client-only artifacts for native
   macOS/Linux/Windows x86_64 and arm64 where dependencies support them. Add
   Unix/PowerShell installation, OS-aware private paths/ACLs and concurrent refresh
   protection. Never equate cross-build, emulation or WSL with native execution.
5. Run artifact-based login, recall, lifecycle, denial, outage, recovery and
   uninstall acceptance. Record cold/warm timings and download size. Keep the
   published README/UI/help/version contract consistent. Homebrew/WinGet follow
   qualified direct artifacts and separately authorized publication.

## Non-goals

No second installer framework, deployment supervisor, authority bypass, native
Windows server/database, mobile/BSD distribution or implicit data migration.
No publication, account changes or package-manager submission without approval.

## Architecture seam

Extend the current release workflow and Compose/runtime graph; route new client
commands to existing public APIs, plugin/MCP installers and credential authority.
ADR-0115 records the registry increment, ADR-0102 the candidate volume layout,
and ADR-0065 amendment 11 exact native plugin scope. ADR-0027 amendment 4 records
the shared bounded credential mutation/refresh lock. ADR-0116 records the native
routes, shared local-operation lock, ownership receipts and managed observation
checks. Registration scope and project-level observation consent remain separate
decisions; Codex/Copilot hook registration and vendor trust remain manual.

## Acceptance criteria

Each scope increment must have artifact-based behavior and refusal tests. A
fresh consumer needs Docker/download tools only for local deployment, and no
Docker/server download for a client connected to an existing gateway. Harness
configuration preserves unrelated entries, exact scope, trust and credentials.
Every claimed native platform and live client requires its own execution report.

## Required tests

Available host: macOS arm64, Node 24.18.0, Rust 1.96.0, OrbStack, Compose 5.1.2,
Helm 4.2.3. PowerShell and native Windows/Linux/macOS Intel execution environments
are unavailable here. Retained deployments must not be reset or reassigned.

Required local checks: `make check-fast`, focused Node packaging/release tests,
`make check-release-parity`, `make check-deploy chart-lint`, and `git diff --check`.
Rust increments also require formatting, strict CLI Clippy and focused tests.
Report services, credentials and native platforms separately from test failures.

Concurrent-conversation verification on 2026-09-23 used captured Claude Code
2.1.241 frames, the built hook, isolated PostgreSQL, and local Git worktrees.
Ordinary exit now retains the native binding and `clear` closes it; duplicate
event IDs with different content conflict. A new live two-conversation,
resume, fork and subagent run remains open: this host has Claude Code 2.1.241
but no native login, isolated provider credential or Synveda bearer. The next
action is an explicitly authorized provider run in a disposable configuration,
capture of the native child/fork fields, and comparison against persisted
session/event provenance. The same-gateway cross-principal switch of one native
ID also needs a stable authenticated namespace: Stop and PreCompact are local
only, so the current spool cannot prove a principal change at those hooks.
Until that is resolved, start a new native conversation when changing
principals. A fixture replay alone does not qualify the live claim.
An offline native run that never opened a Synveda Session still needs a
SessionStart for that same native ID; a later different conversation cannot
guess its placement and promote its undelivered events.
The same shared-runtime audit found and fixed a Codex/Copilot regression:
native runtime exit must flush without ending the task. Existing captured-frame
tests failed on an unexpected `/end` call before the fix; Codex's eight and
Copilot's 31 tests pass after it. An origin-mismatched Copilot start also now
holds the saved spool byte-for-byte. Registry fixture/digest checks, shared MCP
interleaving and the fresh captured-Claude/Python/TypeScript gateway workflow
pass. These replays do not replace an authenticated native multi-conversation
run for the three harnesses.
Two additional failing-then-passing regressions pin automatic spool lookup and
background retry to the persisted client installation ID. A copied spool from
another installation is held; explicit operator recovery remains separate.
An unwritable installation-ID store also now refuses automatic binding rather
than minting a different namespace at each hook invocation.

Earlier OPS-12 results: `make check-fast check-release-parity` passes (48 Node tests
plus deterministic packaging/Helm parity). `cargo fmt --all --check`,
`SQLX_OFFLINE=true cargo clippy -p synveda-cli --all-targets -- -D warnings` and
`SQLX_OFFLINE=true cargo test -p synveda-cli -- --test-threads=1` pass; the latter
has 185 unit, 3 database-boundary, 5 MCP replay, 5 native-installer fixture
and 5 cross-process credential tests (203 total). Eight simultaneous native CLI
processes share one rotating-token refresh; separate profiles retain both
updates, logout waits for an in-flight refresh, a killed process releases its
lock without rewriting credentials, and failed refresh preserves private bytes
and the existing pre-emptive fallback. These use a loopback mock gateway, not a
live issuer or harness. Lock timeout, symlink/hardlink refusal, private modes,
exclusive temporary creation and diagnostic redaction also pass.
`make check-deploy chart-lint` passes (382 Node tests, zero skipped,
plus deployment/Helm/static portability gates); `git diff --check` passes.
The first full CLI/deployment runs could not bind sandboxed loopback listeners;
rerunning with local socket access resolved that environment restriction.

Candidate packaging and all 48 release-parity tests also pass with Compose
2.38.2, the hosted runner's version. The generated graph preserves explicit
`create_host_path: false` in the archive; a live missing-source check with both
2.38.2 and 5.1.2 refuses without creating a host directory. OPS-2 failover
fixtures cover transport errors, bounded retry exhaustion and authorization
refusal while retaining the pre-existing session and one idempotency key.
`make claude-acceptance` passes on fresh isolated PostgreSQL fixtures locally.
The [hosted replay rerun](https://github.com/synveda/synveda/actions/runs/35587876306/job/106311668496)
also passes without a database change; the original bootstrap refusal has not
reproduced in either run. `make check-demos` passes all seven fixture tests and
validates 91 executable demos against the generated public contracts.

Claude Code 2.1.241 was exercised through the built native CLI in a private
`CLAUDE_CONFIG_DIR`, using an inert test marketplace outside the user's config.
Project install, repeated install, forced replacement and project uninstall
passed while a user registration survived. Fixture registrations were then
removed. This proves native registration/scope, not hook or MCP loading.

The local container candidate uses cached Linux ARM64 images on OrbStack
(macOS ARM64 host), not anonymously published Docker Hub images. Real browser
issuer/PKCE login, an API operation, logout/401, two opt-in public-workflow sample
runs, deliberate password retrieval and absence of that password from logs
passed. The reusable `--consumer-candidate` gate also passed fresh ordinary
startup, repeated initialization, missing-key refusal, lost-installation-volume
refusal beside retained PostgreSQL, and down/up preserving all secret hashes,
identity and the sample receipt. All nine reported checks passed. Its report
identifies a dirty source tree and cached local images; this is not release
verification, anonymous registry evidence or new container-build evidence.
An initial mount-layout failure and stale metadata from edited bind-mounted
files were corrected; the final drill used immutable extraction.
macOS Intel, native Linux clients, native Windows (both architectures), Docker
Desktop and new live Claude/Codex/Copilot lifecycle runs remain unverified.

Measured with Docker engine 29.4.0 / Compose 5.1.2 on OrbStack: fresh **state**
startup 278.393s, retained-state startup 223.027s, browser login/API/logout 1.690s.
Every required consumer image was already cached. Cold-download bytes/time and
first authenticated harness-call time are unmeasured; no release startup budget
is established from this one host. The host had development tools installed;
a separately restricted-PATH consumer environment is still required.

Both task-owned projects (`synveda-local-acceptance-ops12` and
`synveda-local-acceptance-132bc91b`) were stopped with their installation,
PostgreSQL and browser volumes retained. The temporary empty volume used to
prove lost-installation refusal was removed after checking its test label.
No unrelated retained deployment was reset or reassigned. The local detailed
report is `/tmp/synveda-ops12-consumer-qualification.json`; these recorded facts
and the runnable gate, not temporary control files, are project truth.

### Named-volume recovery evidence (2026-09-21)

The named-volume recovery increment passed the complete extracted candidate gate
on macOS arm64 / OrbStack, Docker Engine 29.4.0 and Compose 5.1.2. All 20 reported
checks passed: ordinary startup/recreation, missing-key and lost-installation
refusals, recovery-in-progress refusal, real browser issuer/PKCE/API/logout,
repeated sample use, quiesced logical backup, damaged archive and duplicate-ID
refusal, exact restore confirmation, retained-target refusal, tenant/audit/key
verification and wrong-key refusal, original sealed secret hashes, restored
browser identity and the original sample receipt. The restored proxy had no
public port and logs contained no private values. Both projects were stopped
with their installation, PostgreSQL, browser and recovery volumes retained;
no unrelated deployment was reset or reassigned.

This was a dirty working-tree candidate from `601aa6d46cb46eb52a73236c93fcc4a3b68695ec`,
using cached local Linux ARM64 images and a newly built PostgreSQL image with
the changed backup project allowlist. It is not anonymous registry or native
Linux-host release evidence. Fresh-state startup took 278.283s, retained-state
startup 217.903s, paired backup 13.156s and private restore 220.034s; required
images were cached, so cold-download size/time remain unmeasured. The first
restore exposed omitted empty credential directories; the shared recovery
copy now preserves them, and a fresh immutable extraction passed. Its failed
target remains stopped for diagnosis. The detailed local passing report is
`/tmp/synveda-ops12-paired-verified.json`; these facts and the runnable gate are
the durable evidence, not that temporary path.

`make check-fast check-release-parity` passes with 55 Node tests plus packaging
and Helm parity. `make check-deploy chart-lint` passes with 389 Node tests,
zero skips, and the deployment/Helm/portability contracts. The existing
evaluation socket fixture needed local socket access; its sandbox refusal was
an environment restriction. Focused native logical-recovery tests also prove
that retained tables or active database connections prevent either restore.
Consumer and private-restore renders pass with Compose 2.38.2 and 5.1.2.
No Rust, schema, generated API or SQLx contract changed in this increment.

### Native command increment (2026-09-21)

The source CLI now routes lifecycle through the exact extracted consumer graph,
with closed Docker child settings, local-engine/version checks and a private
engine/project/bundle receipt. First startup refuses retained unowned resources;
partial startup can retry with its original receipt. Normal shutdown retains
the database, installation, browser and recovery volumes. Read-only status/logs
and doctor distinguish configured prerequisites from product authentication.

Public-API `setup` lists visible projects or verifies one active project and
workspace before updating the existing root config. Workspace/project creation
remains in console onboarding. Observation defaults off; enabling it binds a
private receipt to the project, workspace and selected credential profile.
Updated hooks use the Git root even when invoked below it, and require the
matching local receipt for managed observation. Missing, copied or changed
managed config cannot silently grant recording. The packaged Claude runtime has
a checked contract marker so the new route refuses historical plugin bytes.

`adapter` wraps the existing Claude and registry-backed MCP installers. Exact
scope, private intent receipts, atomic file replacement, shared OS locking and
conflict-safe removal preserve other entries and native registrations. Claude's
managed route is project/local only. Native trust/loading and the manual
Codex/Copilot hook steps are not inferred from configuration. Updated older
plugin/MCP mutation routes share the same process lock.

The built macOS arm64 CLI passed a fresh native `up`, `status`, bounded `logs`,
`doctor` and `down` against the earlier extracted named-volume artifact on OrbStack.
The unchanged browser fixture then passed real issuer/PKCE/console login, an
authenticated API operation, logout and post-logout 401. This uses cached local
Linux ARM64 images and the dirty source CLI, not anonymous release bytes or a
new native harness session. The task-owned project is
`synveda-local-acceptance-native-01`; its local CLI receipt is under an isolated
temporary XDG directory. After native shutdown, no project containers remained;
the installation, PostgreSQL and browser volumes were retained. No unrelated
deployment was changed. Native client-only artifacts, private Node, Windows
ACL/path handling and hosted/native client qualification remain open.

Focused tests cover native subprocess lifecycle/refusals, API denial, setup
consent, interrupted Claude registration, MCP drift/unowned refusal, unrelated
JSONC preservation and cross-process lock waiting. The existing refresh fixture
now explicitly makes accepted sockets blocking: macOS inherited the listener's
nonblocking mode and intermittently failed before receiving HTTP bytes. No
production credential logic or assertion was weakened. Adapter tests also cover
nested repositories and receipt/profile/selection/missing-file consent refusal.
Archive replay checks the new hook contract and uses extracted bytes for consent
and the existing Codex/Copilot lifecycle suites.

Validation passes: formatting, strict CLI Clippy, all 211 CLI tests, 107 shared
adapter tests, 35 extracted plugin tests, `make check-fast`, and
`make check-deploy chart-lint` (389 Node tests, zero skips, release parity and
deployment/Helm/portability contracts). `git diff --check` passes. Local sockets
and Docker required execution outside the restricted sandbox. The pnpm shim
could not retrieve its package-manager signature in that environment; adapter
compilation and tests used the already installed locked TypeScript compiler and
Node directly, without changing dependencies or disabling signature checks.

### Private runtime and Unix client increment (2026-09-21)

ADR-0065 amendment 12 extends the existing release pipeline and shell installer
with a client mode. Four native Unix build targets package the existing CLI,
three adapters and private Node 24.21.0, pinned to upstream archive SHA-256s.
The Node executable and complete upstream licence are retained; npm, Corepack,
server binaries, console and Compose artifacts are absent from the client
archive. Claude's copied plugin carries the private runtime and names it in
both hook and MCP manifests. Codex/Copilot keep their manual registration and
trust steps, using the printed private Node and hook paths.

Installation requires only shell/download/archive/checksum tools. It verifies
the archive, rejects links/traversal before extraction, checks a bounded content
inventory and executes the native CLI/runtime identity probes before mutation.
Private ownership receipts and an exclusive installer lock protect versioned
releases, a stable user-local launcher and an atomic current link. Reinstall
preserves earlier releases, deployment data, credentials, spools and vendor
configuration. Unowned or modified files fail closed. The CLI discovers the
client marketplace first and refuses a damaged client link instead of selecting
a historical plugin. An interrupted installer lock requires inspection; automatic
client artifact removal remains open. ADR-0132 adds publisher-attestation
enforcement to the current source bootstrap, with qualification recorded below.

The extracted candidate passed on macOS arm64 using a source debug CLI and the
official pinned Node archive. It used a private home containing spaces,
apostrophes and Unicode and a PATH without Node, Docker, compilers or package
managers. Installation, CLI/runtime execution, all three hook entry points,
repeat installation with retained deployment bytes and Codex/Copilot lifecycle
replays passed. These are mock-gateway replay and native executable checks, not
real issuer or native harness qualification. The local report records source
`b861fa708e8bd83cd9777bdb5a14e969a8c68ded` with dirty-tree evidence. Cold network
download size/time and first authenticated harness call remain unmeasured.

The final debug-CLI archive is 54,258,566 bytes, SHA-256
`84ca08cb2a46cfeb828c435fb42f087292ae1525a4f0c8d44729f23c111f521b`.
Local file-backed installation took 2.061s and repeat installation 2.128s;
all six artifact checks and 31 extracted Codex/Copilot replay tests passed.
Claude Code 2.1.241 also accepted the extracted plugin manifest in an isolated
configuration directory; that proves manifest acceptance, not loading.
The source CLI's seven plugin unit tests and five native scope fixtures pass,
as do formatting and strict CLI Clippy. The artifact replays and the existing
deployment evaluation fixture need local socket access; sandbox socket refusals
are environment restrictions, not passing behavior checks.
`make check-fast`, `make check-release-parity` (69 Node tests) and
`make check-deploy chart-lint` pass; the latter includes 403 Node tests with
zero skips plus deployment, Helm and portability contracts. `git diff --check`
passes. No schema, generated API, SQLx metadata or dependency lockfile changed.

Release assembly now requires six native client reports matching the archive
hash/size, source, platform and Node pin. Tagged publication additionally requires
clean source and matching CLI version; the reports enter the attested checksum
inventory. The Windows storage and installation increments below record their
separate native evidence. The four Unix release jobs remain unqualified;
a matrix row alone does not establish a working or private client.

### Client platform boundary prerequisite (2026-09-21)

[ADR-0117](../adr/adr-0117-client-platform-boundaries.md) isolates the Unix
deployment peer-witness reader while preserving its original ownership,
no-follow and bounded-read checks. Other platforms explicitly refuse that
witness. Unix-only direct dependencies and imports are conditional. One shared
14-case fixture defines CLI/hook config and state roots, including Windows
LOCALAPPDATA, drive-qualified XDG overrides and UNC/device/relative-path refusal.
On Unix, missing or relative HOME no longer selects a repository-local spool.

The initial non-Unix boundary refused login, credential access and local
mutations. The Windows storage amendments below selectively replace those
refusals; unported operations still refuse before mutation.
The added Windows x64 CI job requires native strict CLI Clippy, path-contract,
peer-witness and built-executable refusal tests, plus the hook contract checks.
Its passing hosted execution and subsequent credential evidence are recorded
below. Local cross-checking stopped in native
dependencies because this Mac lacks the MSVC assembler and Windows SDK; even a
temporary BLAKE3 pure-backend check stopped at stacker's missing `windows.h`.
No product dependency, feature or lockfile was changed to bypass that limit.

Local formatting, strict CLI Clippy, all 215 CLI tests, all 109 shared adapter
tests and 35 extracted-plugin tests pass. Initial loopback fixture refusals were
resolved by granting local socket access. `make check-fast` and release parity
(69 Node tests plus packaging/Helm checks) pass. All deployment/Helm stages pass
(403 Node tests, zero skips); the final stages were rerun with socket access
after the evaluation fixture's sandbox refusal, retaining the already-passing
prerequisite results. `git diff --check` passes. The native credential evidence follows below.
The subsequent Windows storage and installation results follow below;
real issuer/harness qualification remains outstanding.

### Windows credential increment (2026-09-21)

ADR-0117 amendment 1 adds native credential storage: process-user ACL checks,
fixed local-drive admission, no-follow ancestor handles held against rename,
file identity/hard-link refusal, bounded reads, protected new ACLs, the stable
process lock and flushed sibling replacement. Native numeric SIDs preserve
account identity when Windows abbreviates SDDL. Rename retries are bounded and
revalidate the destination; failure keeps the original file. Existing unsafe
ACLs are refused without repair. Windows-only MIT wrappers preserve the product
unsafe-code prohibition.

The [native Windows x64 job](https://github.com/synveda/synveda/actions/runs/35634324225/job/106448482489)
passed at `c627375`. Strict CLI Clippy, all eight storage/admission tests, all
five rotating-refresh process tests, three executable platform tests, the path
and peer-witness checks, and the selected hook contract tests pass. The 18 Rust
tests cover independent .NET ACL verification, spaces/Unicode, private creation
and replacement, brief and held readers, directory rename refusal, broad ACLs,
hard links, junctions, oversized files and ambiguous paths. Eight concurrent CLI
processes spend one refresh token; separate profiles retain updates, logout
waits, termination releases the lock, and issuer refusal preserves credentials.
These use a loopback mock gateway, not a real issuer or harness.

Local strict CLI Clippy and the 217-test CLI suite passed, followed by all three
focused ACL tests (including the added ancestor case) and the five strengthened
refresh tests. Formatting, dependency direction, licence/source/bans/advisory
checks, `make check-fast`, release parity, deployment convergence, Helm and
`git diff --check` pass. Local socket fixtures required sandbox permission; no
test was skipped to avoid that restriction. The isolated storage module and its
tests compile for both Windows MSVC architectures from macOS; this is not full
CLI cross-compilation or native arm64 execution.

The following candidate extends that boundary; the earlier credential evidence
does not qualify its new consumers.

### Windows receipt/spool candidate (2026-09-21)

ADR-0117 amendment 2 reuses native ACL/identity/storage checks for private Rust
receipts and spools. Windows Node hooks use the hidden version-1 `private-state`
pipe protocol for spool access, setup-receipt reads, stable installation identity
and disclosure markers. An absolute `SYNVEDA_CLI` executable is required; no shell,
credentials or gateway requests participate. Unsafe state remains held without
repair. A stable spool lock and snapshot digest prevent stale replacement or
retirement. Windows files/scans have 16-MiB/4096-entry limits. Repository/vendor
edits, deployment witnesses and Windows diagnostic-log writers still refuse.

Rust rewrites now retain transcript/model fields and omit absent optional event
timestamps so Node can read them. Purge retains an empty spool that owes a close;
hooks retire only after successfully persisting their completed state.
The local CLI suite (219 tests) and shared adapter suite (109 tests) passed;
local loopback fixtures required socket access. Native receipt, spool, protocol
and Rust/Node interoperability tests pass on x64/arm64 CI as recorded below.
The local host has no native Windows; real issuer/harness
acceptance stays separate.

### Windows installation candidate (2026-09-21)

ADR-0065 amendment 13 extends the existing packager and JavaScript installer
with native Windows x64/arm64 ZIPs and a PowerShell 5.1+ bootstrap. The pinned
Node 24.21.0 Windows archives retain upstream SHA-256 and complete licences.
Bootstrap validates private local ancestry, checksum uniqueness, bounded ZIP
entries and native PE architecture before executing extracted code. It never
requests elevation or changes execution policy.

The installer uses the Rust ACL/identity backend through a separate hidden
filesystem protocol. A private ownership receipt, retained immutable releases,
digest-checked PowerShell launcher and atomic `current.json` selection preserve
the existing upgrade contract without symlink privileges. The fixed-root hook
storage protocol remains separate. Setup/vendor writers, deployment and
diagnostic logs remain refused on Windows.

CI and release jobs now build each Windows architecture natively and require
restricted-PATH install/reinstall, private Node/CLI/hook startup, Rust/Node
storage interoperability and checksum/ZIP/drift/interruption refusals. Release
assembly requires all six platform reports tied to their archive bytes and
source; adding a matrix row does not establish qualification. The source
PowerShell script passes the PowerShell 7.6.6 parser on macOS; the native
execution results below separately establish Windows PowerShell behavior.

Local validation: formatting and strict CLI Clippy passed, as did all 219 CLI
tests and `make check-fast check-release-parity` (70 Node tests). An isolated
MSVC compile/Clippy probe of the actual credential, receipt, spool and installer
modules/tests passed for x86_64 and aarch64 after consolidating a duplicate test
helper import. That probe uses pure BLAKE3 to avoid the absent MSVC assembler;
it is not a full native build or execution report. A fresh macOS arm64 archive
passed restricted-PATH installation/reinstallation and all 31 extracted
Codex/Copilot replay tests. Its source identity is `c63eb95` plus the recorded
dirty worktree; this local candidate is not publication evidence.
The required `make check-deploy chart-lint` gate also passed, including its
405 Node tests, workflow checks and all chart contract renders.

On clean source `418669f20fcfbadf693ebc52de384b71667fa0af`, the native
[Windows x64 job](https://github.com/synveda/synveda/actions/runs/35651936985/job/106506431543)
and [Windows arm64 job](https://github.com/synveda/synveda/actions/runs/35651936985/job/106506431555)
passed strict Clippy, Rust path/credential/receipt/spool/protocol checks,
mock-gateway process refresh and all five Rust/Node private-state checks.
Those checks prove shared installation identity/disclosure, format-preserving
spool rewrites, stale mutation/retirement refusal, owed-close retention,
hardlink/ACL/size/junction refusal and confined receipt access. They do not
establish real issuer or native harness execution.
The [full CI run](https://github.com/synveda/synveda/actions/runs/35651936985)
also passed for this clean source.

Both jobs also passed all seven exact-archive checks with private Node 24.21.0.
These cover native identity, client-only inventory, PowerShell install/reinstall under a
restricted PATH, all three hook entry points, retained state, Rust/Node storage
interoperability, duplicate checksums, changed launchers, interrupted locks,
malformed ZIPs and overlapping roots. Paths contain spaces, apostrophes and
Unicode. The downloaded x64 ZIP's 67 content hashes, source identity, runtime pin
and CLI/Node PE architecture match its report.

| Target | Archive bytes | Local install | Reinstall |
|---|---:|---:|---:|
| Windows x86_64 | 45,597,184 | 9.220s | 6.564s |

The x64 ZIP SHA-256 is
`244ed4dc0a2d94023518207e7d4d48acdb4c5a59580f3525a8f9ff927aa184e7`;
its report SHA-256 is
`84340e9a759f9958a60109ba0368fbca5ce2ab338b3baefbe89117228279a6ac`.
The arm64 job uploaded `synveda-client-report-windows-arm64.json`, its exact
`synveda-client-0.4.0-windows-arm64.zip` and native storage report in
[windows-state-arm64](https://github.com/synveda/synveda/actions/runs/35651936985/artifacts/10663822207).
GitHub records evidence-bundle SHA-256
`ada67a92d627c494e14d10ae642d3cc1bedda3e34b1376db7340f9986c118e5c`.
Its native assertions passed; the arm64 bundle was not downloaded for a second
local inspection. This bundle digest is distinct from its contained client ZIP
and report digests.

Timings use local candidate files; network download, real issuer login and
native vendor harness execution remain unqualified. Next: obtain the four Unix
hosted archive reports and artifact-based real issuer/harness evidence.
No new release or version is authorized.

## Rollout and rollback

Keep existing v0.4.0 instructions until a new authorized release qualifies.
Retain immutable bytes and data/keys on failure; never overwrite release tags,
reset an unrelated deployment or promise an untested downgrade.

## Dependencies

Implemented locally:

- `.github/workflows/release.yml`, `release-registries.mjs`, packaging, image
  verification, chart inventory and tests share six native builds across Docker
  Hub and GHCR, refuse reused tags, preserve attestation descriptors and retain
  destination-specific digests. GitHub attestation authenticates the final
  checksum inventory in the configured publishing job. Dispatch stays private
  and nonpublishing. `docs/RELEASING.md` records exact owner setup and limitations.
- `plugin.rs`, CLI options, native-process fixtures and adapter documentation
  preserve Claude scope, persistent data, shared marketplaces and other native
  registrations. Failed/ambiguous inventories and conflicting marketplace
  sources refuse; output distinguishes configured/enabled from loaded.
- `credentials.rs`, `login.rs`, logout routing and native process tests share
  one stable, empty OS lock file through profile reread, gateway refresh and
  atomic replacement. Login/logout use the same lock. Acquisition is bounded
  to 20 seconds; cancellation releases the OS lock without deleting its file.
  Temporary files are uniquely/exclusively created, and parse diagnostics omit
  credential values. Mixed historical CLI versions do not participate in this
  lock. Native Windows x64/arm64 credential, storage and installation evidence
  is recorded above; real issuer/harness acceptance remains open.
- The existing packager accepts `SYNVEDA_PACKAGE_CONSUMER_CANDIDATE=1` for local
  qualification. `package-consumer-compose.mjs` renders canonical fragments;
  `initialize-consumer.mjs` prepares named state without network/socket access,
  seals retained identity/secrets and projects only each service's existing
  authority. `CONSUMER.md` accompanies the candidate. Tests cover fresh render
  under spaces/Unicode, private projections, changed identity and unsafe input.
- The existing `qualify-release.mjs` now accepts `--consumer-candidate` and
  delegates lifecycle and paired-recovery checks to `qualify-consumer.mjs`.
  It verifies the original secret hashes and sample receipt after restoring
  into a different private project, plus archive corruption, immutable backup
  IDs, exact confirmation, recovery-in-progress and retained-target refusals.
- `synveda-recovery` addresses only consumer projects and the existing logical
  backup/restore commands. A separate named recovery volume retains the existing
  database/key formats and checksummed private configuration. All source
  profiles stop before dumping; a restore refuses retained target assets,
  rebinds only the explicitly confirmed project, reconverges database authority
  and checks the audit chain, tenant-key unwrap and wrong-key refusal before
  normal tenant convergence. It needs no source database/installation volume
  once the complete recovery set exists. Interrupted operations retain a marker
  that blocks ordinary initialization. The host-state launcher remains separate.
  `CONSUMER.md` owns the runnable ceremony and recovery limits.

No branch change, tag, owner account change, release publication or signing is
part of this checkpoint. Publication is blocked on an owner-owned
Docker Hub namespace/public repositories, expiring push credential, GitHub
variables/secret and protected environment, plus authorization of a new version
and release trigger. These do not block local implementation and tests.

Next task: execute the four Unix hosted candidate jobs and artifact-based
real issuer/harness acceptance, retaining their exact source/archive/report
identities. Windows x86_64/arm64 receipt/spool and PowerShell archive checks
passed in native CI as recorded above. Unported private-state operations still
refuse on non-Unix hosts. Native Windows/MSVC remains unavailable locally; the
macOS PowerShell runtime provides syntax checks only.
Keep Codex/Copilot registration and hook trust manual until their native installer
contracts have their own reviewed implementation and execution evidence. Installer
attestation enforcement now follows ADR-0132 in the source bootstrap; its
next-release platform qualification and Homebrew/WinGet remain open.

The FND-1 / OPS-8 pipeline refactor now shares all six native archive jobs between
CI and Release and executes the credential-refresh/platform tests against each
installed binary. Its local macOS ARM64 debug archive passed restricted-PATH
install/reinstall, Codex/Copilot replay and seven auth/platform process tests;
the dirty source report is not publication evidence. Exact OCI candidates must
pass native Compose and four-mode Helm qualification before copying to public
registries. The first hosted PR CI and nonpublishing Release runs on `34355d7`
passed macOS/Windows client packaging and the ARM64 Docker/Helm candidate.
Linux x64/ARM64 packaging refused Cargo's hard-linked executable; an isolated
copy now retains the packager's single-link rule. AMD64 Docker failed when the
bundled Keycloak realm convergence service became unhealthy; the fixture now
captures bounded, redacted diagnostics before cleanup. CI Result rejected the
run. Next action: rerun PR CI and nonpublishing Release for the follow-up
commit, inspect the AMD64 diagnostic if it recurs, and retain all six client
and both candidate reports. Local retained evaluation volumes remain untouched.

The second hosted attempt on `3a4da43` passed Linux archive packaging but
found that the restricted installer test PATH omitted GNU tar's `gzip` helper.
That helper is now allowed; both Linux targets passed the third PR run on
`4c91fcc`. AMD64 Compose again reached an unhealthy realm gate after about ten
minutes, though generation capture and the Keycloak management network probe
both passed at failure. The evaluation healthcheck had exhausted its retries
around the old 600-second Compose wait. Evaluation, plain Compose and recovery
now use a 900-second wait with a matching health start period, without relaxing
the generation gate. Failure diagnostics fall back to content-free process
names when Docker rejects `top` formatting. The final hosted [PR CI run](https://github.com/synveda/synveda/actions/runs/35844879556)
on `47fb126` passed CI Result, all six native packages and both Docker/Helm
candidates. The [nonpublishing Release run](https://github.com/synveda/synveda/actions/runs/35845344195)
on that exact clean source commit passed the same required native qualification.
Both candidate reports record seven launcher Compose checks, 20 direct-consumer
and recovery checks, and four independent Helm modes per architecture. The
dry-run asset bundle has 21 checksum-verified payloads plus `SHA256SUMS`; its
registry inventory marks the outputs unpublished. No tag or public release
was created. The existing v0.4.0 release cannot gain these native client-only
archives through this dry run.

The owner configured both Docker Hub variables and the protected release
environment secret. `CI Result` is now required on main; a `v*` ruleset blocks
updates and deletions. A separate creation-only `v*` ruleset with administrator
release-operator bypass was verified on 2026-09-24 under
[CI](../CI.md#manual-owner-settings). The owner authorized
the v0.4.1 follow-up release.
Local 0.4.1 version parity, chart lint, generated contracts, SDKs, TypeScript,
website, formatting, strict Clippy and focused native CLI tests passed. The
temporary worktree's root group and sandbox loopback permission initially
blocked two fixtures; after correcting those environment inputs, the complete
`make check-deploy chart-lint` gate passed, including all 171 Compose contract
tests. The exact merged source `d74e75b8991f22d8f4dd07034b3cd91db1ffb867`
then passed [full main CI](https://github.com/synveda/synveda/actions/runs/35884349132)
and the [nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/35884456435),
including all six native CLI packages and both Docker/Helm candidates. The
immutable `v0.4.1` tag triggered a [Release run](https://github.com/synveda/synveda/actions/runs/35900269117).
Both native published-image jobs failed in the anonymous pull step; the linked
ARM64 job reported `product: local image lost its release digest`. The final
publish job was skipped.
The verifier compared the bundle's `docker.io/<namespace>/product@sha256:...`
with Docker Engine's familiar `<namespace>/product@sha256:...` RepoDigest.
The two-registry fixture now reproduces that exact failure and accepts only
the same repository/digest in either Hub spelling. A local native ARM64 pull of
the public v0.4.1 proxy index on Docker 29.4.0 independently returned
`synveda/proxy@sha256:...` in `RepoDigests` for a `docker.io/synveda/proxy@sha256:...`
request. This source fix cannot
change the immutable tag's workflow code. The image candidates and assembled
assets remain in that run, but no signed inventory or public GitHub Release
was produced. Do not rerun the tag into write-once image coordinates.

The v0.4.2 source `d7441eb4a403b7cee2122c249c6bd931edb1e672` passed
[full main CI](https://github.com/synveda/synveda/actions/runs/35976416487)
and the [nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/35976499619).
Its [tagged run](https://github.com/synveda/synveda/actions/runs/35987467297)
published both registries' exact candidate copies and the OCI chart. Both
anonymous native pulls and executable checks passed, resolving the v0.4.1
RepoDigest failure. The public verification jobs then repeated both full
Compose drills and four Helm modes serially. ARM64 completed all those checks
but was cancelled before uploading its report at the 90-minute limit. AMD64
completed the reference Compose drill and was in the plain-Compose recovery
drill when its limit cancelled it. Final attestation and GitHub Release were
skipped. Preserve the v0.4.2 tag, image coordinates and chart; no new signed
public asset set was produced.

The v0.4.3 source includes the Docker Hub RepoDigest verifier fix, keeps full
native candidate Compose/Helm qualification and retains those source-bound
reports in the signed asset set. The final jobs checked both registries
anonymously and compared the OCI chart without repeating the slow deployment
drills. Source `2acc66f02625727b2ccdfe223358468bf10eef85` passed
[main CI](https://github.com/synveda/synveda/actions/runs/36048573688) and the
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/36048616477).
The [tagged run](https://github.com/synveda/synveda/actions/runs/36062182772)
passed six native client jobs, both native Docker/Helm candidates, both registry
copies, assembly and both anonymous public verifiers. Its final job attested
and uploaded all 35 assets, then failed because `/releases/tags/v0.4.3`
returned 404 for its draft. The exact draft `396162642` was verified by signer,
source, names and all server-computed digests and promoted by ID. The
[public v0.4.3 release](https://github.com/synveda/synveda/releases/tag/v0.4.3)
and checksum inventory were downloaded anonymously. The workflow remains
failed at that post-upload lookup; [PR #63](https://github.com/synveda/synveda/pull/63)
repairs future draft publication. Preserve both earlier failed tags and their
existing image/chart coordinates.
For another local candidate, use the
existing `package-release.sh` arguments with the explicit candidate flag, extract
the archive, then run `node scripts/qualify-release.mjs --consumer-candidate
EXTRACTED_BUNDLE REPORT.json`. It creates an absent random acceptance project,
leaves source/restore databases, installation state and the paired recovery set
retained. Release CI runs the same gate on both native architectures and requires
its checksummed reports. The first hosted dry run stopped before consumer
qualification because AMD64 Docker failed; the final hosted run completed it
on both native architectures. Next OPS-12 work is artifact-based real
issuer/harness acceptance, installer attestation qualification, OS
signing/notarization and a supported platform/version policy. Future releases
still require exact-source main CI, owner settings and version coordination.
Do not reuse an unrelated deployment or replace published artifacts.

### Publisher verification source increment (2026-09-30)

[ADR-0132](../adr/adr-0132-verify-publisher-before-installing-release-code.md)
requires the Unix/Windows source installers to authenticate `SHA256SUMS` before
fetching or executing release code. Remote assets require a trusted GitHub CLI
and an expected source commit; repository, release workflow, canonical tag,
OIDC issuer, SLSA predicate and GitHub-hosted runner policy are fixed. HTTPS
mirrors retain that identity policy. Missing proof, an unavailable verifier or
failed verification stops the install. Inventory/bundle size and verification
time are bounded. Local unsigned candidates are explicitly labelled and have
no publisher claim. Future release notes render the exact commit and fetch the
inspected bootstrap script by commit. Published v0.4.3 scripts are unchanged.

Forty focused installer/release tests pass, including strict verifier argv,
proof-before-code ordering, missing/oversized proof, wrong input policy,
deadline termination and preservation of the existing client on rejection.
These invocation stubs do not prove cryptography. A separate real GitHub CLI
2.100.0 run on macOS arm64 verified the anonymously downloaded v0.4.3 inventory
for source `2acc66f02625727b2ccdfe223358468bf10eef85`, rejected a wrong tag,
wrong source and a corrupted inventory, then the source bootstrap installed
the published macOS arm64 client through both a signed local directory and
HTTPS. The client archive SHA-256 was
`d7af41276ba43cea299e318ade0a01a0f058606fde5b8498e2b7708274a513e0`;
the installed CLI reported `synveda 0.4.3`. A second remote attempt with the
wrong source failed and retained the installed manifest. All proof directories
were invocation-owned and removed; no deployment, account, tag or release
was created or changed.

The Windows candidate gate now tests strict verifier arguments and rejection
before code execution through a fixture executable, and release assembly
requires its `publisher-policy-and-pre-execution-refusal` report check.
Native Windows/MSVC is unavailable locally; the hosted source qualification
below now records that fixture passing on native x64/ARM64 and all six archive
jobs. This does not establish real Windows issuer or signed-install acceptance.
Bootstrap inspection,
complete archive/chart SBOMs, vulnerability remediation/exception policy,
publisher incident/revocation procedure, OS signing and published real
issuer/harness acceptance remain open. GitHub CLI may refresh its trusted roots;
no air-gap qualification is claimed.

Validation also passed `make check-fast check-ci`, `make chart-lint`, shell
syntax, Rust formatting and diff checks. Every `make check-deploy` component
passed: its initial aggregate stopped when the sandbox denied the evaluation
fixture's localhost bind; all 44 deployment-convergence tests passed when
rerun with socket access, and the remaining uninstall/convergence/chart checks
completed. No live Docker deployment was part of this validation.

### Licence and notice carriage source increment (2026-09-30)

PR-13's existing Apache-2.0 distribution contract now has explicit carriage
checks. Native server and console archives, the staged Helm chart and every
independently copied plugin/private shared package retain the exact root
`LICENSE` and `NOTICE`; private package metadata retains Apache-2.0. The
reference bundle already carried these files. All six Synveda OCI targets copy
them readably to `/usr/share/licenses/synveda/`. Existing Node and upstream
notices remain in place; this is first-party carriage, not a complete review
of third-party obligations or a complete SBOM.

Native client checks compare every packaged notice with source bytes and emit
`licence-and-notice-carriage`, required from all six archive reports. Assembly
checks the six other TAR/chart archives for one regular, exact-byte file per
notice, refusing omissions, changes, links and duplicates. Candidate and public
image smoke checks compare both notice hashes inside isolated containers;
final qualification requires `notice_sha256` evidence for every first-party
image and registry. Upstream Collector/Prometheus images retain their separate
contracts. Chart parity checks the actual package and repeated-package bytes.
The client installer retains its existing inventory contract so valid earlier
installed clients can still be preserved and replaced.

Forty-three focused packaging/release tests passed with no skips. Extracted
plugin notices and metadata passed, along with four configuration, eight Codex
and 23 Copilot replay tests. A dirty-source macOS arm64 client candidate from
parent `2616401bf855fd74175fa3ca41c34805830ee942` used pinned Node 24.21.0,
reported CLI `synveda 0.4.3` and passed the native notice check, install/reinstall,
seven installed-CLI process/authentication tests and both adapter replays. Its
archive had SHA-256
`64f5e365ad57c3e8be0d8ac50937d2ec359e8895f09ac24c2e4310990e935116`
and 54,355,007 bytes; local install/reinstall took 2,082/2,118 ms. This was a
local candidate with no real issuer or native vendor loading, not a released
artifact or a network-install measurement. Its owned temporary files were
removed.

`make check-fast check-ci check-release-parity chart-lint`, actionlint 1.7.7
(`-shellcheck=`), formatting, shell syntax and diff checks passed. Chart checks
packaged the real source chart and compared notices byte for byte. The cached
Keycloak image has the existing SHA-256 utility used by the new verifier; no
new image build or public-image notice acceptance is inferred from that probe.
All `make check-deploy` components also passed. The aggregate first stopped at
the reviewed Keycloak Dockerfile hash after its one-line notice-copy addition;
that exact fingerprint was reviewed and renewed. The static Compose matrix,
review-lock refusal test and remaining 44 convergence/five uninstall tests then
passed. The 173 lifecycle/entrypoint tests had already passed. This validation
did not run a live application deployment or rebuild the six OCI candidates.

The hosted checkpoint below qualifies notice carriage on all six native clients
and both Linux image architectures from one clean source and release run.
Complete third-party notice/SBOM review, OS signing, publisher incident policy,
real issuer/harness acceptance and supported platform/version lifecycle remain
open. Earlier published artifacts and retained deployment state are unchanged.

### Hosted source qualification (2026-09-30)

Clean source `f433eb1719bc58b5f36b0516bedf71e886d23185` on
`codex/synveda-production-roadmap` passed all 23 jobs in
[full CI](https://github.com/synveda/synveda/actions/runs/36765529532), including
workspace Rust, all six native client targets, both native four-mode image/Helm
matrices, both dedicated operations cases and CNPG install/failover.
The same-source [nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36765540733)
completed successfully with fifteen jobs passed and final publication skipped.
Both native Linux architectures passed full launcher and plain-Compose consumer
recovery, all four ownership modes, both day-two operations cases and local
browser acceptance. Both workflows identify the exact source at attempt 1.
[Retained evidence](../../demos/evidence/ops12-source-qualification.json)
records independent verification of the original assembled checksum inventory
and all 31 payloads, six native reports and both complete deployment report sets.
The five ARM producer-report hashes also match their assembled payloads.
Earlier failed or cancelled runs do not supply reports for this candidate.

Required native evidence binds the archive, source, target and private Node pin,
installed authentication/process behavior and exact first-party notices.
Windows exercises the actual cleanup helper with native sharing code 32 and a
synchronously acquired exclusive data-file handle released by a .NET thread
after two seconds. Persistent sharing-lock exhaustion, immediate non-sharing
refusal and installation-state retention remain required. Production cleanup
accepts only sharing/lock codes 32 and 33, with twenty attempts and nineteen
250-ms pauses; installation locks are never automatically cleared.

OCI evidence requires searchable notice directories, exact source notice hashes
and isolated native runtime probes for all six images. Helm operations require
successful migrations 1, 2 and 3 and complete ledger equality before/after both
lock-contending reruns. During database outage, gateway-loopback readiness must
be 503 and liveness 200; the public flow must recover afterward. Retained
reinstall requires direct gateway readiness, public console and issuer discovery
to return 200 within 60 seconds before login, isolation, content and audit
assertions run once. Only named transient transport errors and HTTP 502/503/504
retry; TLS and other HTTP failures are immediate. Release reports bind all three
statuses, elapsed time and failed probe count. The local-evaluation case requires
the exact runtime-role epoch-preflight refusal, correct chart reapply and browser
login/logout under restricted admission and assigned identities.

A separate invocation-owned Kind probe observed a direct request timeout after
Service replacement and routing recovery at 11,782 ms. Proxy restart also
produced a connection refusal after rollout completion. This proves rollout
state alone is insufficient reachability evidence, not a product authentication
failure or a production latency bound. Its cluster/scratch were removed; retained
OPS-7 state was untouched. Targeted real HTTP probes passed temporary 503/socket
recovery, immediate 403 refusal and credential-free causal diagnostics.

Local validation passed 28 focused client/release/image-reuse tests, all 77
release-parity tests, fast/workflow gates, the six-mode starter contract,
JavaScript syntax and Rust/diff formatting. No Rust, schema or generated
contract changed in the final fixture correction. Independent verification
rehashed the original 31-file inventory before invoking repository validators,
then required the regenerated inventory to remain byte-identical. It checked
exact source/platform/image bindings, notice hashes, all seven launcher and
twenty consumer checks, migration-ledger retention and bounded route recovery.
Both local-evaluation reports passed restricted admission, assigned UID,
runtime-role preflight refusal, correct reapply and browser login/logout.

This source is qualified at `publish=false`, version assertion 0.4.3. Registry
copying and anonymous public-pull steps did not run; the final publisher was
skipped. No tag, public release or registry publication occurred. Native reports
explicitly leave real issuer login and harness use unqualified. Same-host logical
recovery does not establish encrypted off-host PITR; one-node Kubernetes,
restricted admission and an assigned UID do not establish HA or OpenShift SCC
support. The readiness verdict remains Not ready and OPS-11/OPS-12 stay open.
The next source slice addresses Rust SBOM content, followed by the remaining
release-security, published-client and support-policy gates.

### Published SBOM coverage inspection (2026-09-30)

[Read-only evidence](../../demos/evidence/ops12-published-sbom.json) binds
this inspection to the published v0.4.3 source, signed registry inventory and
immutable GHCR product digest. GitHub CLI verified the checksum attestation
under ADR-0132's fixed publisher policy; the registry manifest matched its
unique signed checksum before the image reference was used. No image was run
or rebuilt. Each architecture's SPDX 2.3 document contains 108 packages, zero
Cargo package URLs and no packages named Cedar or SQLx. The records identify
Syft 1.51.0 and BuildKit 0.32.2 and retain hashes of the rendered document bytes.
This is an inventory-coverage finding, not a vulnerability assessment.

[Docker documents](https://docs.docker.com/build/metadata/attestations/sbom/)
that default BuildKit scanning covers the final stage. The product currently
copies plain compiled Rust binaries into that stage without dependency
metadata. This explains the missing Rust package inventory as an inference
from the build recipe and inspected output. Image attestation descriptor parity
therefore does not prove complete dependency coverage. The next release-security
slice must choose a maintained, pinned dependency-inventory mechanism and
require expected runtime dependencies in the SBOM, then extend coverage across
native archives, bundled JavaScript, charts and third-party notices. A valid
SPDX envelope alone must not pass that gate. Record the architecture decision
before implementation; current image and archive coverage claims remain open.

### Rust-bearing OCI inventory source increment (2026-09-30)

[ADR-0133](../adr/adr-0133-embed-rust-dependency-inventory-in-release-binaries.md)
is Accepted for the first OCI slice. The product Dockerfile builds the dependency
cache and real CLI/gateway/core-worker/Apalis executables with locked
`cargo-auditable` 0.7.6. Product and browser final-stage scans use the immutable
BuildKit Syft 1.12.0 generator (Syft 1.51.0). OCI exports have fixed loopback image
names so their in-toto statements contain real native manifest subjects; no
image is pushed by naming an OCI export.

`docker-candidate.mjs` reads actual exported OCI JSON blobs, with regular-member,
size and SHA-256 checks. It requires one native platform, exact source/version
configuration, one matching attestation, a digest-bearing SPDX statement and
locked Synveda/Cedar/SQLx package content. Missing/wrong-version inventory,
foreign subjects, changed blobs, links and duplicates fail. The report retains
native/attestation/statement hashes, Cargo entry/identity counts and exact required
versions. Candidate publication and assembled/qualified release inventories
require these reports; registry copying retains the original descriptors.
This gate covers the two Rust-bearing images, not complete SBOM coverage.

The [local native ARM evidence](../../demos/evidence/ops12-oci-rust-sbom.json)
records actual final-stage exports: product 1,606 Cargo entries representing 351
distinct name/version pairs, browser 295 entries/identities. Both include the
expected roots, Cedar 4.11.2 and SQLx 0.8.6. Independent archive hashes and
attestation subjects pass. A named ordinary Rust OCI control has valid SPDX but
fails missing runtime content; a nameless control fails empty subjects. These
are dirty-checkout source candidates from parent `686b75b8`, not clean hosted
release evidence. No executable/deployment, real client, public registry or
production-readiness claim follows from this inspection.

For an independent source-checkout inspection, use the OCI archive from its
native producer and the exact version/source inputs:

```sh
node scripts/rust-image-sbom.mjs IMAGE.tar arm64 product VERSION SOURCE_SHA
```

Six focused OCI tests and release/CI integration refusals pass, including
percent-encoded Cargo versions. Fast/workflow gates, actionlint 1.7.7, release
parity, chart/starter/portability checks and all deployment-check components pass.
The aggregate deployment check initially hit the sandbox's denied loopback bind;
all 44 convergence tests passed with socket access, followed by the remaining
uninstall/convergence/chart components. Rust formatting and diff checks pass;
no Rust source, lockfile, product SQL or generated API contract changed.

Clean OCI source `3beeb1cbf88c492265e677e253b833c6b08609e3` passed all 23 jobs in
[full CI](https://github.com/synveda/synveda/actions/runs/36787337125) and its
[nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36787341370)
(15 jobs passed; final publication skipped). [Retained qualification](../../demos/evidence/ops12-oci-source-qualification.json)
hashes the original 31-payload inventory before the source-specific validator;
its regenerated checksum inventory is byte-identical. All six ordinary native
client archives, both image report sets and complete Compose/Helm evidence pass.
All five producer reports per architecture match their assembled bytes. The
product images report 354/351 Cargo identities on AMD64/ARM64; browser images
report 297/295, including expected roots, Cedar 4.11.2 and SQLx 0.8.6. Native
producers inspected exported OCI bytes and embedded SPDX content; independent
retention revalidated report bindings and content summaries without downloading
the large exports again. No earlier run supplies evidence. No image/chart copy,
anonymous public pull, tag or release publication ran. This qualifies the OCI
source slice only; native archive SBOM qualification follows on its own source,
then non-Rust dependency coverage, notices and vulnerability/incident policy.
OPS-12 and the production verdict remain open.

The next native archive slice is specified in ADR-0133 before implementation.
It requires a separate SPDX document for each final Rust executable and a
hash-bound producer report per archive, with the reviewed Syft 1.51.0 native
download for each of the six targets. Release assembly must read the actual
sidecar content and rehash its archive; a valid envelope or another executable's
metadata cannot supply the required CLI/gateway/worker inventory. Tools remain
outside the installed client. Current OCI runs remain tied to clean source
`3beeb1cb` and do not qualify the following native source slice.

### Native archive Rust inventory source increment (2026-10-01)

All six native client builds and both historical server builds now use locked
`cargo-auditable` 0.7.6 in private runner storage with a distinct cache key.
Server stripping failures are fatal. The native Syft 1.51.0 downloader checks
reviewed archive and executable SHA-256 pins before execution on its own host.
Each final CLI/gateway/worker archive member must be unique and regular with
the expected ELF/Mach-O/PE architecture. Separate SPDX documents require the
single scanned binary's SHA-256, expected Cargo root and locked Cedar/SQLx.
One binary's metadata cannot satisfy another's gate. No scanner or build tool
is added to client packages or installers.

Assembly requires eight clean source/target-bound archive reports and all twelve
actual SPDX documents, rehashes their archive/document bytes and reads Cargo
content before writing the inventory. All 20 sidecars are required producer,
assembly and final publisher outputs. The assembled inventory now has 51
payloads; final public qualification has 53 payloads plus the checksum inventory
and publisher bundle. The existing exact-source OCI/deployment, native client
execution and publisher-verification boundaries remain required.

[Local macOS ARM evidence](../../demos/evidence/ops12-native-rust-sbom.json)
binds its dirty-checkout probe to parent `98e7f62b` and tool/input hashes. The
actual client contains 295 Cargo identities; successfully stripped server
CLI/gateway/worker contain 295/327/327, each with Cedar 4.11.2 and SQLx 0.8.6.
Actual archive/SPDX hashes and per-binary checks pass. Private client
install/reinstall, packaged authentication and extracted Codex/Copilot replay
pass. The clean-source assembly gate refuses these local reports as intended.
Nine focused tests cover all six platform headers, regular/unique member
extraction, missing/misversioned/foreign-binary content, changed source/pins/
documents and pre-execution scanner download refusal. CI/workflow gates and
release parity pass. No Rust source, lockfile, SQL or generated API changed.
The complete deployment aggregate passes, including 173 Compose tests, all 44
convergence tests and chart/starter/portability gates. Actionlint 1.7.7, Rust
formatting and diff checks pass. No changed Rust crate requires an additional
local Clippy run; hosted workspace strict Clippy passed for the preceding OCI
source, with the native slice still awaiting its own clean qualification.

Next run full CI plus a nonpublishing release drill on this increment's clean
source. Independently hash the original expanded same-run
inventory and inspect all eight native report/document sets. Do not transplant
the preceding `3beeb1cb` native reports, whose ordinary binaries have no new
archive SBOM contract. Non-Rust dependency coverage, third-party notices,
vulnerability/incident policy and real issuer/harness use remain open. The
production verdict and feature state are unchanged.

Native implementation commit `c535d4f4` started CI
[`36792760622`](https://github.com/synveda/synveda/actions/runs/36792760622) and
queued nonpublishing Release
[`36792769482`](https://github.com/synveda/synveda/actions/runs/36792769482).
Both were deliberately cancelled after a copied-CRLF-lockfile test reproduced
the new reader's LF-only assumption; no report from either run qualifies the
corrected source. The reader now normalizes TOML line endings before selecting
the same locked package tables. All 26 CI-tooling tests pass, including the new
real-module CRLF case and existing content/source/hash refusals. The repository
lockfile and runtime requirements are unchanged.

Correction `668a3f96` started full CI
[`36793829307`](https://github.com/synveda/synveda/actions/runs/36793829307).
Both native Linux client/SBOM jobs passed. Independent ARM inspection rehashed
the actual archived CLI and its SPDX document: 295 Cargo identities, with the
required root, Cedar 4.11.2 and SQLx 0.8.6, matching its client-execution report.
The CNPG and macOS ARM jobs failed during crates.io transfers before their
changed gates. Windows x64 passed all 11 packaged-client checks, then refused
Syft 1.51.0's actual `\synveda.exe` filename; the validator had assumed a bare
POSIX-style name. The regression test reproduced that refusal before the fix.
It now requires the exact pinned Windows root-relative spelling, with nested,
drive-qualified, foreign and POSIX-style names refused. Binary hashes, Cargo
content and all POSIX filename checks remain required. All 27 CI-tooling tests
pass, including both Windows architecture fixtures and a foreign-hash refusal.

The queued same-source Release
[`36793836009`](https://github.com/synveda/synveda/actions/runs/36793836009) was
replaced by independent nonpublishing Release
[`36795598062`](https://github.com/synveda/synveda/actions/runs/36795598062) on
`codex/ops12-native-sbom-qualification`, also at `668a3f96`. These native runs are
superseded by the filename correction and cannot qualify its source. Next run
full CI and a nonpublishing drill on the correction commit, independently check
all 51 same-run payloads and eight archive/SPDX sets, and retain the preceding
`3beeb1cb` OCI drill separately. The temporary validation branch avoids serialized
drills without changing source or skipping gates; remove it after its retained
qualification. Non-Rust work follows this qualification.

The Windows filename correction is committed as
`aea91758eb7ce8fe20c7fff5525154138b4398ec`. Full CI
[`36796653523`](https://github.com/synveda/synveda/actions/runs/36796653523) and
nonpublishing Release
[`36796662979`](https://github.com/synveda/synveda/actions/runs/36796662979) are
bound to that exact source. The superseded `668a3f96` CI and independent Release
were deliberately cancelled; they supply no qualification for the correction.
Local CI tooling (27 tests), fast checks, actionlint, Rust formatting and diff
checks pass. This CI again failed during registry transfers: CNPG's builder
could not download `windows-link` for pinned cargo-auditable, and macOS ARM
could not fetch `bumpalo` before native CLI tests. Both reported HTTP/2 framing
errors, following the earlier same-job transfer failures on different packages.
Native build jobs and the product image builder now set
`CARGO_HTTP_MULTIPLEXING=false`; [Cargo's supported configuration](https://doc.rust-lang.org/cargo/reference/config.html#httpmultiplexing)
selects HTTP/1.1 while retaining TLS verification, locked dependencies and
existing checks. The setting is confined to these builds. No Rust crate,
runtime configuration or generated contract changed. The `aea91758` native runs
were deliberately cancelled after this correction; they cannot qualify it.

Transport correction
`1edb62557c7407cbf55aff22201fa0c04913ce89`: full CI
[`36798188473`](https://github.com/synveda/synveda/actions/runs/36798188473) and
independent nonpublishing Release
[`36798194065`](https://github.com/synveda/synveda/actions/runs/36798194065).
Both trigger SHAs were checked. All 27 CI-tooling tests, fast checks, actionlint,
Rust formatting and diff checks pass locally. Both Windows x64 jobs passed all
11 packaged-client checks, then correctly refused an SPDX file entry without
the required SHA-256 checksum. Native filename and required Cargo-content
checks were reached; binary binding remains unqualified. Both Windows ARM jobs
subsequently failed with the same missing SHA-256 checksum. CI completed with
20 successful jobs and the required result gate refusing the native failures.
The nonpublishing Release was deliberately cancelled after the correction was
committed. None of these reports qualify the correction. The preceding
`3beeb1cb` OCI qualification is retained separately and cannot supply native
archive SBOM evidence.

The [pinned scanner options](https://github.com/anchore/syft/blob/v1.51.0/cmd/syft/internal/options/file.go)
default to hashing package-owned file coordinates. The
[single-file indexer](https://github.com/anchore/syft/blob/v1.51.0/syft/internal/fileresolver/file_indexer.go)
indexes the source and its parent, and the
[SPDX encoder](https://github.com/anchore/syft/blob/v1.51.0/syft/format/common/spdxhelpers/to_format_model.go)
inserts a zero SHA-1 placeholder when file digests are absent. The correction
selects all file metadata within that single-file source, independently of
package ownership. It requires exactly the pinned synthetic directory root and
the expected executable. Only the root can contain its exact `OTHER` type and
zero SHA-1 placeholder; the executable still needs its actual, single SHA-256
checksum. Extra entries, foreign hashes, alternate root names/types and an
executable placeholder refuse. No SPDX bytes are rewritten or checksums supplied
by the validator.

[Local correction evidence](../../demos/evidence/ops12-native-file-digests-probe.json)
reuses the earlier dirty macOS ARM archive, reproduces both original-validator
refusals with actual pinned-scanner output, and runs the corrected production
producer on all three stripped CLI/gateway/worker members. Their binary hashes
and Cargo identities (295/327/327) are unchanged; each document binds its actual
member hash. Foreign hashes, executable placeholders and the dirty producer
report refuse. This control does not reproduce the Windows resolver defect on
macOS or qualify a clean source. Eleven focused archive tests cover both Windows
spellings and all six root contracts. All 29 CI-tooling and 77 release-parity
tests, fast checks, pinned actionlint, Rust formatting and diff checks pass
locally. No Rust source, dependency lock or generated contract changed.

File-metadata correction
`02023908ce95df5dc83991dbde6f9ed31b89e4cd`: full CI
[`36802763712`](https://github.com/synveda/synveda/actions/runs/36802763712) and
independent nonpublishing Release
[`36802769936`](https://github.com/synveda/synveda/actions/runs/36802769936).
Both dispatch trigger SHAs were independently checked. The Release branch
`codex/ops12-native-sbom-qualification` was advanced without force. These runs
are superseded by the root-spelling correction below and cannot qualify it.
The preceding OCI source is already retained separately; do not repeat or
transplant that qualification.

That source's Windows x64 CI job `110180571304` passed native Rust tests,
private-state checks and packaged-client execution, then refused the synthetic
root filename: Syft emitted an empty string, while the new Windows fixture
assumed `\`. The two-entry count and Cargo-content checks passed before this
refusal. Corrected fixtures reproduce that exact refusal before the validator
change, and also catch the formerly accepted backslash root. The validator now
requires the empty root on every target; the Windows executable still requires
exact `\synveda.exe` spelling and its actual, single SHA-256 digest. Root type,
placeholder isolation, extra-file, Cargo-content, scanner/source and publication
checks are unchanged. All 29 CI-tooling and 77 release-parity tests, fast checks,
Rust formatting, pinned actionlint and diff checks pass. Actual retained macOS
ARM CLI/gateway/worker archive and SPDX bytes pass the corrected validator,
while dirty-source refusal holds. No Rust source or generated contract changed.

The latest hosted native qualification source is root-spelling correction
`ef6d61dbf4183dcc39a02e549822cb8f76243d42`: full CI
[`36805252052`](https://github.com/synveda/synveda/actions/runs/36805252052) and
independent nonpublishing Release
[`36805260636`](https://github.com/synveda/synveda/actions/runs/36805260636).
Both dispatch trigger SHAs were independently checked. The obsolete
`02023908` Release is cancelled; CI cancellation was requested and its cleanup
was still completing at this checkpoint. Neither run supplies qualification for
the correction. The task-created Release branch was advanced without force;
remove it after retaining the corrected source's proof. Both Windows x64 jobs
(`110188331648` in CI and `110188115206` in Release) again correctly refused an
executable without SHA-256, despite full file-metadata selection. Native
execution, expected file spelling and Cargo-content checks passed before that
refusal. This source is not qualified. Both runs are now deliberately cancelled;
preserve their failures rather than retrying the unresolved scanner defect.

Assembly correction `31980069` follows review of a gap: coherent changes to a
producer's binary digest and SPDX file digest passed against an unchanged
archive. Assembly now re-extracts every required unique regular member and
checks its actual platform, size and SHA-256 before reading SPDX. Actual ZIP
fixtures cover both Windows targets; Linux verification uses libarchive rather
than GNU tar's unsupported ZIP reader. Twelve archive tests and all 30
CI-tooling / 77 release-parity tests pass, together with fast checks, Rust
formatting, pinned actionlint and diff checks. The downloaded same-run Linux ARM
client passes the stricter archive and client-execution checks: 295 Cargo
identities, correct CLI/Cedar/SQLx roots and its actual archived executable hash.
That partial producer inspection is not full qualification or evidence for a
future source.

[Retained blocker evidence](../../demos/evidence/ops12-native-windows-scanner-blocker.json)
binds both Windows x64 failures, the official upstream source comparison and
upstream Windows/Linux unit results. [Syft issue 5325](https://github.com/anchore/syft/issues/5325)
and [merged fix 5341](https://github.com/anchore/syft/pull/5341) identify the cause:
the file tree has POSIX volume-encoded keys, but native Windows path lookup
searched it before conversion. The digest cataloger silently found no location.
The exact merged upstream source is
`6ac7afb439c950ec2fc169103c4850c6dfe74c5a`; its Windows unit job passed. The
latest released scanner, 1.52.0, still has the same faulty resolver bytes as
pinned 1.51.0. No fixed release or prerelease was available at this checkpoint.
The upstream change also normalizes reported paths, so a new scanner needs
actual native filename/digest probes before changing the closed SPDX contract.
Do not manufacture SPDX checksums, remove Windows sidecars, widen accepted
paths or borrow POSIX evidence.

Native qualification is blocked on a fixed scanner distribution. The owner's
subsequent `continue` resumes the recommended independent non-Rust inventory/
notices slice while retaining this blocker. Official latest release remains
1.52.0 at the 2026-10-01 recheck. No custom upstream build is selected.
No new qualification source/run has been selected. The task-created validation
branch remains at failed `ef6d61db` until a corrected source is ready; no run
should resume from it. When a fixed scanner is released, inspect the selected
tool's immutable source/distribution and native path/digest behavior, preserve
all gates, then dispatch full CI and a nonpublishing Release on one clean
corrected source and record their exact IDs.
Before retaining qualification, independently verify its original 51-payload
inventory, six client reports, eight archive reports, twelve SPDX documents and
both complete OCI/Compose/Helm report sets. No earlier report can qualify that
source. The active independent slice is the console contract in ADR-0134;
Node/native libraries, other artifacts and security policy follow it.
Production readiness remains unclaimed.

### Next non-Rust mechanism probe (2026-10-01)

[Local evidence](../../demos/evidence/ops12-console-sbom-probe.json) binds an
in-memory Vite comparison to unchanged console/lockfile/font inputs from
`668a3f96`. Both builds reproduced the existing console JavaScript chunk hash.
Pinned Syft's JavaScript package scan found zero npm identities in the built
directory. Independent rendered-module inspection identified React 19.2.8,
React DOM 19.2.8 and scheduler 0.27.0. The isolated `rollup-plugin-sbom` 3.2.2
probe produced the same three identities, their dependency edges and complete
MIT licence bytes matching the installed packages' hashes.

[Syft's catalogue](https://oss.anchore.com/docs/capabilities/javascript/)
documents its package/lockfile evidence; [Rollup's output hook](https://rollupjs.org/plugin-development/#generatebundle)
exposes emitted chunks and module information. The
[upstream plugin](https://github.com/janbiasi/rollup-plugin-sbom/tree/v3.2.2)
is a candidate build-time reuse boundary. No project dependency or production
pin was added. Review the maintained release, helper attribution, complete
notice carriage and artifact/source/hash binding, then record the decision
before implementation. The probe's optional bundler tool auto-registration
warned because its disposable installation had no peer packages; component and
licence collection passed. Generated helpers, fonts, Node/native libraries,
charts and upstream image contents remain separate coverage requirements.

### Console dependency inventory source increment (2026-10-01)

The owner's continuation resumes the independent non-Rust slice while the native
Rust qualification remains blocked. ADR-0134 was recorded before implementation.
Exact build-only `rollup-plugin-sbom` 4.0.0 emits CycloneDX 1.6 and complete
package licence evidence in the existing Vite build. Independent positive
rendered-module checks require locked React 19.2.8, React DOM 19.2.8 and scheduler
0.27.0; omitted, duplicated, misversioned or foreign content refuses. Known
module-preload/CommonJS helpers carry the complete reviewed Vite notice, and the
emitted font/OFL must match source. Three named build-only licence exceptions are
recorded in ADR-0134; the shipped allowlist is unchanged.

The console carries its SBOM, complete notices and a source/input/hash-bound
inventory inside the existing archive and product-image directory. Release
preparation and assembly inspect the actual TAR, reject duplicate/linked/unsafe
members and rehash every output before checksum creation. Normal local builds
without a release source remain refused. No release payload is added; the
original expanded native source inventory still requires all 51 same-run payloads.

[Local source evidence](../../demos/evidence/ops12-console-inventory-candidate.json)
records actual macOS ARM and native Linux ARM Node 22.23.2 builds from the dirty
checkout at parent `2edfb4f8`. Both actual archives pass all content/source checks,
and all 12 built files match byte-for-byte across builders. JavaScript remains
491,865 bytes with SHA-256 `2b1f4f1030f5556068d0761916b2ad96644674d0784f1040ecac18e1983b4d7d`.
Eight focused refusal tests, all 38 CI-tooling and 77 release-parity tests,
258 console tests, the frozen build and npm licence gates pass. Formatting,
pinned actionlint and fast/diff checks pass. Deployment checks and strict chart
lint pass, including all 44 convergence and five uninstall tests. One convergence
fixture initially hit the sandbox's loopback socket denial; its unchanged rerun
with socket access passed. The optional unused Rolldown auto-registration warns;
all required tool metadata is checked. No Rust, SQL or public generated contract
changed. This is a source candidate, not a clean hosted/full release qualification.

The product-image console follow-up below owns the next action. Preserve the
native scanner blocker and prior OCI proof separately; inspect a fixed upstream
release before any new native qualification. Do not dispatch or resume failed
`ef6d61db` runs, remove sidecars or relax gates. No tag, main merge, public release
or registry publication is authorized.

### Product-image console content source increment (2026-10-01)

ADR-0134 was amended before implementation. The existing native image verifier
creates a stopped invocation-owned container from the inspected immutable
product image ID and reads its fixed console directory through Docker's bounded
TAR stream. The shared archive reader refuses duplicate, linked, foreign,
unsafe and oversized members; the same source/file/SBOM/full-notice validator
checks the actual bytes. No candidate code runs during that inspection. Failure
paths attempt removal of only the owned container and temporary stream,
preserve the first cause and cannot retain passing evidence after a cleanup failure.

Archive and image reports now carry the inventory SHA-256, which binds every
output file. Assembly requires equal console evidence in the standalone archive
and both native local-image reports; published qualification also requires it
for each registry and architecture. No sidecar is added and all 51 same-run
payloads remain required. Earlier OCI or native reports cannot qualify this
changed source.

[Local actual-image evidence](../../demos/evidence/ops12-console-image-candidate.json)
binds a full native Linux ARM product build to dirty parent
`334369effb0288e0e7046b9919dbc35052cc1606`, its source inputs, validator hashes
and inspected image ID. All 12 console files match the independent macOS ARM
archive; inventory SHA-256 is
`ff566eda988b3612e009e33b923b6dc6d7bf57e49e3a692c0eb888f4db053788`.
An actual image with altered HTML refuses the inventory check. A second control
updates HTML and its inventory coherently, retaining the same source/SBOM/notices:
internal inspection passes, but the production archive-binding validator refuses
it. Both control images and all inspection containers were removed; the task-owned
baseline image remains available for the next inventory probe. No retained
deployment was changed.

All 38 CI-tooling and 81 release-parity tests pass, including stopped-container,
actual TAR/content/source, resource-bound, cleanup and both-registry refusals.
All 258 console tests, deployment checks and strict chart lint pass, along with
Rust formatting, pinned actionlint and fast/diff checks. A sandboxed pnpm launcher
first failed registry signature verification because its registry fetches were
denied, before any tests started; the unchanged rerun with network access passed.
No signature or test gate was disabled. The local evidence is
console carriage only, not clean hosted/native/OCI or deployment qualification.
No Rust, SQL, public generated contract, runtime authority or publication gate
was changed.

Next probe actual bundled Node dependencies and complete upstream notices in the
product and six private client runtimes, and identify native C-library gaps left
by Cargo inventory. Review a maintained mechanism and record the architecture
choice before implementing its artifact/source/target/hash checks. Plugin/chart
and remaining upstream-image inventories/notices follow, then vulnerability and
publisher incident policy. The fixed Syft Windows distribution, operator S3
bucket and real issuer/harness credentials remain external blockers. Do not
resume failed `ef6d61db` runs, combine old proof with this source, weaken gates or
publish. Remove the temporary native qualification branch only after corrected
native proof is independently retained.

### Bundled Node mechanism probe (2026-10-01)

[Retained probe](../../demos/evidence/ops12-node-runtime-probe.json) uses clean
source `19ca39982b45d6ad64a1a64b43230f5fa9166d65`. It independently downloads and
checks all six already-pinned Node 24.21.0 distributions against both repository
pins and official checksums, then reads only their fixed unique regular
executables and complete licences. All executable headers match their target.
POSIX licence bytes match upstream source; Windows carries the same complete
text with exact CRLF bytes. No foreign executable is run.

Both official Linux Node 22.23.2 distributions are also checksummed and inspected.
The preceding task-owned native ARM product image from dirty parent `334369ef`
contains byte-identical upstream Node and complete licence files. Its source
label does not qualify the current probe source. The stopped inspection container
and isolated execution container were removed; no retained deployment changed.

The independently hash-verified Syft 1.51.0 binary classifier identifies Node
on POSIX but no embedded library versions. The original two Windows `node.exe`
filenames yield no Node package identity. Native macOS ARM Node 24.21.0 and the
actual isolated Linux ARM product runtime expose public dependency versions and
shared-library flags through Node's maintained API. ABI/data fields and empty
optional versions must not become software package claims. The upstream licence
builder includes runtime and build-tool notices, so its aggregate cannot itself
prove which packages ship. Both aggregate licences omit `deps/nbytes/LICENSE`;
that exact MIT notice is identical across the two upstream source commits.
SQLite's embedded upstream source disclaims copyright. Other unreported helpers
and transitive native components remain explicit coverage gaps.

Selected normal/build Cargo trees show non-vendored `openssl-sys` on Linux.
Its Rust binding version is not the C OpenSSL version. `libsqlite3-sys` appears
in the lockfile but is absent from the selected release dependency tree; do not
report it as shipped. These source observations are not platform execution or
complete C-library qualification.

ADR-0135 records the architecture choice before implementation: reuse Node's
built-in metadata, existing client manifest/native reports and image reports.
Next add reviewed executable/full-licence pins, carry the supplementary upstream
notices, check actual native metadata and independently inspect final archived
and stopped-image bytes. Keep the implementation inside the existing packaging
and verification path; no new scanner, service, package manager, formatter or
release sidecar is selected. Record runnable refusals and actual local acceptance
before committing the source increment. Then continue the remaining native,
plugin/chart/upstream-image coverage and security policy in the documented order.

This probe does not qualify six native client executions or a clean hosted
release. The fixed Syft Windows distribution, operator S3 bucket and real
issuer/harness credentials remain separate external blockers. No new native
qualification source/run is selected; never resume cancelled `ef6d61db` runs,
combine preceding OCI proof with this source, weaken gates or publish.

Independent retained-evidence checks rehash all eight downloaded distributions,
their actual executable/licence files and the reviewed upstream source files.
`make check-fast`, Rust formatting and diff checks pass. No production code,
workflow, dependency, generated contract or deployment was changed in this probe.

### Private-client Node inventory source increment (2026-10-01)

ADR-0135 preceded implementation. Existing runtime pins now include exact
executable sizes/hashes and full platform-specific licence sizes/hashes for all
six targets. The packager validates those actual bytes before executing Node,
copies the supplementary upstream nbytes MIT notice and SQLite copyright
disclaimer, then checks 21 reported dependency versions and twelve reviewed
shared-library flags. ABI/data values and empty optional versions do not become
library claims. Notice source bytes stay LF across checkouts; the full upstream
Windows licence remains its original CRLF. No runtime dependency or release
sidecar is added.

The existing `client.json` and native report retain the inventory. Both native
execution paths require the new dependency/notice check. Assembly independently
reads the final archive's unique regular Node, three notice files and manifest,
validates the executable platform, and checks actual bytes against reviewed pins
and dependencies. It reuses the existing bounded libarchive reader; the Rust
producer/validator retain that same reader and all Cargo/hash gates. Inventory
tools remain outside the client installer and hooks.

[Actual candidate evidence](../../demos/evidence/ops12-client-node-inventory-candidate.json)
binds dirty parent `f0681edb684c318e1436bbd263ef1cd833d415c6`, source-input hashes
and macOS ARM archive SHA-256
`9936a34e18e12d9e8afad3b491f3abd1bb415f7715aedfe9f03ddc6217630e7a`.
The CLI was built from unchanged Rust source using the local dev profile; this
is Node carriage/installation evidence, not Rust Cargo SBOM qualification.
All nine native archive checks pass, including isolated install/reinstall,
packaged authentication and extracted Codex/Copilot lifecycle replay. Actual
controls coherently alter a runtime byte or truncate its licence, updating both
manifest inventory and Node report: their internal client inventory is valid,
but the independent production archive checker refuses the original upstream
pin. Both controls were removed. Six-target fixtures exercise actual TAR/ZIP
readers and missing/truncated/duplicate/linked notices, foreign identities,
dependency substitutions and changed linkage; no foreign runtime is executed.

All 44 CI-tooling and 81 release-parity tests pass, together with 39 focused
Node/client/Rust-archive tests, fast checks, Rust formatting and diff checks.
No Rust, SQL, public generated contract, deployment or publication gate changed.
The local candidate does not qualify all six native targets, clean hosted source
or complete transitive native coverage. Native Rust remains externally blocked.

Next implement the ADR-0135 product follow-up: add the two reviewed Linux
Node 22.23.2 executable/licence pins, carry the supplementary notices, inspect
actual stopped-image Node/notice bytes before native metadata execution, and
require the existing image reports to retain the result through assembly and
both-registry qualification. Preserve console content, Cargo content, cleanup
and the original 51-payload gates. Then continue unreported/transitive native,
plugin/chart/upstream-image coverage before vulnerability and publisher incident
policy. The fixed Syft distribution, S3 bucket and real issuer/harness credentials
remain separate blockers; no new native qualification source/run is selected.
Never resume cancelled `ef6d61db`, borrow old proof, weaken gates or publish.

### Product Node inventory source increment (2026-10-01)

The ADR-0135 amendment preceded implementation. Both reviewed Linux Node
22.23.2 distributions now have executable/full-licence pins; the product carries
the supplementary nbytes MIT notice and SQLite copyright disclaimer. The
existing image verifier reads actual executable/notice files from an
invocation-owned stopped container through bounded TAR streams. Platform,
executable and complete notice bytes must pass before its isolated native Node
metadata command starts. Network, filesystem, privilege, ambient options and
resource limits remain explicit; cleanup failure cannot retain passing evidence
and preserves the original cause.

Existing local and both-registry image reports carry the inventory. Assembly
checks the reviewed upstream source, target, executable/notice hashes, 21
dependency versions and twelve linkage flags independently. No scanner, service,
package manager, SBOM formatter or release sidecar is added. Console content,
Cargo content, the separate 34 MiB console bound and original 51-payload checksum
gates remain required.

[Actual product candidate evidence](../../demos/evidence/ops12-product-node-inventory-candidate.json)
binds dirty parent `05f252527f4e381db35e4c557f9c753c43d29aef`, source-input hashes,
full native Linux ARM product build and immutable image ID. The actual Node
executable matches upstream SHA-256
`1a638b0fe2b68da0489276aca95526c5122fc61ba54d6a2d0d00c1c92ab7b876`;
all three complete notices, 21 dependency versions and linkage flags pass.
The same image's twelve console files pass their own current source contract.
Two actual control images preserve source labels but alter the Node executable
or truncate its nbytes notice; both refuse before metadata execution. All owned
inspection containers, control images and control storage were removed. No
retained deployment was changed. This is local Node/console carriage evidence,
not clean hosted, both-architecture, Cargo/OCI SPDX, registry or deployment
qualification. Reported Node versions do not prove complete transitive coverage.

All 44 CI-tooling and 84 release-parity tests pass. The six focused Node checks
also bind both product pins to the retained upstream probe. Deployment checks,
all 44 convergence and five uninstall tests, strict chart lint, fast checks,
Rust formatting, pinned actionlint and diff checks pass. One unchanged
convergence fixture initially hit the sandbox's loopback listener denial; its
rerun with socket access passed. No Rust, SQL, public generated contract or
publication path changed.

Next probe unreported/transitive native dependencies and full notice provenance
in the pinned Node distributions and actual product, then plugin/chart and
remaining upstream-image inventories/notices. Review maintained metadata before
choosing any necessary implementation; keep this inside existing packaging and
reports. Vulnerability and publisher incident policy follow that coverage work.
The Syft Windows distribution, operator S3 bucket and real issuer/harness
credentials remain separate external blockers. No new native qualification
source/run is selected. Never resume cancelled `ef6d61db` runs, borrow old OCI
proof, weaken gates or publish; retain the original same-run inventory before
future assembly validation and remove the temporary native qualification branch
only after corrected native proof is independently retained.

### Remaining native package/notice mechanism probe (2026-10-01)

[Retained probe](../../demos/evidence/ops12-native-package-notice-probe.json)
uses clean source `2fa50422dbc1ee9db476d6ffe2664fa1a87d5d9a` to inspect the
preceding task-owned product image from dirty parent `05f25252`. Image labels,
native configuration and every layer diff ID agree with that retained artifact;
the probe records the exported bytes/hash and scanner output hashes. This is
not qualification of the probe source or reuse of an earlier qualification.

The independently hash-verified existing Syft 1.51.0 dpkg and ELF catalogers
identify 106 installed Debian packages, including `libssl3`/OpenSSL
`3.0.20-1~deb12u2`, and the five Rust executables' dynamic `libssl.so.3` and
`libcrypto.so.3` imports. This distinguishes actual C-library identity from
Cargo's Rust binding version. The maintained file-content selection captures
104 package-root copyright documents, one shipped example copyright document
and fourteen common licence files. All 119 complete files, four actual C-library
files and the dpkg database match independent fixed stopped-image reads. Every
installed package maps to verified notice bytes, and all notice SHA-256 values
match the same scan's SPDX files. The container and temporary streams were
removed; no candidate code ran or retained deployment changed.

Parsed SPDX licence identifiers and extracted licence blocks do not retain
every full Debian copyright document. Preserve the original raw files and
their hashes; mixed source copyright sections cannot establish which compiled
library licence applies. The [maintained mechanism](https://oss.anchore.com/docs/capabilities/dpkg/)
and [file-content controls](https://oss.anchore.com/docs/reference/syft/configuration/)
can support a small follow-up in the existing image/SBOM reports. No scanner,
service, formatter, production dependency or release sidecar is added by this
probe, and no architecture choice for the production increment is recorded yet.

Six separate static probes recheck every private Node executable's platform,
size and original hash. Maintained metadata exposes macOS system/framework and
Linux C/C++ runtime imports. Both PE scans return no imported-library list;
this is missing evidence, not proof of zero Windows dependencies. No foreign
executable runs, host-library version is inferred or native target is qualified.
Unreported static Node/V8 components and ncrypto notice provenance remain open.

Independent evidence checks verify the original exported configuration blob,
source-input/scanner/configuration hashes, all 124 fixed image files and the six
original private executables. Fast checks, Rust formatting and diff checks pass.
This slice changes evidence and canonical status only; no production code,
dependency, workflow, generated contract or deployment changes.

Next retry official source reads after GitHub connectivity recovers, review the
pinned Node 24 and 22 build/notice sources and the Windows import-metadata gap,
then record only the necessary narrow choice before extending existing product
image/SBOM reports with installed-package identities, full raw-notice hashes and
dynamic-library checks. Keep the implementation in existing packaging/readers.
Plugin/chart and remaining upstream-image coverage follow, then vulnerability
and publisher incident policy. Two pinned source-tree downloads failed with TLS
connection timeouts; feature-branch push failed with a connection reset and its
bounded HTTP/1.1 retry also timed out. Retry that push when access returns; local
commits remain retained. These transport failures are separate from product
failures and the unchanged Syft Windows qualification blocker. The saved
automation remains paused; no new native source/run, merge, tag or publication
is authorized by this probe.

### Pinned Node/V8 notice correction (2026-10-01)

The [source review](../../demos/evidence/ops12-node-source-notice-review.json)
verifies both official Node source archives against their distribution checksums
and the previously verified release-tag commits. The Node/V8 build files select
Abseil, FP16, rapidhash and a separate V8 zlib copy in both distributions, plus
Highway in Node 24. Their complete upstream licence files now join the existing
supplementary-notice pins. ADR-0135 was amended before implementation; the client
copy loop and existing archive/image/report readers require those original
bytes without a new scanner, report format or release sidecar. The product
copies only its Node 22 set. No library version is inferred from a notice or
source directory. The installed Apple LLVM 21 tool also reads eleven imports
from each original Windows Node executable; original hashes and analysis hashes
are retained. This resolves the static import-list gap, without identifying host
versions or qualifying Windows execution.

[Actual candidate evidence](../../demos/evidence/ops12-node-helper-notices-candidate.json)
binds dirty parent `c66242cca819c2cf622634ff7303fad02076abb5`, source-input hashes
and the complete native ARM product build. Its seven Node notices and all twelve
console files pass. The macOS ARM client archive
`97a03902e9cbd955dec49c9a06812439537f0c7f9dea9de5aae44de6cedb1231`
has eight Node notices and passes all nine native client checks. It uses the
unchanged-source dev-profile CLI, not a Cargo SBOM-qualified release executable.
A coherently changed client Abseil notice and truncated product FP16 notice
refuse the original pins; the image refuses before metadata execution. Owned
controls and inspection containers were removed. No retained deployment changed.
This is local notice carriage, not clean hosted, six-target, Cargo/OCI SPDX,
registry, deployment or complete native coverage qualification.

All 54 focused archive/client/image checks, 44 CI-tooling and 84 release-parity
tests pass. Fast, deployment/chart, formatting and diff checks pass. No Rust,
SQL, generated public contract, workflow or publication gate changes.

Next resolve the pinned ncrypto and fast_float notice provenance when GitHub
access returns; both official source archives omit a separate ncrypto licence,
and Node 24's fast_float headers lack their full upstream licence. Absence does
not establish terms, and conditional GN components are not automatically Node
GYP build dependencies. Independently record the narrow installed-package and
raw-notice report choice from the retained Syft probe before implementing it.
Then continue plugin/chart and remaining image coverage, followed by vulnerability
and publisher incident policy. GitHub source reads time out and the feature-branch
push again failed with a connection reset; completed commits remain local pending
transport recovery. The saved automation stays paused. The native Rust Windows
scanner, operator S3 bucket and real issuer/harness credentials remain separate
blockers. No new qualification source/run is selected; preserve the original
51-payload same-run inventory and separate OCI proof, never resume cancelled
`ef6d61db`, and remove the temporary validation branch only after corrected
native proof is retained.

### Product system package and full-notice gate (2026-10-01)

[ADR-0136](../adr/adr-0136-verify-product-system-packages-and-notices.md) was
accepted before implementation. The existing hashed native product SPDX now
supplies installed Debian name/version/architecture/source identities, complete
notice paths and hashes, database provenance and four native-library hashes and
owners. Independent bounded stopped-image reads corroborate every installed
identity against the actual database, every selected raw file against its
original SPDX hash and each library's native ELF target. Local and both-registry
image reports retain that evidence; assembly requires its exact candidate
inventory. No scanner, service, formatter, workflow or release sidecar is added.
The original 51-payload and Cargo/console/Node/publication gates remain intact.

[Retained local evidence](../../demos/evidence/ops12-product-package-inventory-candidate.json)
binds the dirty reader candidate based on `7d1ab12e61fab348c49a5727ae2a2affc6b2c442`
to a newly built clean product artifact from that same commit:

- Native ARM manifest: `sha256:00018d7824029e1c3f0328652c2eeaadd4b1335604b4587326312e60e7acfe03`.
- Attestation manifest: `sha256:afa8f37a3f82f7f4642dbb0f153b32a9bc5c991687e25f45468024a34afe1221`.
- Original SPDX statement: `dcd1a03bd318d465602ada4c57b30f624897cda9056b909014e24bfc774e8a7a`.

All 106 Debian packages, 119 complete copyright/common-licence files, four
native libraries and the package database pass actual same-image reads. The
same image passes all twelve console files and seven pinned Node notices. A
truncated libssl copyright refuses its original hash. A changed glibc source in
the actual database still refuses after the control coherently updates that
file's expected digest. Owned control images and inspection containers are
removed; no unrelated retained deployment changes. This is local candidate
validation, not clean hosted, AMD64, six-client, registry, deployment or complete
third-party qualification. No full qualification source/run is selected.

The final unchanged release-parity gate exposed a real chart defect: Helm retained
wall-clock timestamps from private staging copies. Two packages across different
seconds had identical contents but different archive hashes. The packager now
fixes only private staged file timestamps; a real two-package regression checks
byte identity and complete LICENSE/NOTICE carriage. All 44 focused, 53 CI-tooling
and 85 release-parity tests pass. Fast, required deployment/chart, Rust formatting,
actionlint and diff checks pass. No Rust, SQL or generated public contract changes.

Current next action supersedes the preceding implementation checkpoint: resolve
pinned ncrypto/fast_float provenance and remaining Node/native coverage, then
plugin/chart and other-image inventories/full notices, followed by vulnerability
and publisher incident policy. Exact GitHub source reads still time out; the
bounded HTTP/1.1 feature-branch push also timed out. Retain local commits and retry
transport when it recovers, without inferring terms from current upstream heads.
The saved automation remains paused. The native Windows scanner, unavailable
operator S3 bucket and real issuer/harness credentials remain separate blockers.
When a fixed official scanner distribution passes actual native path/hash probes,
record the corrected source and dispatch fresh full CI/nonpublishing Release;
verify the original same-run 51-payload inventory before assembly. Preserve the
separate `3beeb1cb` OCI proof, never resume cancelled `ef6d61db` runs, and remove
the temporary qualification branch only after corrected native proof is retained.

### Plugin runtime closure and chart inventory probe (2026-10-01)

The [retained probe](../../demos/evidence/ops12-plugin-chart-inventory-probe.json)
checks actual plugin and chart packages at parent
`4ff8e6ac14788378ba56ac7b8537377835c4ade4`. It exposed tests, mock/driver modules,
declarations/maps and Darwin filesystem metadata in Claude's broad dist copy.
ADR-0065 amendment 14 was recorded before the correction: reuse the existing
shared list plus hook/MCP/skills as ordinary runtime files, and let native clients
consume that same payload without a second filtering path. All 73 retained plugin
files preserve their original bytes and every complete notice. Existing archive
checks inspect shipped files before adding private replay helpers. A broad-copy
control refuses the new gate; linked and missing runtime files refuse packaging.
All owned controls are removed.

Thirty-five configuration and Codex/Copilot replay tests and 21 client-package
tests pass. The actual dirty macOS ARM client archive
`7cbe6c6da318d8de9758cb5e69ccb20f34fffb52543a54164a28584a358ea170`
passes all nine native checks with the unchanged-source dev-profile CLI and
private pinned Node. This is not Rust SBOM, clean hosted, six-target, registry or
real issuer/harness qualification. Fast, 53 CI-tooling and 85 release-parity checks
pass; formatting/diff checks pass. The initial package-manager signature lookup
could not reach its registry in the sandbox; the network-enabled retry verifies
and builds all three adapters without ignoring signature checks.

The independently rehashed maintained Syft 1.51.0 probe finds zero packages from
its initial archive/directory modes. Explicit installed-package cataloging reads
four first-party npm occurrences, corroborated against their actual manifests.
It still does not identify the separate Claude plugin manifest or Helm components;
empty results cannot establish zero dependencies. All 28 locked `keycloakx` 7.3.2
members, its retained complete Apache licence and the chart's root notices match
actual packaged bytes. The upstream notice's version provenance and a complete
component/report contract remain open. No new production scanner, dependency,
workflow, report format or release sidecar is introduced by this probe/correction.

Current continuation: use this probe to record the smallest plugin/chart metadata
and full-notice inventory choice before implementing artifact/source/hash gates.
Resolve pinned ncrypto/fast_float notice provenance when exact GitHub byte access
returns, then remaining image inventory/notices before vulnerability and publisher
incident policy. A cached primary fast_float licence text is readable; the exact
raw-file download still times out and supplies no byte pin. Do not reconstruct
upstream notice bytes or infer ncrypto terms from current repository heads.
The feature push remains transport-blocked, and the saved automation stays paused.
No new full qualification source/run is selected. Preserve the separate `3beeb1cb`
OCI proof and original same-run 51-payload gates; native Windows scanner, operator
bucket and real issuer/harness blockers remain unchanged. Remove the temporary
qualification branch only after corrected native proof is retained.

### Feature-branch push checkpoint (2026-10-01)

The package/full-notice gate is committed as `4ff8e6ac`; the runtime cleanup and
plugin/chart probe are committed as `fe3e1e4f`. Their validation and next product
slice are recorded above. The worktree is clean before this checkpoint.

Automatic approval review initially rejected a bounded push before execution
because explicit owner authorization was missing. The owner subsequently
authorized the pending commits and checkpoint with `push it`. The destination
remains GitHub `synveda/synveda`, branch `codex/synveda-production-roadmap`;
the authorization block is resolved.

The authorized HTTPS push through `98e007a2` exceeded its 40-second transport
bound. Independent GitHub HTTPS and API reads failed during the TLS handshake;
IPv4 and verified TLS 1.2 probes also timed out. GitHub's SSH endpoint on port
443 responds, and its Ed25519 key matches the
[official fingerprint](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints).
Authentication with existing credentials, including the `github.com` host
configuration, is refused with `Permission denied (publickey)`. A temporary
pinned host-key file was used; no credentials, account or permanent SSH/remote
configuration changed. These attempts did not confirm a successful push.

The owner's subsequent requested retry succeeded over HTTPS: all seven pending
commits through `e665d486c85a39e951b302858cbe23372a1a1c52` reached the same feature
branch. An independent `git ls-remote` read confirmed that exact remote HEAD
matches local HEAD. The feature-branch push blocker is resolved; this establishes
no new product or hosted qualification.

The plugin/chart inventory choice remains the next implementation task. Retry
the exact pinned upstream notice downloads as needed; the earlier TLS failures
do not establish their current availability. The scanner, notice-provenance,
operator bucket and real issuer/harness gaps remain separate. The saved
automation stays paused; no merge, tag or public release is authorized.

### Draft PR and Linux packaging prerequisite (2026-10-01)

[Draft PR #67](https://github.com/synveda/synveda/pull/67) reviews this branch
against `main`. At initial PR head `aba43f11899d8f347119f61fd244ebc189bb792a`,
[CI 36908968804](https://github.com/synveda/synveda/actions/runs/36908968804)
deployment job `110526648564` failed the Windows ZIP evidence fixture with
`spawnSync bsdtar ENOENT`. The general check and release assembly install the
ADR-0133 Linux `libarchive-tools` prerequisite; the separate packaging job did
not. It now installs that same package before the unchanged deployment gates.
All 53 CI-tooling and 21 client-package tests and pinned actionlint 1.7.7 pass.

Next verify the corrected Linux packaging job on the PR, then continue the
plugin/chart inventory choice above. PR CI does not replace the pending clean
native/archive and nonpublishing Release qualification. The Windows scanner,
notice provenance, operator bucket and real issuer/harness gates remain open;
the separate OCI proof and paused automation remain unchanged.

### PR CI repair and fixed native scanner (2026-10-03)

PR #67 is now ready for review. At source
`854bc77fb6619385c2cfa651ff7e73c781137815`,
[CI 36919629883](https://github.com/synveda/synveda/actions/runs/36919629883)
passed the corrected Linux packaging job `110562237345` and all other required
jobs except Windows x64 `110562237690` and ARM64 `110562237816`. Both native
client execution paths passed, then the unchanged archive gate refused the
scanner's missing executable SHA-256. This is the retained Syft resolver defect,
not a transient failure or a Rust implementation error.

The official immutable
[Syft 1.54.0 release](https://github.com/anchore/syft/releases/tag/v1.54.0),
published 2026-10-01, now contains fix 5341: tag source
`cc326e45a6213360266dda4b30cc68095946d676` descends from merged
`6ac7afb439c950ec2fc169103c4850c6dfe74c5a`. All six archives match both the
official asset digests and checksum list. Extracted executables have independent
hashes/sizes and correct ELF/Mach-O/PE platform headers; ADR-0133 records the
native pin choice before implementation. OCI scanning remains separately pinned.

The temporary diagnostic at head
`03c096eb5eded1de1a6594a665dbcc27c4ba24b5` ran in
[CI 37117271010](https://github.com/synveda/synveda/actions/runs/37117271010),
checkout `9a32229397de13e3acabdfe6712dc8dbecf498b3`. The native probe step passed
in Windows x64 job `111186399230` and ARM64 job `111186399253`. The reviewed official
tool was copied as `synveda.exe` and scanned using the production single-file,
Rust cataloger and full-metadata options. Both report the exact basename
`synveda.exe`, unchanged empty/non-regular root, and SHA-256 matching the actual
reviewed tool bytes. [Retained evidence](../../demos/evidence/ops12-native-syft-release-probe.json)
binds each result to its original job/source and independent distribution pins.
This tool fixture cannot establish product Cargo coverage. The run was stopped
after both probes passed, so it is not full CI or product qualification.

ADR-0133 records the observed contract before replacing the old filename check.
The executable basename is now required on every target; the former Windows
backslash spelling refuses. The regression fails against the previous validator
before the correction. The temporary script and workflow diagnostic are removed.
Correction `92a1e26ad43fa93fd0983a0d12c4a3c42c014f94` passes all 53 CI-tooling
tests, fast/dependency gates, pinned actionlint, Rust formatting and diff checks.
Its initial PR check
[`37118099996`](https://github.com/synveda/synveda/actions/runs/37118099996)
is superseded by this documentation checkpoint; assess the latest checks on
[PR #67](https://github.com/synveda/synveda/pull/67) before continuation.
PR checks defer Docker qualification and do not supply the full release proof.
No checksum
injection, custom build, path widening, archive-content or publication gate
exception is selected. Automatic approval review rejected the proposed separate
remote probe branch; no commit or push occurred there, and its task-created
local worktree/branch are removed.

Full clean-source native/archive and nonpublishing Release qualification remains
pending; no new full qualification source/run pair is selected. After PR checks,
select one clean corrected source, dispatch fresh full CI and nonpublishing
Release, and record their exact SHAs/IDs here and in STATUS. Do not resume
`ef6d61db` or borrow reports from another source/run;
independently verify the original 51-payload inventory before assembly and all
six client reports, eight archive reports, twelve SPDX documents and both full
OCI/Compose/Helm sets before retaining proof. Preserve the separate `3beeb1cb`
OCI qualification and temporary qualification branch until that corrected proof
is retained. The plugin/chart slice follows this CI repair; external operator,
issuer and notice-provenance gaps remain separate. Automation stays paused.

### Kubernetes consumer first-use checkpoint (2026-10-03)

The owner's fresh-install request adds the ADR-0137 candidate at base
`d289fd46b2368eea9d305f06b67aab8a3b94e3be`, separate from hosted qualification
above. OPS-11 owns target/human acceptance. OPS-12/OPS-8 extend the existing
packaged chart utility with native Node 22+/OpenSSL, protected repeatable state
and ordinary Helm/Secret outputs. No new deployment framework or `synveda init`
behavior is introduced. Customer presets ship in the chart; all six ownership
combinations render from the same files, including extracted-package parity.
Preparation refuses missing selected dependency pins; publisher/checksum
verification fails closed before extracting code.

CPR-8/CPR-39 add registry onboarding metadata and regenerate manual Codex/Copilot
choices with project/task binding. Non-secret progress and pending/refused
Configuration actions survive reload. Browser access, sign-in, project access,
user-confirmed setup and authenticated Session evidence are distinct. Readiness
cannot establish vendor loading, model use or Capture. Shared users have a
Knowledge/review/context path; the optional fictional sample uses the existing
staged public-API commands and Kubernetes forwards, without a Docker launcher.

The [source validation record](../../demos/evidence/ops11-first-install-source.json)
lists exact local results and unavailable services. It establishes neither a
clean hosted source/run pair nor changes to immutable v0.4.3. Candidate client,
runtime and server bytes must match; published same-version client contracts
must not be described as this candidate.

The owner's 2026-10-04 OrbStack selection now has live local evidence in
[OPS-11](OPS-11.md#orbstack-local-acceptance-checkpoint-2026-10-04): namespace-only
installation, real browser login, native CLI MCP revision/source delivery and
retained reinstall passed. Source packaging is one `make chart-package`, with
the locked dependency and tools already included. ADR-0100 records pending
Configuration request/change custody and normal matrix-aware review/apply retry.
Three unfamiliar engineer trials, shared first-human/ingress acceptance and
native harness loading remain pending. The owner approved isolated temporary
provider administration; the separate synthetic operator received workspace
authority by ordinary invitation, with no provider bootstrap membership. Both
original Configuration effects and the full staged learning/Skill/context
runner now pass; the temporary provider administrator and its resources were
removed. The [continuation record](../../demos/evidence/ops11-orbstack-reviewed-resume.json)
ties this source probe to its actual CLI/runtime bytes. All selected PR checks
and `CI Result` passed for `97c12bc1` in
[run 37187270147](https://github.com/synveda/synveda/actions/runs/37187270147).
That PR run intentionally skips Docker and is not main-push release evidence.

The owner authorised 0.4.4 as controlled evaluation with the three guide-only
trials explicitly pending. Private chart staging now gives the archive's guides
matching version/source pins and source-bound outside links, retaining exact
tools, presets, dependency and licence bytes under ADR-0137.

**Current release checkpoint:** v0.4.5 is published as controlled evaluation
from exact source `5c450bffdb7b61ff5a76eb3f18a213b4253fa7ed`.
[Full main-push CI](https://github.com/synveda/synveda/actions/runs/38138717332),
[nonpublishing Release](https://github.com/synveda/synveda/actions/runs/38138846401) and
[tagged qualification/publication](https://github.com/synveda/synveda/actions/runs/38148387737) passed for that source.
The [retained record](../../demos/evidence/ops12-045-controlled-release.json)
retains all 55 public files and binds the 53 payloads and same-run reports to
the attested checksum inventory.
All six native clients and Rust sidecars, both OCI/Compose/consumer recovery
sets and all four Helm ownership modes per architecture passed; the published
images and byte-identical OCI chart passed anonymous verification. Independent
public downloads matched all 55 server asset digests and the signed inventory;
trusted GitHub CLI verification bound its attestation to this exact source/tag.
Published chart bytes also match the same-source nonpublishing drill.
No earlier source/run report supplied missing evidence. Immutable v0.4.0–v0.4.4
artifacts and the [v0.4.4 record](../../demos/evidence/ops12-044-controlled-release.json)
remain unchanged.

**Next action:** complete the published sample's pending Configuration through
normal admission, review and separate effect authority, then verify its
learning/Skill/context path. Recruit the three unfamiliar engineers for guide-only trials;
qualify shared first-human/HTTPS admission and installed native real issuer/
vendor/model use separately. Resolve the documented notice-provenance and
coverage gaps without expanding this release's claims. Paused
automation remains unchanged. OPS-12 remains open.

### v0.4.5 release checkpoint (2026-10-11)

The owner authorized checking main CI after PR #78 and cutting the next release.
Its main commit `1de2a888ec8e57804d584aed97847b2cec13146e` passed
[full main-push CI](https://github.com/synveda/synveda/actions/runs/38134705749)
and Pages with all 26 checks successful and none skipped. [PR #79](https://github.com/synveda/synveda/pull/79)
then coordinated the workspace, adapters, console, chart, provider image and
generated API/SDK metadata at the next unused patch version, 0.4.5. Its merged
source is `5c450bffdb7b61ff5a76eb3f18a213b4253fa7ed`.

That exact source passed all 23 main CI jobs and Pages, then all 15 qualification
jobs of the nonpublishing drill; only its final publisher was intentionally
skipped. The new immutable v0.4.5 tag ran all 16 tagged jobs successfully with
none skipped. Protected publication copied the qualified native OCI candidates,
verified both public registries and chart bytes, and published the signed
53-payload inventory and its attestation bundle. Independent public download,
canonical inventory checks and publisher verification passed before installation guidance and site metadata
were updated. The notes cover governed Git export, current Knowledge heads,
finite pgvector profiles and Helm/managed PostgreSQL fixes without expanding
provider or readiness claims. No earlier tag, image or chart was replaced.

Local validation passed on macOS ARM64: formatting, strict workspace/all-target
Clippy, six OpenAPI peer tests, seven CLI credential/platform tests, fast and
dependency gates, 53 CI/release regression tests, both SDK source and installed
package suites, release/chart/Compose contracts and strict chart lint plus 23
onboarding tests. The deployment convergence suite's loopback case initially
hit sandbox socket refusal; the complete 50-case convergence/uninstall run then
passed with loopback access. The OpenAPI diff is only 0.4.4 to 0.4.5; all 177
operation shapes and the SDK's 15 operations/53 schemas are unchanged.

### Published v0.4.5 clean-install probe (2026-10-11)

The owner's clean-install request used freshly downloaded public v0.4.5 assets
and the updated installation guide at `58e34d85110cf65158cf690e5b377ba5aab71e8c`.
The exact README download block verified the publisher, source/tag and unique
reference checksum before extraction. The immutable-source client installer
independently verified and installed the published macOS ARM64 archive into a
fresh private root; the actual CLI is 0.4.5 with private Node 24.21.0. No product
source build or shell/harness configuration change was used.

Existing `synveda-evaluation` volumes were preserved. The documented plain-Compose
route and matching native lifecycle CLI selected a fresh
`synveda-local-acceptance-v045-3veznggo` project on macOS ARM64/OrbStack, Docker
29.4.0 and Compose 5.1.2. All seven long-running services were healthy and all
seven startup gates completed successfully. Real console PKCE login, workspace/
project creation and personal Configuration adoption passed, as did published
native CLI PKCE login and authenticated API access. Ordinary `down`/`up` kept the
same three volumes, identities, console-created project, sample receipt and
pending change. Audit verification passed before and after restart; the packaged
browser gate passed exact issuer, API access, console logout and post-logout 401.
Native logout removed its profile and subsequent `whoami` refused absent
credentials. Final ordinary shutdown left no project containers/networks and
retained all data and keys. Generated password and login-handoff output logs
were removed; unrelated deployments and global Docker context were untouched.

The probe exposed a guide omission, not a Configuration bypass opportunity.
After console setup had adopted the first canonical profile, the optional sample
returned exit 78 at its team Configuration, before creating its source Session
or learning. The durable receipt remains `starting`; public inspection shows
change `01a12c80-9d86-7583-8716-f36ef798624e`, commit
`190efe9a9d3312727db2cbaf59063d99f336c4e71386db229cfe488f79fae420`,
requiring two distinct administrator reviewers, no author approval and a
separate administrator effect actor. Its address, matrix and public resources
were identical after restart. No additional principal was admitted, viewer
authority elevated, proposal approved/applied or completed-learning/context
claim made. This is the existing Accepted ADR-0100 resumption boundary.

Current README, INSTALL, PREBUILT and plain-Compose instructions now describe
that review and stable-receipt resumption. Native consumer examples/source pins
and the source Compose guide's stale current-release claim were corrected to
v0.4.5. Published archives, tag, images and chart remain unchanged.
The [install record](../../demos/evidence/ops12-045-clean-install.json) retains
actual asset hashes, source identities, exit codes, HTTP results, approval
matrix, audit heads and cleanup evidence.

This is an agent-run fresh deployment on an existing host with cached image
layers, not an empty physical host, cold-download timing or an unfamiliar
engineer's guide-only trial. Docker automatically selected `osxkeychain` in the
fresh config, so this probe makes no anonymous registry authentication claim;
the tagged release's anonymous registry evidence remains separate. External
issuers, native vendor/model use, Helm/CNPG and broader readiness remain open.

**Blocker and next action:** the four sample accounts cannot satisfy the separate
effect actor while preserving the restricted viewer. An operator must admit an
additional OIDC identity through normal People/Access, grant workspace
administrator, inspect/review/apply the original Configuration with the displayed
distinct actors, and rerun the same sample receipt. Complete any pending binding
the same way, then verify Capture, learning review/apply, Skill binding and exact
revision/source Context. Recruit the three unfamiliar engineers separately.
OPS-11/OPS-12 remain open; readiness and paused automation are unchanged.

### Windows configuration-edit increment (2026-10-16)

On native Windows 11 x64, `synveda mcp install|uninstall`, `status` and
`up` stopped with "private client state is unavailable on this platform until
native ACL and atomic replacement support is qualified (OPS-12)". The cause was
the original Unix-only `require_private_state()` guard. It was still applied
to:
- ordinary project and vendor configuration reads and replacements in
  `local_state`;
- the consumer-operation lock admission in `main.rs`;
- the deployment, demo and skill-receipt paths.

Amendments 1 and 2 had already given credentials, receipts and spools native
backends. [ADR-0117](../adr/adr-0117-client-platform-boundaries.md)
amendment 3 adds native ordinary configuration edits for `setup` and
`mcp install|uninstall`. Every surface that is still refused now says so by
name.

Native probes on this host selected the primitive:
- `ReplaceFileW` preserved the destination DACL, but concurrent readers found
  the name absent in 216,807 of 484,663 reads.
- The pinned toolchain's `std::fs::rename` exposed no absent or torn version
  in more than 6,000 concurrent reads.
- Classic `MoveFileExW` replacement failed with access denied whenever a
  reader held the file.

The host also showed a separate refusal that is intended.
`C:Users<user>AppData` carries explicit inheritable Modify grants for a
Codex Windows sandbox group and for another account. The amendment 1 ancestor
policy therefore refuses every default `LOCALAPPDATA` private root there.
For the same reason, the existing native tests fail under the default
`%TEMP%`. The refusal now names the object, the SID and the next step. No ACL
was changed.

Evidence, from local uncommitted source based on `9cc0c27d`:
- **Native Windows 11 Pro x64** (NTFS, non-elevated, Rust 1.96.0, test temp
  root under a private profile directory):
  - strict CLI Clippy passed;
  - every CI-selected Windows Rust step passed, including the 8 new
    configuration tests, `credential_refresh` (5) and `client_platform` (5,
    including new MCP install/uninstall and loopback-gateway setup smoke tests);
  - `check-windows-state.mjs` passed its 5 private-state checks;
  - the CI-selected adapter path tests passed.
- **Symbolic-link case:** ignored locally, because privilege 1314 is not held.
  CI now runs it with `--include-ignored`.
- **Unrelated failures:** two unit tests fail on Windows at the unmodified base
  as well: `database_preflight` external TLS URL and the `settings` NUL-byte
  message.
- **Linux** (WSL2 Ubuntu, Rust 1.96.0): formatting, strict Clippy and all 230
  CLI tests passed.
- **Not run:** hosted x64/arm64 CI, native arm64, macOS, a real issuer, and real
  Cursor, VS Code, Claude Desktop or Claude Code harnesses.

**Remaining:**
- Hosted Windows x64/arm64 results are still needed.
- Profiles with a sandbox-modified `AppData` need explicit XDG roots.
- Plugin and adapter registration, deployment, demo and skill receipts and
  diagnostic logs remain unported.
- Hook receipt keys depend on the path casing that Node's realpath and Rust's
  canonicalize produce; there is no harness evidence for this yet.

OPS-12 remains open.

### Windows registration, receipts and hook-log increment (2026-10-17)

[ADR-0117](../adr/adr-0117-client-platform-boundaries.md) amendment 4,
[ADR-0065](../adr/adr-0065-release-and-distribution.md) amendment 15 and
[ADR-0116](../adr/adr-0116-native-consumer-commands.md) amendment 1 port the
five client surfaces amendment 3 left refused on Windows:
- Claude plugin registration;
- managed adapter registration;
- demo receipts;
- skill receipts;
- hook diagnostic logs.

The native Windows client now refuses only the Compose deployment commands.

**Changes:**
- **Vendor lookup:** only a native `claude.exe` in an absolute `PATH` entry
  runs; npm shims are named in the refusal and never executed.
- **Install root:** `SYNVEDA_HOME`, else `%LOCALAPPDATA%\SynvedaClient`, with
  `client\current.json` checked by the launcher's own digest rule.
- **Paths:** conventional `C:\` spelling for Claude `projectPath`, the managed
  marketplace, adapter identities and generated commands.
- **Vendor home:** `USERPROFILE`.
- **Hook roots:** `realpathSync.native` on win32.
- **Skill receipts:** ordinary configuration, prepared before any skill file is
  replaced (this also fixes write-then-refuse on every platform).
- **Demo receipts:** the private directory backend.
- **Hook logs:** a bounded `append_log` private-state operation, with one batch
  per hook process and one retained generation at 4 MiB.

**A probe of Claude Code 2.1.302 on this host** used a scratch
`CLAUDE_CONFIG_DIR` and a scratch marketplace. It reported a directory
marketplace `path` and a project-scope `projectPath` in plain `C:\` form.

**Fixture evidence** came from local source on branch
`fix/ops-12-windows-registration`. It uses a std-only scripted vendor compiled
by the tests and a loopback gateway; there was no live harness.
- **Native Windows 11 Pro x64**, non-elevated, with the test temp root under a
  private profile directory:
  - strict CLI Clippy;
  - every integration target: `adapter_claude` 2, `client_platform` 6,
    `credential_refresh` 5, `database_url_file` 3, `mcp_corpus` 5 and
    `plugin_scope` 8 (5 shared with Unix plus 3 Windows-only);
  - the unit suite, with 202 passed, 1 ignored (the symbolic-link case) and the
    same 2 unrelated base failures;
  - `check-windows-state.mjs`, with 7 checks including Rust/Node
    repository-root parity and the batched, redacted, protected hook log;
  - the CI-selected adapter path tests.
- **Linux** (WSL2 Ubuntu, Rust 1.96.0):
  - formatting, strict Clippy and all 230 CLI tests;
  - the workflow, ADR-status, docs, backlog, context hard-cut and
    context-security gates;
  - adapter suites: Claude 122/122 and Codex 8/8. Copilot was 30/31 under a
    concurrent build: one timing test failed, then passed 3/3 alone and 31/31
    on rerun.
- **Not run:** hosted CI for this branch, native arm64 and live harness use.
  Live evidence is recorded separately below as it is produced.

### Native Windows live candidate run (2026-10-17)

The [Windows live record](../../demos/evidence/ops12-windows-live-candidate.json)
is agent-run evidence on Windows 11 x64 (non-elevated) from four sources:
- a local client candidate archive built from `80e3f786`;
- the published v0.4.5 server bundle on Docker Desktop;
- the real Claude Code 2.1.302;
- explicit private XDG roots, because this host's `AppData` carries
  sandbox-group grants.

**Server bundle:**
- The published reference bundle passed `gh attestation verify`, and its
  checksum matched.
- Plain `docker compose` from Windows reached every gate healthy in 526 s on
  already-pulled images.
- The published sample reached `learning_pending` in 120 s.
- The first attempt found a Docker Desktop limitation. Non-root containers get
  EIO for single-file bind mounts whose Windows source path has about 17 or
  more components. The bundle had been extracted under a deep scratch
  directory; extracting it to a short folder resolved this.

**Client candidate:**
- It passed all 12 native exact-archive checks.
- It installed through `install.ps1` in 10 s.

**Native CLI:**
- Logged in through the gateway's PKCE flow against the bundled Keycloak, with
  a scripted HTTP user agent (no human browser), in 2 s. `credentials.json`
  holds a protected private DACL.
- `whoami` and `setup --project --observation on` passed against the live
  public API.
- `plugin install --scope project` registered the plugin through the native
  `claude.exe` in 6 s.

**Live Claude Code** in print mode, with `SYNVEDA_CLI` set for the process only:
- **One session:** ran SessionStart (skills and context), Stop and SessionEnd,
  and delivered its events. The hook log was written privately through
  `append_log`.
- **Multi-conversation run:** two conversations, a resume that recalled earlier
  context, a fork and a Task-tool subagent. Every spool was fully delivered.
- **Public API readback:** one gateway session per native session id. The
  resume reused its session; the fork and the subagent got their own.
- **Limitations found:**
  - A forked session re-records the parent turns it carries, with no parent
    link.
  - A malformed command line still left one empty active session.
  - PreCompact was not exercised.
- **Spend:** USD 0.79 in total.

**Not qualified by this run:**
- a published client (v0.4.6 will be rerun);
- native arm64;
- human browser login and external OIDC;
- Codex/Copilot/MCP clients on Windows;
- cold network download;
- the OPS-11 unfamiliar-engineer trials.

### v0.4.6 release preparation (2026-10-17)

The owner authorized v0.4.6 after merging #84, #85 and #86. The release
carries:
- ADR-0117 amendments 3 and 4, ADR-0065 amendment 15 and ADR-0116 amendment 1:
  native Windows configuration edits, plugin and adapter registration, demo
  and skill receipts, and hook logs;
- the native ACL refusal detail;
- the CPR-27 upgrade to zip 9.

The coordinated version moves to 0.4.6 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts were regenerated in an LF
Linux checkout; the new OpenAPI SHA-256 is
`3c442c33d9d8efe26b5aa066e83a85063938d5add093090ea71973fb536374ad`. The
release notes describe the Windows client scope and the candidate-only live
evidence. The published download blocks keep naming v0.4.5 until v0.4.6 is
verified as published.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.6` after review; the owner then approves the protected `release`
   environment.
4. Rerun the Windows client install and the live Claude smoke from the
   published Windows x64 ZIP.

### v0.4.7 release preparation (2026-10-18)

[v0.4.6](https://github.com/synveda/synveda/releases/tag/v0.4.6) was published
on 2026-10-18 from exact source `58009f38ef801bc61e417233339960303a7f1dbb`
after its [nonpublishing drill](https://github.com/synveda/synveda/actions/runs/39045907161)
and [tagged run](https://github.com/synveda/synveda/actions/runs/39061240088)
passed; it has 55 public assets. Its retained evidence record and the
published-download updates are still to be written.

The owner authorized v0.4.7 after merging #90, #91 and #92. The release
carries:
- ADR-0152: customer-operated PostgreSQL 14–18 through the portable baseline,
  server-major authority profiles and `synveda db setup-sql`;
- the CPR-5/CPR-8 invitation acceptance and multi-user onboarding repair.

The coordinated version moves to 0.4.7 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (still unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts were regenerated; the new
OpenAPI SHA-256 is `1392044661a4ea5b3ccfb55749b4a312a016dcf28b8b5f1ca725a4a759e5a137`. The release notes describe the
PostgreSQL 14–18 scope and its limits.

Since that preparation, [ADR-0153](../adr/adr-0153-default-to-patched-pgvector-0-8-7.md)
(patched pgvector 0.8.7 and the retained transition) changes the PostgreSQL
and CNPG images and adds a content-free legacy warning to `db migrate`. The
release notes describe it. Whether v0.4.7 carries it is the owner's release
decision. If it does, the drill must rebuild and attest both changed
PostgreSQL images on AMD64 and ARM64.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.7` after review; the owner then approves the protected `release`
   environment.

### One-step install and managed Codex/Copilot registration (2026-10-23)

[ADR-0155](../adr/adr-0155-one-step-client-installation.md) makes connecting an
agent four commands, documented in [AGENT_SETUP](../AGENT_SETUP.md):
the installers default to the latest client release, verify the publisher by
repository, release workflow and tag without a hand-copied commit, and set PATH
(and the Windows user `SYNVEDA_CLI`); `synveda adapter install --client
codex|copilot-cli` writes receipt-owned repository hooks that run the installed
release's private Node and runs the vendor's `mcp add synveda`. `--scope`
defaults to `project` for the three hook clients. The Codex and Copilot guides
now lead with setup; their dated qualification diaries moved to
`docs/integrations/*-evidence.md`. Feature IDs were removed from code, comments
and documentation outside this tracker; `make check-backlog` now runs
`scripts/check-feature-ids.mjs` to keep it that way.

Evidence (2026-10-23): on native Windows, the new harness unit tests and the
fake-vendor `adapter_harness`/`adapter_claude` suites pass. From an LF clone on
WSL Ubuntu (Rust 1.96, Node 24.13): workspace strict Clippy for all targets,
Rustdoc, formatting, the CLI and core-crate tests, the OpenAPI check,
`make check-fast`, the SDK contract check, deployment convergence, the release
pipeline and MCP interop tests, console and adapter tests and the installer
suites pass. One client-package test (`foreign current links ...`)
also fails on unchanged HEAD under WSL but passes in hosted CI; the Windows
ZIP evidence test needs `bsdtar`. Database-backed workspace tests and live vendor runs were not run.

Next steps:
1. A native Codex and Copilot run of `synveda adapter install` from a packaged
   client on macOS, Linux and Windows: hook loading after the vendor trust
   prompt, `mcp add`/`mcp remove` semantics and the env-carried `SYNVEDA_CLI`.
2. Ship the change in v0.4.7 so the main-branch one-line installer and the
   guide's commands match the latest published client. The 0.4.7 release
   notes already describe the new flow. After publication, flip
   `docs/installation.json` and the four `installation-version` markers to
   published, name v0.4.7 as the current release in README, INSTALL, the
   Compose and Helm guides and `deploy/README.md`, and drop the v0.4.6 note
   from AGENT_SETUP.

### v0.4.7 publication (2026-10-23)

[v0.4.7](https://github.com/synveda/synveda/releases/tag/v0.4.7) was published
on 2026-10-23 from exact source `42308fd6ccefed16b7fdab7147bb698d0bf4e0c4`
(the #101 merge). It carries ADR-0152 (PostgreSQL 14–18), ADR-0153 (pgvector
0.8.7 and the retained transition), the invitation repair and ADR-0155
(one-step agent setup). Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/39930890919)
passed with no skipped job, then the
[nonpublishing drill](https://github.com/synveda/synveda/actions/runs/39931020750)
and the owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/39949874241)
passed. The release has 55 public files: 53 payloads, the signed checksum
inventory and its Sigstore bundle. On 2026-10-24 every file matched GitHub's
asset digest, every payload matched the inventory, and the inventory's workflow
attestation was verified for the exact tag and source. The installation
manifest, the version markers and the user-facing guides still name v0.4.6.

Next steps:
1. Flip `docs/installation.json` and the four `installation-version` markers to
   published. Name v0.4.7 as the current release in README, INSTALL, the
   Compose and Helm guides, `deploy/README.md`, the deployment contract and the
   site, and drop the v0.4.6 note from AGENT_SETUP.
2. Write the retained evidence records for v0.4.6 and v0.4.7 in
   `demos/evidence/`, as for v0.4.5.
3. The native Codex and Copilot `synveda adapter install` run from the
   published client archives on macOS, Linux and Windows, listed in the
   one-step install checkpoint above.
4. The three unfamiliar engineers' guide-only trials.

### v0.4.7 installation guidance (2026-10-24)

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Compose and Helm guides, the Compose consumer
guide, `deploy/README.md`, the client guide and the site name v0.4.7 as the
current release, and the download blocks pin `RELEASE_VERSION=0.4.7` with
source `42308fd6ccefed16b7fdab7147bb698d0bf4e0c4`. INSTALL and the Compose
guide describe browser invitation acceptance as current, and AGENT_SETUP drops
the v0.4.6 note. The deployment contract now gives v0.4.7 its own published
tier: it admits PostgreSQL 14–18, its exact source passed the 14–18 acceptance
in hosted CI, and its published artifacts were tested only with the release's
own PostgreSQL 17 image. v0.4.6 and earlier stay PostgreSQL 17 only.

Evidence (2026-10-24): the README and Helm download blocks, run unchanged in
new empty directories from Git Bash on Windows, downloaded the v0.4.7 assets,
passed `gh attestation verify` for `refs/tags/v0.4.7` and the source digest,
passed their checksums and extracted the bundle and chart. The Compose guide's
block is byte-identical to README's. The v0.4.7 tagged run has the same 16 jobs
as v0.4.6's, all successful, and both Kubernetes reports cover the four
PostgreSQL/identity modes, so the guides' release-artifact claims carry over.

Next steps:
1. Write the retained evidence records for v0.4.6 and v0.4.7 in
   `demos/evidence/`, as for v0.4.5.
2. The native Codex and Copilot `synveda adapter install` run from the
   published client archives on macOS, Linux and Windows, listed in the
   one-step install checkpoint above.
3. The three unfamiliar engineers' guide-only trials.

### Managed Windows installer increment (2026-10-29)

A Windows user's default install stopped at `Install ACL grants another account
access`, which named neither the folder nor the account. On the managed
machines this feature targets, users can write only inside their profile and
may have no `gh`, package manager or GitHub account. The installer must work
there without elevation. `install.ps1` now:
- names the refused folder, the account (name and SID) and the next step in
  every ancestry refusal;
- stages downloads beside the install root, requiring only that root's
  existing parent to be private, so `-InstallRoot` can avoid a refused
  `AppData`;
- reads every parameter from the `install.sh` environment names, plus
  `SYNVEDA_GH`, so the one-line `irm | iex` form can be configured;
- answers authenticated proxies with the Windows sign-in, and an HTTPS mirror's
  Negotiate/NTLM challenge for that mirror's host only;
- chooses its verifier under ADR-0132 amendment 1: an explicit
  `-GhPath`/`SYNVEDA_GH` as given, else a PATH `gh` reporting at least the
  pinned 2.102.0, else the hash-pinned GitHub CLI 2.102.0 Windows ZIP. That ZIP
  comes from its release or the mirror, runs from the private download
  directory with its configuration, cache, state and telemetry kept there, and
  is deleted with it.
The verification arguments and the absence of a skip option are unchanged.

Decisions (2026-10-29, maintainer): the installer may provision `gh` as above.
An existing system Node will not be used. The bundled Node runtime stays,
because it runs from the user's install root without UAC or administrator
rights.

Evidence (2026-10-29, macOS host, no Windows):
- With an empty `GH_CONFIG_DIR` and no token, `gh` 2.100.0 and the pinned
  2.102.0 each ran the installer's exact argument list against the published
  v0.4.7 `SHA256SUMS` and bundle and exited 0. A wrong `--source-digest` exited
  1. `gh attestation trusted-root` ran without sign-in, and verification with
  `--custom-trusted-root` passed. Older `gh` releases required
  `gh auth login` even with `--bundle`, hence the version floor.
- Both 2.102.0 Windows ZIPs (amd64 `ae64e556…`, arm64 `5dcf12aa…`) match
  `gh_2.102.0_checksums.txt`. `gh attestation verify --repo cli/cli
  --signer-workflow cli/cli/.github/workflows/deployment.yml --source-digest
  fc4b137c… --deny-self-hosted-runners` passes for both against the v2.102.0
  tag commit. The release workflow runs from `trunk`, so `--source-ref` does
  not apply. Each ZIP holds only `LICENSE` and `bin/gh.exe`.
- With the `XDG_*` directories, `GH_CONFIG_DIR` and `GH_TELEMETRY=false`
  redirected, 2.102.0 on macOS wrote nothing to an empty home directory
  (Windows not yet observed). Its trusted-root
  cache came from `tuf-repo-cdn.sigstore.dev` and `tuf-repo.github.com`.
  Without redirection it also wrote a `device-id` state file.
- PowerShell 7.4 (Linux containers, ad hoc probes not retained) parsed the
  script and passed 49 checks. Mirror credentials go only to Negotiate/NTLM on
  the mirror host; .NET's prefix rule still matches sibling paths on that
  host. Default proxy credentials are set. Version, `gh` path and
  environment-name defaults are checked, and SID labels fall back when
  unresolved. The pinned amd64 ZIP extracts only `gh.exe`. The arm64 ZIP under
  the amd64 name is refused before extraction. A missing ZIP names its source
  and the next step. The bounded runner returns output and exit codes and
  stops at its timeout. The version floor accepts 2.102.0 and later only.
- `check-windows-client-package.mjs` gains offline cases under its existing
  publisher-policy check:
  - a missing pinned ZIP, wrong ZIP bytes, and an older or unstartable PATH
    `gh` giving way to the pinned copy;
  - an explicit `SYNVEDA_GH` used even when older, and an absent one refused.
  Its verifier fixture now answers `--version`. `make check-docs`,
  `check-backlog`, `check-adr-status` and `scripts/client-package.test.mjs`
  pass.
- PR CI run `40839584717` ran `check-windows-client-package.mjs` under Windows
  PowerShell 5.1 on hosted x64 and arm64. Both passed all 12 exact-archive
  checks, including the new verifier cases, with real ACLs. Its one failure,
  the cnpg-packaged Helm outage drill (`worker did not report readiness
  withdrawal`), touches no installer code; the same step had failed on `main`.
  Review then found that a PATH `gh` that cannot start stopped the install;
  it now gives way to the pinned copy, with a case for it.
- Not run: execution of the pinned Windows `gh.exe`, a real proxy or mirror,
  and the user's host. The user's refused folder and account are still
  unknown.

Next steps:
1. Run the one-line install on a Windows host with no `gh`, which exercises the
   pinned copy end to end. Confirm that `%LOCALAPPDATA%\GitHub CLI` and
   `%APPDATA%\GitHub CLI` were not created. Then reproduce the user's refusal
   to name the folder and account.
2. The remote-mirror refusal case now resolves `mirror.example` before
   refusing. A resolver that stalls instead of answering NXDOMAIN would reach
   the case's 120-second spawn bound rather than the refusal.

### Windows login browser launch (2026-10-30)

On Windows, `synveda login` opened a login page that would not load unless the
printed URL was pasted by hand. The CLI launched the browser with
`cmd /C start "" <url>`. `cmd` ended the command at the `&` before `cli_state`,
so the browser received the URL without the CLI state. Under ADR-0117
amendment 5, Windows now hands the URL to `ShellExecute` on a dedicated
COM-initialised thread, with no command interpreter in between. This uses
`winsafe`'s `shell` feature. macOS `open` and Linux `xdg-open` are unchanged.

Evidence (2026-10-30):
- The CLI's Windows-only launch code passes strict Clippy against `winsafe`
  0.0.29 for `x86_64-pc-windows-msvc` and `aarch64-pc-windows-msvc`. A
  deliberately wrong constant fails, so the check is real.
- The full CLI cross-check stops at `blake3`'s C build, so whole-crate Windows
  compilation is left to the Windows CLI jobs.
- `make check-deps` and `cargo deny` pass, and `Cargo.lock` is unchanged.

Not run: no browser has opened the URL through this path on a Windows host. A
login from the pull request's Windows client archive must land on the login
page with `cli_state` intact before this counts as qualified.

### Windows arm64 package-check bound (2026-10-30)

On hosted Windows 11 arm64, the exact-archive check runs in one of two modes on
the same runner image (`win11-vs2026-arm64` 20261025.196). From 2026-09-30 to
2026-10-24, every sampled run took 1,060–1,200 s against its 1,200 s bound.
Since 2026-10-25, some runs finish in about 160 s. In a slow run a repeat
install took 30.4 s against 7.7 s, so each PowerShell install pays about 22 s
more. The storage check, which also launches PowerShell, takes 208 s in both
modes. The cause is not identified. After the managed-installer cases merged,
a slow run on `main` exceeded the bound.

The bound is now 30 minutes. Each passed check prints its elapsed time and
the count and time of its PowerShell launches, so the next slow run shows
where the time goes.

Not run: a slow-mode runner with this change, and any Windows host.

Next steps:
1. From a slow run's per-check lines, find what each install launch waits on,
   then remove it or record it as a runner property.

### Small-team policy pack decision (2026-11-01)

The owner decided that `regulated-strict` stays the default pack and that
first-run onboarding explains the three packs and lets the first administrator
choose `standard` for a small team.

Recording the decision exposed a constraint. The tenant's default pack is the
`policy_pack` of the Configuration bound at the tenant root; with no binding
the PDP falls back to `regulated-strict`. Under that pack a Configuration
change needs two administrators other than the author plus a separate effect
actor (`crates/synveda-policy/src/approvals.rs`). A tenant with fewer than four
distinct people (an author, two other administrators approving and a separate
person applying) therefore cannot leave the default through the governed path.
The v0.4.5 probe's sample stalled on exactly this.

The choice must be made before the tenant root is bound, not later through
review, and it must not become an unaudited write. The operator's audited
break-glass `policy pack apply` stores pack source; it does not select the
tenant-root binding.

[ADR-0162](../adr/adr-0162-adopt-the-first-profile-at-the-tenant-root.md)
(Accepted 2026-11-01) found that a narrow no-approval rule for the first canonical profile
already exists (ADR-0100 decision 2), but onboarding spends it at the new
workspace. The tenant root stays unbound, so the root and every later
Configuration change still use `regulated-strict`. The ADR adopts the profile
at the tenant root and keeps the no-approval rule open until the root is bound.

Owner answers on 2026-11-01:
1. Onboarding offers all three canonical templates. Under `standard`, a later
   Configuration change needs an administrator other than its author, so a
   team with one administrator cannot change Configuration until it has two;
   onboarding says so before the choice.
2. The choice does not disappear when other people join. It stays available
   to any root administrator until a template is bound at the root. Skipping
   the step leaves the tenant on the `regulated-strict` fail-safe with the
   choice still open; binding `enterprise` closes it.

Implemented on source (2026-11-01): the gateway adopts only at the tenant root
and keeps the choice open until the root is bound; `/v1/me` reports
`onboarding.profile`; the console offers the three templates as onboarding's
first step and later on Home and Advanced ▸ Configuration; `synveda demo` and
the retry-review fixture adopt at the root while the choice is open. Gateway
acceptance covers root adoption and its audit, a workspace profile following
the live matrix without closing the choice, edited documents and the
concurrent race.

Evidence on merged source (2026-11-02, macOS arm64, OrbStack, Docker Engine
29.8.2):
- `make compose-acceptance` on a fresh tenant passed: the Northstar
  retry-review seed and verify, six service restarts and the browser login. The
  database held one root binding of the fixture's team Configuration, and its
  audit records the adoption with `initial_profile_adoption`, template `team`,
  pack `standard` and the tenant root as target.
- An ad hoc browser script, not retained, drove the console on another fresh
  tenant through the acceptance fixture's Keycloak login. All 17 checks passed:
  - the console lands on the profile step as step 1 of 7, with `enterprise`
    preselected and its warning shown;
  - choosing `team` hides the warning and advances to the workspace step;
  - `/v1/me` then reports `chosen`, `team` and `standard`;
  - Advanced ▸ Configuration states the organisation's profile and offers no
    further choice;
  - the database has the root binding, and audit marks the initial adoption.
- Not run: the console choice of `team` followed by the sample, and the
  sample's review through to the Skill and context path.

Correction to the next step recorded above: no two-person tenant can reach the
Skill path. Under every pack, the floor requires two approvers other than the
author for a Skill version, one of them a reviewer
(`crates/synveda-types/src/approval.rs`), and pack rules merge as maxima.
Under `standard`, a Configuration change needs two people; a Skill needs three.
The sample's four demo accounts satisfy both.

### v0.4.8 release preparation (2026-11-03)

No owner authorization for v0.4.8 is recorded yet. This preparation carries
everything merged after v0.4.7 (`42308fd6`) through `cbcb8525`:
- ADR-0162: the first profile at the tenant root;
- ADR-0156: the quiesced upgrade, the migrator's writer drain and lock bounds,
  and the Compose `upgrade` action;
- ADR-0157: tenant suspension, sealed archive and fresh-storage restore, and
  erasure under interim fixture rules;
- ADR-0130 amendment 1: self session inventory and token revocation;
- ADR-0158: Capture backoff, provider slots and manual retry;
- ADR-0159: request admission, enforced by default, and tenant usage budgets;
- ADR-0160: stable dense plans and the capacity guide;
- ADR-0085 amendment 1: repository skill import from Git;
- ADR-0151 amendments 1 and 2: the Procedure improvement scan;
- ADR-0132 amendment 1 and ADR-0117 amendment 5: the managed Windows
  installer and the Windows browser launch, both still unrun on Windows;
- the browser-acceptance seccomp profile for Docker Engine 29.8, the
  tool-registry query-parameter contract fix and the RUSTSEC-2026-0387
  exception.

The coordinated version moves to 0.4.8 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts were regenerated; the new
OpenAPI SHA-256 is
`704643047340814710eaa03f186db22d81a2d9691304addbb8bad993678254cf`, and the
SDK selects 15 operations and 60 schemas (58 at v0.4.7). Schema epoch 3 is
unchanged; the required head moves from `0012` to `0018`.

The release notes state the upgrade as a planned maintenance interruption,
as the owner decided on 2026-11-01. They give the v0.4.6 → v0.4.7 drill's
378-second writer outage and the guide's proposed 15-minute window. The
window's maximum is still the owner's to set. The upgrade guide's table now
names v0.4.7 → v0.4.8 on both lineages. Its evidence is source tests only.
The Docker guide's packaged upgrade section says the same.

Next steps:
1. The owner authorizes v0.4.8 and, if they choose, sets the maintenance
   window's maximum for its notes.
2. Exact-source main-push CI.
3. The nonpublishing `workflow_dispatch` release drill.
4. Tag `v0.4.8` after review; the owner then approves the protected `release`
   environment.
5. After publication: flip the installation markers, name v0.4.8 in the
   guides and write the retained evidence record.
6. Then:
   - rerun the published sample on a `standard` root with the four demo
     accounts through to the Skill and context path;
   - rerun the v0.4.7 → v0.4.8 upgrade drill with the published launcher;
   - run the Windows installer and browser sign-in on a Windows host.

### v0.4.6 and v0.4.7 release records (2026-11-03)

The [v0.4.6](../../demos/evidence/ops12-046-controlled-release.json) and
[v0.4.7](../../demos/evidence/ops12-047-controlled-release.json) records follow
the v0.4.5 record's shape. They add each run's attempt count and any failed
earlier attempt, the signing run, and runs on the same source that are not
release gates.

Evidence (2026-11-03, macOS arm64, gh 2.100.0), for each release:
- All 55 public files were downloaded and matched GitHub's asset digests and
  sizes. All 53 payloads matched `SHA256SUMS`, which has no duplicate names.
- `gh attestation verify` passed for `SHA256SUMS` with its Sigstore bundle.
  It checked the repository, the release workflow, the exact tag and source,
  the GitHub Actions issuer and `--deny-self-hosted-runners`. The predicate is
  SLSA provenance v1.
- The tag's own `scripts/check-release-assets.mjs`, run from a worktree at
  the tag, passed the 53 assets as qualified. The signed `SHA256SUMS` bytes
  were unchanged afterwards.
- The chart is byte-identical to the same-source drill's `bundles` artifact.
  The console and plugin archives have identical file contents, but their
  bytes differ by entry timestamps, so those two archives are not
  reproducible byte for byte.
- All six client reports name the exact source with a clean tree, and their
  archive hashes match the inventory.
- Both architectures' reports passed:
  - Docker: 7 checks;
  - consumer: 20 checks;
  - Kubernetes: the four ownership modes;
  - anonymous Docker Hub and GHCR pulls.

Reruns that the earlier checkpoints did not record:
- The v0.4.6 drill succeeded on attempt 2 after attempt 1 failed at Node setup
  in the darwin-x86_64 CLI job. Attempt 3 re-evaluated only the skipped
  publisher job.
- The v0.4.7 tagged run failed on attempt 1 at the arm64 image copy and passed
  on attempt 2, which signed the inventory.
- A scheduled Extended Tests run on the v0.4.6 source failed its
  real-embedding retrieval job. It is not a release gate.

The records claim no setup time, platform support or readiness. They keep
these as pending:
- native vendor use from the client archives;
- the native Codex and Copilot adapter install, for v0.4.7;
- a live Windows run from the published v0.4.6 ZIP.

### v0.4.8 publication (2026-11-04)

[v0.4.8](https://github.com/synveda/synveda/releases/tag/v0.4.8) was published
on 2026-11-04 from exact source `5715df5f65789f66ba8010ad7a8b549673542e24`
(the #132 merge). After the preparation base `cbcb8525`, only #134 (a CI disk
step) and #133 (the v0.4.6 and v0.4.7 records) merged before it; neither
changes product code. The owner authorized the tag on 2026-11-03 and approved
the protected `release` environment for the image copy, asset assembly and
publication. No maximum maintenance window was set, so the notes give only the
proposed 15 minutes.

Runs on the exact source:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/41712273987):
  29 jobs, none skipped, passing on attempt 2. Attempt 1 failed
  `conservative_required_fact_matrix_preserves_exact_task_evidence` in the
  PostgreSQL 16 job (`crates/synveda-gateway/tests/context_runs.rs:1991`).
  Rerunning the failed jobs on the same commit passed. The test renders the
  off and conservative previews at different instants, and each header
  embeds `Utc::now()`. A local probe found that header is 42 o200k_base
  tokens, or 41 when the sub-second digits end in `000` (about 0.1% of
  instants), so the off preview can come out one token shorter. That is the
  suspected cause; the test does not print the failing case's counts.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/41712409910):
  15 jobs on attempt 1, with only the publisher skipped.
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/41733794308):
  16 jobs on attempt 1.

Evidence (2026-11-04, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded and matched GitHub's asset digests and
  sizes. All 53 payloads matched `SHA256SUMS`, which has no duplicate names.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1.
- The tag's own `scripts/check-release-assets.mjs`, run from a worktree at
  the tag, passed the 53 assets as qualified. The signed `SHA256SUMS` bytes
  were unchanged afterwards.
- The chart is byte-identical to the drill's `bundles` artifact. As before,
  the console and plugin archives have identical file contents but different
  archive bytes.
- All six client reports name the exact source with a clean tree, and their
  archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks), consumer (20
  checks), the four Kubernetes ownership modes, and anonymous Docker Hub and
  GHCR pulls. Both PostgreSQL images, bundled and CloudNativePG, are 17.11.
- The README and Helm download blocks, run unchanged in new empty
  directories, verified the publisher and checksums and extracted the bundle
  and chart. The Docker guide's block is byte-identical to README's.

The [retained record](../../demos/evidence/ops12-048-controlled-release.json)
follows the v0.4.7 record's shape. It adds the CI rerun with its suspected
cause and the number of `release` approvals.

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Docker, consumer and Helm guides,
`deploy/README.md`, the client and agent guides, the roadmap and the site name
v0.4.8 as the current release, and the download blocks pin
`RELEASE_VERSION=0.4.8` with source `5715df5f`. The deployment contract gives
v0.4.8 its own published tier: it admits PostgreSQL 14–18, its exact source
passed the 14–18 acceptance in hosted CI, and its artifacts were tested only
on 17. The Helm operations guide, the client guide and the readiness
assessment now attribute Capture retries, request admission and the upgrade
command to v0.4.8 instead of to source after v0.4.7.

Next steps:
1. Rerun the published sample on a `standard` root with the four demo
   accounts through to the Skill and context path.
2. Rerun the v0.4.7 → v0.4.8 upgrade drill with the published bundles.
3. Run the Windows installer and browser sign-in on a Windows host.
4. Make the context-run comparison independent of the header timestamp, and
   free runner disk before `docker.yml`'s main-push image builds: the #134
   merge run ran out of space in `Docker / amd64 — Docker and Helm`.
5. The native Codex and Copilot adapter install from the published client
   archives, and the three unfamiliar engineers' guide-only trials.

### Published v0.4.8 sample rerun (2026-11-04)

This closes the first next step above. On a fresh installation of the
published v0.4.8 bundle, Team was chosen in the console at the organisation
root, then the sample ran through learning review, Context, the Skill's
install and binding reviews and session availability, using only the four
demo accounts. The 2026-11-01 checkpoint listed this console-first route as
not run.

The run was agent-driven on macOS arm64 with OrbStack (Docker Engine 29.8.2,
Compose 5.5.0). The guide's download block, run in a new empty directory,
verified the publisher and checksum; the archive hash matches the
[v0.4.8 record](../../demos/evidence/ops12-048-controlled-release.json). The
guide's `./synveda-compose` launcher always uses the fixed
`synveda-evaluation` project, which already holds retained volumes on this
host, so the run used the bundle's plain-Compose route (`CONSUMER.md`) with a
new `synveda-local-acceptance-v048-sample-68b1d18c` project and left those
volumes untouched. An ad hoc Playwright script, not retained, drove the
console inside the release's browser image, one headless browser per
identity, clicking the controls the guide names. Passwords stayed in the
container's secret mount.

Results:
- The first `up` took 274 seconds and all seven long-running services were
  healthy, running the bundle's pinned digests.
- Getting started opened on the profile step with the root `open` on
  `regulated-strict`. Choosing Team made `/v1/me` report `chosen`, `team`
  and `standard`.
- The sample exited 0 with `Fictional Northstar sample: learning_pending`;
  no Configuration review was needed.
- The learning banner named change `01a1a81d-fcf9`. Opened directly by
  `synveda-demo-member`, it needed that one curator; the member approved and
  applied it.
- Context for "How should a client retry an ingestion request?" selected the
  baseline revision and the approved one: 388 estimated tokens, a redacted
  trace and *Degraded retrieval: embedder*, as the guide says. The approved
  revision shows its text and its session-event origin.
- The Skill install (`01a1a81d-fab1`) needed a reviewer and an administrator,
  two distinct approvers, author excluded. The member approved as reviewer
  and administrator; `synveda-demo-approver` approved and applied.
- **Bind and follow current** at Project · Ingestion API opened a second
  change (`01a1a820-89f5`) with the same requirement, approved and applied the
  same way. Skills then reported "1 Skill resolves to an exact version", and
  a context request rose to 502 tokens. Its preview ends with *Skills
  available* listing `ingestion-retry-review`.
- `synveda-demo-viewer` can read the applied binding review but is offered no
  Approve or Apply control.
- The audit chain verified at 202 events. After an ordinary `down` and `up`
  (208 seconds) the three volumes kept their creation times, and the profile,
  the three applied changes, the Skill's resolution and the preview were
  unchanged; the chain verified at 243 events.

Findings:
- `deploy/compose/PREBUILT.md` said to create the binding through Skills
  without saying it is a second governed change. Its walkthrough now gives
  both Skill reviews as steps 5 and 6.
- Recent context lists every run as "0 tokens · 0 selections".
  `GET /v1/context-runs` blanks those counts in listings by design
  (`ContextRunView::for_listing`), and the console renders the blanks as
  values.
- A run that advertised a Skill later reports "Some context detail is
  unavailable under current policy" and hides its token count and Skills. The
  gateway withholds that authored detail by design, because a Skill
  advertisement cannot be re-authorised from the run row; the message blames
  policy instead.

The [retained record](../../demos/evidence/ops12-048-sample-rerun.json) keeps
the change IDs, matrices, run identifiers, audit heads and timings. #136 made
the context-run comparison independent of the header timestamp and freed
runner disk before the image builds; the main-push
[CI run](https://github.com/synveda/synveda/actions/runs/41883915519) at
`fb3cd753` passed all 29 jobs, both Docker jobs included. That closes the
fourth next step above.

Next steps:
1. Rerun the v0.4.7 → v0.4.8 upgrade drill with the published bundles.
2. Run the Windows installer and browser sign-in on a Windows host.
3. Make the console's Recent context stop showing withheld counts as zeros,
   and word the Skill-run detail notice by its cause.
4. The native Codex and Copilot adapter install from the published client
   archives, and the three unfamiliar engineers' guide-only trials.

### Published v0.4.7 to v0.4.8 upgrade drill (2026-11-05)

The published v0.4.7 → v0.4.8 pair was drilled with both releases' own
bundles, images and launchers. It ran on one empty Linux arm64 Docker engine
inside a container on this macOS host, which keeps the host's own
`synveda-evaluation` volumes out of reach. The
[OPS-6 checkpoint](OPS-6.md#published-v047-to-v048-pair-2026-11-05) gives the
results:

- the lock-bound and writer-drain refusals, and the resume after them;
- v0.4.7's refusals of `0018`;
- the stamp-only repair;
- a restore with the v0.4.7 bundle;
- a clean 230-second run whose bracketing snapshots matched apart from the
  ledger and the marker.

The [retained record](../../demos/evidence/ops12-048-upgrade-drill.json) holds
the detail. The v0.4.7 installation was fresh, so only the portable lineage
was drilled. That closes the first next step above.

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Make the console's Recent context stop showing withheld counts as zeros,
   and word the Skill-run detail notice by its cause.
3. The native Codex and Copilot adapter install from the published client
   archives, and the three unfamiliar engineers' guide-only trials.
4. Drill the published-lineage pair, a v0.4.7 upgraded from v0.4.6, under
   OPS-6.

### Context run listing and withheld-detail notice (2026-11-05)

The two console findings from the v0.4.8 sample rerun are fixed in source:

- **Recent context** no longer prints a run's tokens and selections. The
  listing never carries them, so each row now gives its time, status and trace
  retention mode, and the list says to open a run for its size and selections.
- A run read now names why detail is withheld. Current policy and changed
  sources keep their wording. A run that delivered context packs or Skills
  says that their delivery decisions cannot be rechecked from the retained
  trace, without naming the pack, Skill or a count.
- The run detail gains `delivery_withheld`. When it is true, the console shows
  the rendered body, token use, rendered entries, host allowance and hash as
  withheld, not as zeros or a trace-mode gap, and `synveda context inspect`
  prints the size and host allowance as withheld. The read audit event records
  it, and its `policy_exclusion` flag now reflects policy filtering only.

The OpenAPI document, console client and SDK contract digest were regenerated;
the SDK's operations and schemas are unchanged. This ships in the next release,
not in v0.4.8. That closes the second next step above.

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. The native Codex and Copilot adapter install from the published client
   archives, and the three unfamiliar engineers' guide-only trials.
3. Drill the published-lineage pair, a v0.4.7 upgraded from v0.4.6, under
   OPS-6.

### Published client with native Codex and Copilot (2026-11-07)

The published v0.4.8 client was installed with the guide's one-line installer
(11 seconds, publisher verified), signed in through the gateway's PKCE flow and
bound to the sample's Ingestion API project. Native Codex CLI 0.152.0 and
GitHub Copilot CLI 1.0.83 were then connected with `synveda adapter install`
and driven through their own trust prompts against the published v0.4.8 Docker
evaluation server. Only macOS arm64 was run. The
[run record](../../demos/evidence/ops12-048-agent-install.json) and the
[Codex](../integrations/codex-evidence.md#published-v048-client-2026-11-07)
and [Copilot](../integrations/copilot-cli-evidence.md#published-v048-client-2026-11-07)
records give the results.

- **Codex install defect.** `synveda adapter install --client codex` fails with
  `` `hooks` must be an object `` when `.codex/hooks.json` does not exist,
  which includes every reinstall after an uninstall. Indexing the missing
  `hooks` key inserted `null`. The command now reads the key without inserting
  it, and new unit and fake-vendor tests cover an absent, empty or hook-less
  file and the uninstall-then-install path. Both tests fail without the fix.
  The agent guide gives v0.4.8 users the `{"hooks": {}}` workaround.
- **Codex live.** With the file present, the four hooks were trusted one by one
  (six vendor-plugin hooks were left alone). Context, MCP `recall`, resume of
  the same Synveda Session and delivery of nine message events passed on
  `gpt-5.6-luna`. Codex 0.152.0 no longer offers `gpt-5.5` to ChatGPT sign-ins.
  With this model, Codex records MCP calls as `custom_tool_call`, which the
  reader skips without a diagnostic, so no tool events were recorded.
- **Copilot live.** Install, repeat, uninstall and reinstall passed. Context, an
  approved `recall` and delivery of eight events, including the tool calls,
  passed on `gpt-6-luna`. A conversation started after the sign-in expired
  opened no Synveda run; `synveda session flush` cannot deliver its events.
- **Spend.** Four Codex turns on a ChatGPT plan, and 0.51 Copilot AI credits
  under a 30-credit cap.

`docs/CLIENT_SUPPORT.md` and the console's client list were regenerated from
the registry. Not run: Linux and Windows, compaction, outage recovery, Capture
and explicit end from the published client, and the three unfamiliar
engineers' guide-only trials, which need people. That closes the macOS half of
the Codex and Copilot part of the second next step above.

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Translate Codex `custom_tool_call` records, or hold them with a diagnostic.
3. Repeat the native Codex and Copilot run on Linux and Windows, and run the
   three unfamiliar engineers' guide-only trials.
4. Drill the published-lineage pair, a v0.4.7 upgraded from v0.4.6, under
   OPS-6.

### Published-lineage upgrade drill (2026-11-07)

A fresh published v0.4.6 installation was taken to v0.4.7 with only the
commands both bundles ship, then to v0.4.8 with the v0.4.8 `upgrade` command,
using each release's own bundle, images and launcher. It ran on one empty
Linux arm64 Docker engine inside a container on this macOS host, so the host's
own `synveda-evaluation` volumes stayed out of reach. The
[OPS-6 checkpoint](OPS-6.md#published-lineage-v046-to-v047-to-v048-2026-11-07)
gives the results:

- the published-commands route from v0.4.6, with its writer-restart window
  measured;
- a clean v0.4.8 upgrade on the legacy 0.8.6 vector catalogue;
- v0.4.7's refusals of `0018` and the stamp-only repair;
- the DBA's `ALTER EXTENSION vector UPDATE TO '0.8.7'`;
- a restore with the v0.4.7 bundle, which recreated the catalogue at 0.8.7;
- a second upgrade whose lock-bound and writer-drain refusals resumed to
  complete.

The [retained record](../../demos/evidence/ops6-published-lineage-drill.json)
holds the detail. The upgrade guide, the install and prebuilt-bundle guides,
the readiness assessment and the status page now say both lineages were
drilled. That closes the fourth next step above. The Windows host run was
skipped on this macOS host.

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Translate Codex `custom_tool_call` records, or hold them with a diagnostic.
3. Repeat the native Codex and Copilot run on Linux and Windows, and run the
   three unfamiliar engineers' guide-only trials.

### v0.4.9 release preparation (2026-11-13)

The owner authorized v0.4.9 on 2026-11-13 to publish progressive context
disclosure. This preparation carries everything merged after v0.4.8
(`5715df5f`) through `0d948d39`:
- ADR-0163: progressive context disclosure, migration `0019`, summary-depth
  recall and the Knowledge admission scan;
- the context-run withheld-detail notice and `delivery_withheld`;
- the Codex adapter install fix for a missing `.codex/hooks.json`;
- the Apple Silicon client build on macOS 15 runners;
- the rmcp and rustix upgrades for RUSTSEC-2026-0457, 0461, 0462 and 0486;
- the pgvector 0.8.6 fixture repin, which changes no release image.

The coordinated version moves to 0.4.9 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts were regenerated; the new
OpenAPI SHA-256 is
`cf0906f0ba6a3da85d67dd6b421ab5d4d81ded3dc0cf454612aab426b6d7ae24`, and the
SDK selects 16 operations and 64 schemas. The SDK guide's compatibility line
still gave v0.4.8's 15 operations and 60 schemas; it now matches. Schema
epoch 3 is unchanged; the required head moves from `0018` to `0019`.

The release notes state the upgrade as a planned maintenance interruption
from v0.4.8 only. They list the summary-default recall and the Knowledge
admission scan as behaviour changes, and give the 10-question LongMemEval
comparison with its limits. The upgrade guide's table adds v0.4.8 → v0.4.9
on both lineages; its evidence is source tests only. The Docker guide's
packaged upgrade section says the same. Keycloak's inputs are unchanged from
v0.4.7.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.9`; the owner then approves the protected `release` environment.
4. After publication: flip the installation markers, name v0.4.9 in the
   guides and write the retained evidence record.
5. Then:
   - drill the v0.4.8 → v0.4.9 upgrade with the published launcher;
   - run the Windows installer and browser sign-in on a Windows host.

### v0.4.9 blocker: the launcher lock on uutils hosts (2026-11-13)

Exact-source main CI on `de44be8f` failed in the deployment check's test
"concurrent database fixtures reserve and clean only their own disjoint
networks". It had failed the same way on `362db98d` and on PR #152's first
attempt, which passed when rerun. The nonpublishing drill (run 43401193154)
failed in amd64 qualification: two concurrent `prepare` commands must give one
0 and otherwise 0 or 75, and they did not.

Both have one cause. GitHub's `ubuntu-latest` is now Ubuntu 26.04 (images
20261028.624 and 20261103.629), whose coreutils are uutils 0.10.0. Its `mkdir`
can report success to the loser of a creation race. In an `ubuntu:26.04`
container, 95 of 300 six-way races had more than one winner; with GNU
coreutils 9.4 on `ubuntu:24.04`, none of 300 did. The test's fake Docker
daemon and the evaluation launcher's operation lock both relied on `mkdir`.
With the launcher's exact lock code, 46 of 100 two-way races on 26.04 let
both commands in, and the second then exited 1 when its cleanup `rmdir` found
the lock already gone. That is the code the drill refused. The arm64 drill job
runs on `ubuntu-24.04-arm`, which has GNU coreutils.

The fix:
- The launcher takes `state/.evaluation-operation` with the shell's exclusive
  create (`set -C`), writes its process ID there and removes the file on exit.
  An earlier release's lock directory at that path is still refused, so a
  v0.4.9 command waits out a v0.4.8 command that holds it. On a uutils host,
  two v0.4.8 commands can both pass their lock, and the first to finish
  removes the directory while the second still runs; every v0.4.8 command
  must therefore finish before the upgrade starts. On 26.04, all 200 two-way
  races of the new lock gave one 0 and one 75.
- A new launcher test installs a `mkdir` that always reports success and
  requires the lock to hold. It fails against the previous launcher.
- The test's fake daemon uses the same primitive. On 26.04 it failed 2 of 120
  runs before the change and none of 240 after.
- The drill's concurrency check now reports the exit codes it saw.

The Compose project lock (an `ln` of a claim file) and Node's `mkdirSync` do
not depend on coreutils' `mkdir` result; `ln` had no double winner in 300
races on 26.04. v0.4.0 to v0.4.8 keep the launcher defect on uutils hosts, and
the v0.4.9 release notes say so.

Next steps: merge the fix, then repeat exact-source main CI and the drill on
that merge commit. The tag moves to that commit; `de44be8f` is not tagged.

### v0.4.9 publication (2026-11-14)

[v0.4.9](https://github.com/synveda/synveda/releases/tag/v0.4.9) was published
on 2026-11-14 from exact source `4f692bda0e9f4a347ee05ba812b8a9c8d60aeeaa`
(the #153 merge). The owner authorized the tag on `4f692bda` after the
launcher lock blocker above and approved the protected `release` environment
three times: for the image copy, asset assembly and publication. No maximum
maintenance window was set, so the notes give only the proposed 15 minutes.

Runs on the exact source:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/43460987560):
  29 jobs, none skipped, passing on attempt 3. Attempts 1 and 2 failed only
  because `CLI / darwin-arm64` was never given a runner. GitHub's annotation
  reads "The job was not acquired by Runner of type hosted even after multiple
  attempts", beside its macOS arm64 capacity notice. Every PostgreSQL 14–18
  job passed on attempt 1.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/43461003766):
  15 jobs with only the publisher skipped, passing on attempt 3 for the same
  reason. Its amd64 Docker and Helm job, which failed on `de44be8f`, passed on
  attempt 1 on Ubuntu 26.04 (runner image 20261111.196).
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/43490037334):
  16 jobs on attempt 1.
- A scheduled [Extended Tests run](https://github.com/synveda/synveda/actions/runs/43582924323)
  failed its Semantic retrieval quality gate: `qa_scope_principal` 0.8 (floor
  0.98), `qa_selection_rate` 0.923 (floor 0.98) and `retrieval_precision` 0.75
  (floor 0.77). The [2026-11-11 run](https://github.com/synveda/synveda/actions/runs/43004448142)
  on `e4d6891d` failed with the same three values, and the runs on `a8053e72`
  and `de44be8f` passed. `4f692bda` differs from `de44be8f` only in the
  launcher lock, two tests, the drill's message and documentation. Extended
  Tests is not a release gate. The cause is not investigated.

Evidence (2026-11-14, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded and matched GitHub's asset digests and
  sizes. All 53 payloads matched `SHA256SUMS`, which has no duplicate names.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1, on a GitHub-hosted runner.
- The tag's own `scripts/check-release-assets.mjs`, run from a worktree at
  the tag, passed the 53 assets as qualified. The signed `SHA256SUMS` bytes
  were unchanged afterwards.
- The chart is byte-identical to the drill's `bundles` artifact. As before,
  the console and plugin archives have identical file contents but different
  archive bytes.
- All six client reports name the exact source with a clean tree, and their
  archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks), consumer (20
  checks), the four Kubernetes ownership modes, and anonymous Docker Hub and
  GHCR pulls. Both PostgreSQL images, bundled and CloudNativePG, are 17.11.
- The README and Helm download blocks, run unchanged in new empty
  directories, verified the publisher and checksums and extracted the bundle
  and chart. The Docker guide's block is byte-identical to README's.

The [retained record](../../demos/evidence/ops12-049-controlled-release.json)
follows the v0.4.8 record's shape. It adds the superseded `de44be8f`
candidate with its failed runs and cause, the cancelled `darwin-arm64`
attempts, and the Extended Tests failure.

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Docker, consumer and Helm guides,
`deploy/README.md`, the client and agent guides, the roadmap and the site name
v0.4.9 as the current release, and the download blocks pin
`RELEASE_VERSION=0.4.9` with source `4f692bda`. The deployment contract gives
v0.4.9 its own published tier, and the agent guide says v0.4.9 fixes the
Codex hook file that 0.4.8 could not create.

Next steps:
1. Drill the v0.4.8 → v0.4.9 upgrade with the published bundles.
2. Find why the Semantic retrieval gate fails with identical values on some
   nights.
3. Run the Windows installer and browser sign-in on a Windows host.
4. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.9, and the three unfamiliar engineers' guide-only trials.

### Semantic retrieval gate failures explained (2026-11-16)

The nightly Semantic retrieval gate did not fail on ranking. It failed on the
nights when one of its two semantic questions lost its query embedding.

Evidence from the reports of all seven failed nights from 2026-10-18 to
2026-11-14 and six passing nights:
- **Every failure has the same cause.** In each one, a semantic paraphrase
  (`semantic-personal-formatting` six times, `semantic-personal-tooling` once)
  is marked `embedder` degraded and selects nothing. Keyword search cannot
  find a paraphrase that shares no content word with its answer. No passing
  night had a degraded semantic question.
- **The code did not change between pass and fail.** `e9d93a30` passed on
  2026-10-19, failed on 10-20 and passed on 10-21. `3ebabb66` passed on 10-26
  and failed on 10-27.
- **Degradation is common and mostly hidden.** It hit 22 of 117 task probes
  across the 13 nights. Lexical questions still passed because keyword search
  finds their answers. The 2026-11-16 run on `e424f101` passed with 2 of 9
  probes degraded.
- **Degraded probes were faster,** 303 ms on average against 520 ms. That fits
  the dense leg being skipped.
- **The deadline is the only silent path TEI can reach.** The gateway logs a
  warning when the embedding call fails, and none of the 13 gateway logs has
  one. Two other paths return without a log, and neither fits:
  - `semantic_embedder_invalid_response` needs a wrong vector count or an
    empty vector. The TEI client already rejects both as a logged failure.
  - `semantic_dimension_not_indexed` needs a vector that is not 1,024 wide.
    The pinned BGE-M3 model fixes the width, not the request, and the same
    model embedded the same probe texts on passing nights.

  That leaves the 100 ms deadline (`SYNVEDA_CONTEXT_EMBED_TIMEOUT_MS`,
  ADR-0026 decision 3). On the nightly,
  TEI runs BGE-M3 on CPU and shares a 4-vCPU runner with PostgreSQL, the
  gateway, the worker and the harness.
- **The failure diagnostic never worked.** The workflow's "What TEI did" step
  printed nothing, because `make eval-retrieval` removes the container on exit
  before that step runs.

Changes:
- **Deadline.** `make eval-retrieval` sets a 2,000 ms query-embedding deadline,
  because this gate measures ranking. The product default is unchanged.
- **Named failure.** In a dense run, a task probe that lost its embedding fails
  with that reason first. `qa_embedder_degraded` counts such probes, and
  `evals/baseline-retrieval.json` bounds it at zero.
- **Gateway warning.** The gateway logs a warning with the deadline when a
  context query embedding times out, as the Knowledge query path already did.
- **TEI log.** The target saves TEI's log beside a CI report before removing
  the container, and the workflow step reads that copy.
- **Signals.** A hangup, interrupt or termination now ends the target with its
  own status, and the exit trap saves the log and removes TEI. The old trap
  removed TEI and let the shell carry on. A signal during the evaluation ended
  in the evaluation's own status, which could be success. Once the trap was set
  before TEI started, a signal during startup also ran the evaluation without
  TEI.

Verification on 2026-11-16, local macOS arm64 with the pinned amd64 TEI image
and the cached BGE-M3 model:
- **1 ms deadline.** `SYNVEDA_CONTEXT_EMBED_TIMEOUT_MS=1 make eval-retrieval`
  reproduced the nightly signature: both semantic paraphrases selected
  nothing. The gate failed first on `qa_embedder_degraded` at 9 against a
  ceiling of 0, and every task probe named the lost embedding. The gateway log
  has the new timeout warning, and `tei.log` was saved beside the report.
- **Default 2,000 ms deadline.** `make eval-retrieval` held the gate with
  `qa_embedder_degraded` at 0, both paraphrases selected, `qa_selection_rate`
  1.0, `retrieval_precision` 0.8 and no timeout warnings. TEI answered 1,351
  requests at 14 ms median and 43 ms p95. This machine is much faster than the
  CI runner, so its latency says nothing about the nightly's.
- **Signals.** The recipe ran with a stand-in for Docker Compose under dash
  (Ubuntu's `/bin/sh`) and macOS `/bin/sh`. A TERM sent to the recipe shell
  while TEI started, and another during the evaluation, each ended `make`
  with 143, removed TEI once, and kept the log. Before the change, both runs
  ended in success, and the first ran the evaluation without TEI. A failed
  health check, a failed evaluation and a clean run each also kept the log and
  removed TEI once.
- Eval unit tests pass 190/190. Strict Clippy, `check-workflows` and
  `check-deploy-convergence` pass.

CI verification on 2026-11-16: Extended Tests was dispatched three times on
the branch. Runs
[43860871362](https://github.com/synveda/synveda/actions/runs/43860871362) and
[43865387489](https://github.com/synveda/synveda/actions/runs/43865387489)
ran on `92d79132`, and
[43868751727](https://github.com/synveda/synveda/actions/runs/43868751727) on
`b2088c5a`.
- **Every job passed in all three runs.** The retrieval gate held with
  `qa_embedder_degraded` at 0, and no gateway log has a timeout warning.
- **Latency stayed well under the ceiling.** `latency_p95_ms` was 374, 495 and
  565 ms. The QA probes took at most 617 ms end to end, embedding included.

TEI's own time per request on the runner. The figures cover all requests,
including the worker's indexing batches:

| Run | Requests | Median | p95 | p99 | Max | Over 100 ms |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1,364 | 33 ms | 115 ms | 265 ms | 598 ms | 7.4% |
| 2 | 1,377 | 42 ms | 223 ms | 486 ms | 1,023 ms | 14.2% |
| 3 | 1,374 | 41 ms | 221 ms | 495 ms | 1,382 ms | 13.4% |

In run 3 the slowest requests fell while the QA items were being indexed,
before any probe ran. Up to 488 ms of a request was queueing behind concurrent
ones. Elsewhere inference, not queueing, takes the time.

Still open:
- **The latency gate.** Scenario probes that used to give up at 100 ms now
  wait for their embedding. The three runs stayed at 565 ms or below against a
  ceiling of 800. If slow embeddings later push the gate over, that breach
  measures slow embeddings, not ranking.
- **Deployments on CPU TEI.** ADR-0026 assumed warm short-query embeddings sit
  far under 100 ms. On the nightly's CPU service, 7–14% of all TEI requests
  took over 100 ms inside TEI alone, and about one context task in five missed
  the gateway's deadline. The owner chose to document the deadline rather than
  raise the default.
  - The [Helm configuration reference](../../deploy/helm/synveda/CONFIGURATION.md#query-embedding-deadline-with-tei-on-cpu)
    explains how a miss shows up and how to measure the rate.
  - The chart's new `gateway.queryEmbeddingTimeoutMs` (1 to 30,000 ms) sets
    the deadline. It is unset by default, so the product default of 100 ms
    stays in force.
  - The gateway refuses to start when `SYNVEDA_CONTEXT_EMBED_TIMEOUT_MS` is
    not a whole number from 1 to 30,000, the chart's bounds. It used to fall
    back to 100 ms without a warning, and accepted any larger value.

### Published v0.4.8 to v0.4.9 upgrade drill (2026-11-18)

The published v0.4.8 → v0.4.9 pair was drilled with both releases' own
bundles, images and launchers, on one empty Linux arm64 Docker engine inside a
container on this macOS host. The
[OPS-6 checkpoint](OPS-6.md#published-v048-to-v049-pair-2026-11-18) gives the
results:

- the lock-bound and writer-drain refusals, and the resume through `0019`;
- v0.4.8's refusals of stamped `0019`;
- a restore with the v0.4.8 bundle;
- a clean 303-second run whose bracketing snapshots matched apart from the
  ledger, the marker and the three constraints `0019` replaces.

It also found gaps that are now
[OPS-6 gates](OPS-6.md#published-v048-to-v049-pair-2026-11-18): the v0.4.8
gateway served an interrupted stamp, a failed realm convergence was not
retried for that Keycloak start and needed `stop` before a rerun, and the
launcher's message after a refusal ignores the ledger.

The [retained record](../../demos/evidence/ops12-049-upgrade-drill.json) holds
the detail. The v0.4.8 installation was fresh, so only the portable lineage
was drilled. That closes the first next step of the
[v0.4.9 publication](#v049-publication-2026-11-14).

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.9, and the three unfamiliar engineers' guide-only trials.
3. The OPS-6 gates above. The interrupted-stamp gate is
   [addressed in source](OPS-6.md#an-interrupted-schema-change-refuses-the-installed-release-2026-11-18),
   and so is the [realm convergence retry](OPS-6.md#a-failed-realm-convergence-is-retried-2026-11-18).
   Both need a release and its drill.

### v0.4.10 release preparation (2026-11-19)

On 2026-11-19 the owner asked for a release that carries the OPS-6 fixes, so
that their drill can run on published bundles. This preparation carries
everything merged after v0.4.9 (`4f692bda`) through `51715dd3`:
- the migrator's open transition before a schema change (ADR-0156
  amendment 1), which every earlier release refuses;
- the Keycloak realm convergence retry, and the final open-realm check
  naming the step that refused it;
- friendlier progressive disclosure: one-line manifest entries,
  `revised_since_offer` on expansion, and manifest requests from the console
  and the Claude Code adapter;
- the gateway's refusal of a query-embedding deadline outside 1 to 30,000 ms,
  and the chart's `gateway.queryEmbeddingTimeoutMs`;
- the worker and gateway signal handlers installed before they bind;
- the zip upgrade for RUSTSEC-2026-0548.

It also fixes the chart's backup procedure, which ships in the chart archive.
Its Keycloak wait selected `app.kubernetes.io/name=keycloakx`. The chart
aliases that subchart as `keycloak`, which names its pods, so the wait matched
nothing and returned at once. The published v0.4.8 → v0.4.9 chart drill on
2026-11-19 found 3 Keycloak connections still open after it.

The coordinated version moves to 0.4.10 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts were regenerated; the new
OpenAPI SHA-256 is
`2d1e5e6c92ca4082af40d41a6dbc7058a13dd54d38013a1ac9b982b563850638`, and the
SDK still selects 16 operations and 64 schemas. Schema epoch 3 and the
required head `0019` are unchanged, so the v0.4.9 → v0.4.10 pair runs no
migration and cannot exercise the open transition. Keycloak stays 26.7.2;
only Synveda's realm convergence scripts in its image change.

The release notes state the upgrade as a planned maintenance interruption
from v0.4.9 only. They list three behaviour changes: the query-embedding
deadline refusal, the removed `resolve` argument, and v0.4.9's saved
manifests no longer replaying. The upgrade guide's table adds
v0.4.9 → v0.4.10 with no drill, and names v0.4.10 where it said "the release
after v0.4.9".

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.10` once both pass. The owner gave that go-ahead on
   2026-11-19, and then approves the protected `release` environment.
4. After publication: flip the installation markers, name v0.4.10 in the
   guides and write the retained evidence record.
5. Then drill v0.4.9 → v0.4.10 with the published launchers, including a
   realm convergence failure under Compose's health check.
6. Drill the open transition on the first published pair that runs a
   migration; v0.4.9 → v0.4.10 runs none.

### v0.4.10 publication (2026-11-19)

[v0.4.10](https://github.com/synveda/synveda/releases/tag/v0.4.10) was published
on 2026-11-19 from exact source `1887deb687e919c0d938e2a9d27d319c10ae174a`
(the #164 merge). The owner authorized the tag once main CI and the drill had
passed, and approved the protected `release` environment three times: for the
image copy, asset assembly and publication. No maximum maintenance window was
set, so the notes give only the proposed 15 minutes.

Runs on the exact source, each passing on attempt 1:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/44506455790): 29
  jobs, none skipped, including every PostgreSQL 14–18 job.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/44506546568): 15
  jobs passed and only the publisher was skipped.
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/44527093105): 16
  jobs.
- A scheduled [Extended Tests run](https://github.com/synveda/synveda/actions/runs/44513706012):
  4 jobs, including Semantic retrieval. It is not a release gate.

Evidence (2026-11-19, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded and matched GitHub's asset digests and
  sizes. All 53 payloads matched `SHA256SUMS`, which has no duplicate names.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1, on a GitHub-hosted runner.
- The tag's own `scripts/check-release-assets.mjs`, run from a worktree at
  the tag, passed the 53 assets as qualified. The signed `SHA256SUMS` bytes
  were unchanged afterwards.
- The chart is byte-identical to the drill's `bundles` artifact. As before,
  the console and plugin archives have identical file contents but different
  archive bytes.
- All six client reports name the exact source with a clean tree, and their
  archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks), consumer (20
  checks), the four Kubernetes ownership modes, and anonymous Docker Hub and
  GHCR pulls. Both PostgreSQL images, bundled and CloudNativePG, are 17.11.
- The README and Helm download blocks, run unchanged in new empty
  directories, verified the publisher and checksums and extracted the bundle
  and chart. The Docker guide's block is byte-identical to README's.

The [retained record](../../demos/evidence/ops12-0410-controlled-release.json)
follows the v0.4.9 record's shape, without a superseded candidate or earlier
attempts. It adds the guide download blocks and a limit saying no published
pair has exercised the open transition.

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Docker, consumer and Helm guides,
`deploy/README.md`, the client and agent guides, the roadmap and the site name
v0.4.10 as the current release, and the download blocks pin
`RELEASE_VERSION=0.4.10` with source `1887deb6`. The deployment contract gives
v0.4.10 its own published tier, and INSTALL says the v0.4.9 → v0.4.10 pair has
not been drilled from the published bundles.

Next steps:
1. Drill v0.4.9 → v0.4.10 with the published launchers, including a realm
   convergence failure under Compose's health check.
2. Drill the open transition on the first published pair that runs a
   migration.
3. Run the Windows installer and browser sign-in on a Windows host.
4. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.10, and the three unfamiliar engineers' guide-only trials.

### Published v0.4.9 to v0.4.10 upgrade drill (2026-11-19)

The published v0.4.9 → v0.4.10 pair was drilled with both releases' own
bundles, images and launchers, on one empty Linux arm64 Docker engine inside a
container on this macOS host. The
[OPS-6 checkpoint](OPS-6.md#published-v049-to-v0410-pair-2026-11-19) gives the
results:

- a clean 340-second run with a 338-second readiness gap, whose bracketing
  snapshots matched apart from the stamp's `updated_at`;
- a realm convergence failure retried within one `upgrade`, and one held
  past the launcher's limit that recovered by rerunning without `stop`;
- two restores with the v0.4.9 bundle.

It confirmed that the launcher's direction after a failure ignores the ledger:
it named a schema change in a pair that runs none.

The [retained record](../../demos/evidence/ops12-0410-upgrade-drill.json) holds the
detail. That closes the first next step of the
[v0.4.10 publication](#v0410-publication-2026-11-19).

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.10, and the three unfamiliar engineers' guide-only trials.
3. The remaining
   [OPS-6 gates](OPS-6.md#published-v049-to-v0410-pair-2026-11-19).

### v0.4.11 release preparation (2026-11-23)

At the owner's request, this preparation carries everything merged after
v0.4.10 (`1887deb6`) through `88650911`:
- business links (MEM-11, ADR-0164): a governed entity class on entity
  Knowledge, governed predicates joining two items, each recall hit's current
  links, and expansion that follows links when
  `context.graph.include_entity_links` is on;
- migrations `0020` and `0021`, identical on both lineages;
- graph expansion that follows a relation only where its step would hold on
  recheck and replay (CPR-38, ADR-0097 amendment 1);
- the url upgrade for RUSTSEC-2026-0592.

It also carries the fix for
[GHSA-vw7m-hcfr-4g9v](https://github.com/synveda/synveda/security/advisories/GHSA-vw7m-hcfr-4g9v)
(CPR-6, ADR-0073 amendment 1), merged from the advisory's private fork after
this preparation. The base layer's personal-scope and sealed-scope rules now
cover what lives in those scopes, a decision that lacks its resource or its
scope is refused, and the tenant-wide grant listing keeps sharing private.

The coordinated version moves to 0.4.11 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts carry the new version and
OpenAPI SHA-256,
`f5771b2d986d9f376ff214068e680cc901f1dd152e26e7cc4aee66dd224309f6`. The SDK
selects 16 operations and 65 schemas, one more than in v0.4.10. Schema
epoch 3 is unchanged and the required head moves from `0019` to `0021`, so
v0.4.10 → v0.4.11 is the first published pair whose migrator opens a
transition, `0019..0021`. Keycloak stays 26.7.2, and its image inputs are
unchanged from v0.4.10.

The release notes state the upgrade as a planned maintenance interruption
from v0.4.10 only, and list its behaviour changes and the advisory. The
upgrade guide's table adds v0.4.10 → v0.4.11 with no drill.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.11` once both pass. The owner gave that go-ahead on
   2026-11-23, and then approves the protected `release` environment.
4. After publication: flip the installation markers, name v0.4.11 in the
   guides and write the retained evidence record.
5. Then drill v0.4.10 → v0.4.11 with the published launchers, including the
   open transition.

### v0.4.11 publication (2026-11-24)

[v0.4.11](https://github.com/synveda/synveda/releases/tag/v0.4.11) was published
on 2026-11-24 from exact source `90e89eb61771ca2c916c657691d6aee141f44158`, the
merge of the
[GHSA-vw7m-hcfr-4g9v](https://github.com/synveda/synveda/security/advisories/GHSA-vw7m-hcfr-4g9v)
fix from the advisory's private fork. The owner gave the go-ahead to tag on
2026-11-23, and the tag followed once main CI and the drill had passed. The
owner approved the protected `release` environment three times: for the image
copy, asset assembly and publication. The advisory was published once the
release was public. No
maximum maintenance window was set, so the notes give only the proposed
15 minutes.

Runs on the exact source, each passing on attempt 1:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/45275077901): 29
  jobs, none skipped, including every PostgreSQL 14–18 job.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/45275144293): 15
  jobs passed and only the publisher was skipped.
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/45299282714): 16
  jobs.

No Extended Tests run has used this commit yet.

Evidence (2026-11-24, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded and matched GitHub's asset digests and
  sizes. All 53 payloads matched `SHA256SUMS`, which has no duplicate names.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1, on a GitHub-hosted runner.
- The tag's own `scripts/check-release-assets.mjs`, run from a worktree at
  the tag, passed the 53 assets as qualified. The signed `SHA256SUMS` bytes
  were unchanged afterwards.
- The chart is byte-identical to the drill's `bundles` artifact. As before,
  the console and plugin archives have identical file contents but different
  archive bytes.
- All six client reports name the exact source with a clean tree, and their
  archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks), consumer (20
  checks), the four Kubernetes ownership modes, and anonymous Docker Hub and
  GHCR pulls. Both PostgreSQL images, bundled and CloudNativePG, are 17.11.
- The README and Helm download blocks, run unchanged in new empty
  directories, verified the publisher and checksums and extracted the bundle
  and chart. The Docker guide's block is byte-identical to README's.

The [retained record](../../demos/evidence/ops12-0411-controlled-release.json)
follows the v0.4.10 record's shape.

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Docker, consumer and Helm guides,
`deploy/README.md`, the client and agent guides, the roadmap and the site name
v0.4.11 as the current release, and the download blocks pin
`RELEASE_VERSION=0.4.11` with source `90e89eb6`. The deployment contract gives
v0.4.11 its own published tier, the upgrade table pins the v0.4.11 source, and
INSTALL says the v0.4.10 → v0.4.11 pair has not been drilled from the
published bundles.

Next steps:
1. Drill v0.4.10 → v0.4.11 with the published launchers, including the open
   transition `0019..0021` and an interrupted schema change.
2. Run the Windows installer and browser sign-in on a Windows host.
3. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.11, and the three unfamiliar engineers' guide-only trials.

### Published v0.4.10 to v0.4.11 upgrade drill (2026-11-25)

The published v0.4.10 → v0.4.11 pair was drilled with both releases' own
bundles, images and launchers, on one empty Linux arm64 Docker engine inside a
container on this macOS host. It is the first published pair whose migrator
opens a transition, `0019..0021`. The
[OPS-6 checkpoint](OPS-6.md#published-v0410-to-v0411-pair-2026-11-25) gives the
results:

- a clean 235-second run with a 233-second readiness gap;
- a writer-drain refusal before the transition opened and lock-bound
  refusals inside it, each resumed by the same command;
- four restores with the v0.4.10 bundle.

It confirmed that the launcher's direction after a refused writer drain is
wrong, and found that v0.4.11's read-only check exits 1 once a migration
inside the transition has committed.

The [retained record](../../demos/evidence/ops12-0411-upgrade-drill.json) holds
the detail. That closes the first next step of the
[v0.4.11 publication](#v0411-publication-2026-11-24).

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.11, and the three unfamiliar engineers' guide-only trials.
3. The remaining
   [OPS-6 gates](OPS-6.md#the-read-only-check-refuses-every-open-transition-2026-11-25).

### v0.4.12 release preparation (2026-11-26)

At the owner's request on 2026-11-26, this preparation carries everything
merged after v0.4.11 (`90e89eb6`) through `79d5e91d`:
- the read-only check that refuses every open transition, and the upgrade
  command running it after a failure in `migrating`
  ([OPS-6 checkpoint](OPS-6.md#the-read-only-check-refuses-every-open-transition-2026-11-25),
  ADR-0156 amendment 2);
- the business-link policy-leak fuzz (MEM-11), which changes only tests;
- the v0.4.11 publication and drill records.

The coordinated version moves to 0.4.12 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts carry the new version and
OpenAPI SHA-256,
`3ee61fb7006b8d2f7dea3111320e5090a230e0f0d31ab2b19b8e6d7f631bae1d`. The SDK
still selects 16 operations and 65 schemas. Schema epoch 3 and the required
head `0021` are unchanged, so v0.4.11 → v0.4.12 runs no migration: no
transition opens and the writer drain does not run. Keycloak stays 26.7.2, and
its image inputs are unchanged from v0.4.10.

The release notes state the upgrade as a planned maintenance interruption
from v0.4.11 only, and list the check's and launcher's behaviour changes. The
upgrade guide's table adds v0.4.11 → v0.4.12 with no drill.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.12` once both pass. The owner gave that go-ahead on
   2026-11-26, and then approves the protected `release` environment.
4. After publication: flip the installation markers, name v0.4.12 in the
   guides and write the retained evidence record.
5. Then drill v0.4.11 → v0.4.12 with the published launchers against the
   remaining
   [OPS-6 gates](OPS-6.md#the-read-only-check-refuses-every-open-transition-2026-11-25).
   It runs no migration, so the published-drill gate stays open.

### v0.4.12 publication (2026-11-26)

[v0.4.12](https://github.com/synveda/synveda/releases/tag/v0.4.12) was published
on 2026-11-26 from exact source `9223f597e08f2bd82a51dea575d5f88854cfc560`, the
merge of the [release preparation](#v0412-release-preparation-2026-11-26). The
tag followed once main CI and the drill had passed. The owner approved the
protected `release` environment three times: for the image copy, asset
assembly and publication. No maximum maintenance window was set, so the notes
give only the proposed 15 minutes.

Runs on the exact source:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/45802976818),
  attempt 1: 29 jobs passed, none skipped, including every PostgreSQL 14–18
  job.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/45803007954),
  attempt 1: 15 jobs passed and only the publisher was skipped.
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/45821967893),
  attempt 1: 15 of 16 jobs passed. `Publish verified release` attested the
  inventory and uploaded all 55 assets to draft `459606032`, then failed
  finding it: the 1,095,531-byte release list exceeded `execFileSync`'s 1 MiB
  buffer (`spawnSync gh ENOBUFS`). The run stays failed.
- [Extended Tests](https://github.com/synveda/synveda/actions/runs/45816121836),
  scheduled, attempt 1: all four jobs passed, including semantic retrieval.

Recovery (2026-11-26), owner-reviewed as for v0.4.3: a guarded script, run
from a clean checkout of `9223f597`, made the
[upload-only recovery checks](../RELEASING.md#owner-setup) against the run's
`verified-release-assets` artifact and draft `459606032`, then set
`draft=false` by ID. The release was published at 15:46:31 UTC. No image,
chart or tag was rebuilt or moved.
[PR #181](https://github.com/synveda/synveda/pull/181), not yet merged, bounds
both lookups for later releases.

Evidence (2026-11-26, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded anonymously. They matched GitHub's asset
  digests and sizes and were byte-identical to the run's
  `verified-release-assets` artifact. All 53 payloads matched `SHA256SUMS`,
  which has no duplicate names.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1, on a GitHub-hosted runner.
- The tag's own `scripts/check-release-assets.mjs` passed the 53 assets as
  qualified. The signed `SHA256SUMS` bytes were unchanged afterwards.
- The chart is byte-identical to the drill's `bundles` and `release-assets`
  artifacts. As before, the console and plugin archives have identical file
  contents; only their entry timestamps differ.
- All six client reports name the exact source with a clean tree, and their
  archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks), consumer (20
  checks), the four Kubernetes ownership modes, and anonymous Docker Hub and
  GHCR pulls. Both PostgreSQL images, bundled and CloudNativePG, are 17.11.
- GitHub lists v0.4.12 as the latest release, and its notes are the tag's
  `scripts/release-notes.md`, rendered.
- The README and Helm download blocks, run unchanged in new empty
  directories, verified the publisher and checksums and extracted the bundle
  and chart. The Docker guide's block is byte-identical to README's.

The [retained record](../../demos/evidence/ops12-0412-controlled-release.json)
follows the v0.4.11 record's shape and adds the publish job's failure and the
draft promotion.

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Docker, consumer and Helm guides,
`deploy/README.md`, the client and agent guides, the roadmap and the site name
v0.4.12 as the current release, and the download blocks pin
`RELEASE_VERSION=0.4.12` with source `9223f597`. The deployment contract gives
v0.4.12 its own published tier, the upgrade table pins the v0.4.12 source, and
INSTALL says the v0.4.11 → v0.4.12 pair has not been drilled from the
published bundles.

Next steps:
1. Drill v0.4.11 → v0.4.12 with the published launchers against the
   remaining
   [OPS-6 gates](OPS-6.md#the-read-only-check-refuses-every-open-transition-2026-11-25).
   It runs no migration, so the published-drill gate stays open.
2. Merge the publish lookup fix (PR #181) before the next tag.
3. Run the Windows installer and browser sign-in on a Windows host.
4. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.12, and the three unfamiliar engineers' guide-only trials.

### Published v0.4.11 to v0.4.12 upgrade drill (2026-11-26)

The published v0.4.11 → v0.4.12 pair was drilled with both releases' own
bundles, images and launchers, on one empty Linux arm64 Docker engine inside a
container on this macOS host. The pair runs no migration. The
[OPS-6 checkpoint](OPS-6.md#published-v0411-to-v0412-pair-2026-11-26) gives the
results:

- a clean 250-second run with a 248-second readiness gap, which changed only
  the stamp's `updated_at`;
- a boundary-lock refusal after which the read-only check passed and the
  launcher directed a rerun, the same refusal over a transition set by hand
  after which the check refused, and the same command then completing;
- one restore with the v0.4.11 bundle.

It found that the launcher's message after a completed upgrade is wrong for
this pair, which runs no migration: v0.4.11's gateway and worker accepted the
upgraded database. Its message after a failure in `migrated` makes the same
claim; that it is wrong too is inferred, because no `migrated` failure was
injected.

The [retained record](../../demos/evidence/ops12-0412-upgrade-drill.json) holds
the detail. That closes the first next step of the
[v0.4.12 publication](#v0412-publication-2026-11-26). Its second closed when
the publish lookup fix, [PR #181](https://github.com/synveda/synveda/pull/181),
merged as `eaa9a013` on 2026-11-26.

Next steps:
1. Run the Windows installer and browser sign-in on a Windows host.
2. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.12, and the three unfamiliar engineers' guide-only trials.
3. The remaining
   [OPS-6 gates](OPS-6.md#the-launcher-states-only-the-direction-2026-11-27).

### v0.4.13 release preparation (2026-12-06)

At the owner's request on 2026-12-06, this preparation carries everything
merged after v0.4.12 (`9223f597`) through PR #199 (`0d206a45`):
- the launcher's upgrade messages state only the recovery direction
  ([OPS-6 checkpoint](OPS-6.md#the-launcher-states-only-the-direction-2026-11-27),
  ADR-0156 amendment 3);
- Knowledge expansion in another person's Session serves an item only while
  that Session's opener may read it
  ([ADR-0163 amendment](../adr/adr-0163-progressive-context-disclosure.md#amendment-2026-12-03-expansion-in-another-persons-session-needs-both-peoples-access));
- `jsonwebtoken` 12, `ed25519-dalek` 3 and `rsa` 0.10 (AUTH-1, FLOW-1);
- context headers that write the time at a fixed width (CTX-9);
- pinned PostgreSQL packages installed through one script that also reads
  PostgreSQL's apt archive (OPS-5, OPS-11), with no version change;
- the LangGraph adapter's first slice (ADPT-12), which stays unpublished;
- the SDK release workflow and the first published SDK candidate (ADPT-4);
- the unused-dependency check (CPR-43);
- the v0.4.12 publication and drill records.

The coordinated version moves to 0.4.13 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
OpenAPI, the console client and both SDK contracts carry the new version and
OpenAPI SHA-256,
`f9b7dec0c3f5e90ab4bc0f8a9372fba17f762714e0909596a11b944eacd48e5e`. The SDK
selects 17 operations and 81 schemas. Both SDK packages and the LangGraph
adapter's pin move to `0.1.0-rc.2` (Python `0.1.0rc2`). Schema epoch
3 and the required head `0021` are unchanged, so v0.4.12 → v0.4.13 runs no
migration. Keycloak stays 26.7.2, and its image inputs are unchanged from
v0.4.10. The bundled PostgreSQL image is rebuilt from the same package
versions.

The release notes state the upgrade as a planned maintenance interruption
from v0.4.12 only, and list the behaviour changes. The upgrade guide's table
adds v0.4.12 → v0.4.13 with no drill.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. Tag `v0.4.13` once both pass. The owner gave that go-ahead on 2026-12-06,
   and then approves the protected `release` environment.
4. Once v0.4.13 is public, tag `sdk-v0.1.0-rc.2` on the `v0.4.13` commit;
   the owner approves npm and then PyPI.
5. After publication: flip the installation markers, name v0.4.13 in the
   guides, list rc.2 in the SDK guide and write the retained evidence record.
6. Drill v0.4.12 → v0.4.13 with the published launchers.

### v0.4.13 publication (2026-12-07)

[v0.4.13](https://github.com/synveda/synveda/releases/tag/v0.4.13) was published
on 2026-12-07 from exact source `1d21225ba8d3a287b2a4730b56a55566c5fbb024`, the
merge of the [release preparation](#v0413-release-preparation-2026-12-06). The
tag followed once main CI and the drill had passed. The owner approved the
protected `release` environment three times: for the image copy, asset
assembly and publication. No maximum maintenance window was set, so the notes
give only the proposed 15 minutes.

Runs on the exact source, each on attempt 1:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/47694248646):
  29 jobs passed, none skipped, including every PostgreSQL 14–18 job and the
  SDK gateway acceptance.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/47694269341):
  15 jobs passed and only the publisher was skipped.
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/47711026777):
  all 16 jobs passed. `Publish verified release` attested the inventory,
  uploaded all 55 assets to the draft and published it at 08:38:24 UTC. The
  bounded lookup from PR #181 found the draft, so no recovery was needed.
- [SDK release](https://github.com/synveda/synveda/actions/runs/47782411735),
  from tag `sdk-v0.1.0-rc.2` on the same commit: all four jobs passed and the
  owner approved npm and then PyPI. ADPT-4 records the candidate.

No Extended Tests run used this commit.

Evidence (2026-12-07, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded anonymously. They matched GitHub's asset
  digests and were byte-identical to the run's `verified-release-assets`
  artifact. All 53 payloads matched `SHA256SUMS`.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1, on a GitHub-hosted runner.
- The tag's own `scripts/check-release-assets.mjs` passed the 53 assets as
  qualified. The signed `SHA256SUMS` bytes were unchanged afterwards.
- The chart is byte-identical to the drill's `release-assets` artifact. The
  console and plugin archives have identical file contents; only their entry
  timestamps differ. The reference bundle differs from the drill's only in its
  80 image digest pins: the drill pins its own candidate images.
- All six client reports name the exact source with a clean tree, list the
  same checks as v0.4.12's, and their archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks and 5 fault checks),
  consumer (20 checks), the four Kubernetes ownership modes, and anonymous
  Docker Hub and GHCR pulls. Both PostgreSQL images, bundled and
  CloudNativePG, are 17.11; the bundled image reports `PG_VERSION`
  `17.11-1.pgdg12+2`, as in v0.4.12.
- GitHub lists v0.4.13 as the latest release.
- The README and Helm download blocks, run unchanged in new empty
  directories, verified the publisher and checksums and extracted the bundle
  and chart. The Docker guide's block is byte-identical to README's.

The [retained record](../../demos/evidence/ops12-0413-controlled-release.json)
follows the v0.4.11 record's shape and adds the reference bundle comparison,
the Docker fault checks and the SDK release run.

`docs/installation.json` and the four `installation-version` markers now say
published. README, INSTALL, the Docker, consumer and Helm guides,
`deploy/README.md`, the client and agent guides, the roadmap and the site name
v0.4.13 as the current release, and the download blocks pin
`RELEASE_VERSION=0.4.13` with source `1d21225b`. The deployment contract gives
v0.4.13 its own published tier, the upgrade table pins the v0.4.13 source, and
INSTALL says the v0.4.12 → v0.4.13 pair has not been drilled from the
published bundles.

Next steps:
1. Drill v0.4.12 → v0.4.13 with the published launchers. It runs no
   migration, so the published-drill gate stays open.
2. Run the Windows installer and browser sign-in on a Windows host.
3. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.13, and the three unfamiliar engineers' guide-only trials.

### The CLI on npm (2026-12-31)

`@synveda/cli` is in source, unpublished
([ADR-0167](../adr/adr-0167-npm-package-installs-the-released-client.md)). A package built from the
published v0.4.13 inventory installed and ran `synveda 0.4.13` on macOS arm64 and in a Debian 13
arm64 container without the GitHub CLI.

On Debian 12 the released client does not start: both v0.4.13 Linux CLI binaries need glibc 2.39,
because they are built on Ubuntu 24.04. The shell installer has the same limit. Ubuntu 22.04 and
RHEL 9 also ship an older glibc.

Next steps:
1. The owner publishes the npm placeholder and trusted publisher, then runs the workflow at the first
   release tag that contains it. The steps are in
   [Publish the CLI to npm](../RELEASING.md#publish-the-cli-to-npm).
2. Build the Linux client against an older glibc.

### v0.4.14 release preparation (2026-12-31)

At the owner's request on 2026-12-31, this preparation carries everything
merged after v0.4.13 (`1d21225b`) through PR #224 (`a8762d35`), and PRs #225
(guides) and #226 (npm):
- search that reads flags, quotes and dashes in a question as plain words (CPR-17);
- quiet runs in the console, which a person who may write to them can end (CPR-11);
- generated Compose secrets flushed to stable storage before and after publication;
- a KEK rewrap that no longer stops the next start: tenant convergence follows
  recorded rewraps
  ([ADR-0064 amendment 4](../adr/adr-0064-per-tenant-envelope-keys.md), PR #214);
- a 15-minute health start period for realm convergence, and a teardown that can
  take over a definite-failure lock (OPS-5, OPS-6, PR #209);
- `serde_json` upgraded for RUSTSEC-2026-0649 and RUSTSEC-2026-0650 (FND-4);
- scheduled PITR backups, custody generations, the sealed KEK replacement
  ceremony and repository moves (OPS-5), which stay source-only: no release ships the `pitr` image;
- the shorter README, site and user guides;
- the CLI's npm package, published by its own workflow after the release;
- the v0.4.13 publication records (PR #203).

The coordinated version moves to 0.4.14 across the workspace crates, the
adapters and console packages, the client version, the Helm chart and image
tag, the installation markers (now unreleased) and the consumer bundle text.
The guides still name v0.4.13, the published release. OpenAPI, the console
client and both SDK contracts carry the new version and OpenAPI SHA-256,
`7d5b95ee8aea2d1abc87ea56bb3597d8538a72a616cbb4503c89aba18e99e295`; the
document is otherwise unchanged from v0.4.13. Both SDK packages and the
LangGraph adapter's pin move to `0.1.0-rc.3` (Python `0.1.0rc3`), because
their contract names the API version. Schema epoch 3 and the required head
`0021` are unchanged, so v0.4.13 → v0.4.14 runs no migration. Keycloak stays
26.7.2, and its image inputs are unchanged from v0.4.10.

The release notes are rewritten to under half their length. They state
the upgrade as a maintenance interruption of up to 30 minutes from v0.4.13
only. The upgrade guide's table adds v0.4.13 → v0.4.14 with no drill.

Next steps:
1. Exact-source main-push CI.
2. The nonpublishing `workflow_dispatch` release drill.
3. The owner's go-ahead to tag `v0.4.14`, then approval of the protected
   `release` environment.
4. Once v0.4.14 is public, run the [npm workflow](../RELEASING.md#publish-the-cli-to-npm)
   at the tag, then tag `sdk-v0.1.0-rc.3` on the same commit.
5. After publication: flip the installation markers, name v0.4.14 in the
   guides, add the npm install, list rc.3 in the SDK guide and write the
   retained evidence record.
6. Drill v0.4.13 → v0.4.14 with the published launchers.

### v0.4.14 publication (2026-12-31)

[v0.4.14](https://github.com/synveda/synveda/releases/tag/v0.4.14) was published
on 2026-12-31 at 22:39:32 UTC from exact source `cfe16b420b63e93db12173b4cad815d96c79a950`,
the merge of the [release preparation](#v0414-release-preparation-2026-12-31).
The tag followed once main CI and the drill had passed, and the owner authorised
the protected `release` environment's approvals.

Runs on the exact source, each on attempt 1:
- [Full main-push CI](https://github.com/synveda/synveda/actions/runs/52989578966):
  29 jobs passed, none skipped, including every PostgreSQL 14–18 job and the
  SDK gateway acceptance.
- [Nonpublishing drill](https://github.com/synveda/synveda/actions/runs/52997996134):
  15 jobs passed and only the publisher was skipped.
- [Tagged publication](https://github.com/synveda/synveda/actions/runs/53015948521):
  all 16 jobs passed, with three approvals. No recovery was needed.
- [npm rehearsal](https://github.com/synveda/synveda/actions/runs/52998000033)
  from `main` with v0.4.13: five jobs passed and only the publisher was skipped.
- [npm publication](https://github.com/synveda/synveda/actions/runs/53080040041)
  at the tag: all six jobs passed, with one approval. npm made `@synveda/cli`
  0.4.14 available at 03:10:12 UTC on 2027-01-01, about two minutes after
  accepting it.
- Scheduled [Extended Tests](https://github.com/synveda/synveda/actions/runs/53127866371)
  on 2027-01-01: all four jobs passed.

Evidence (2027-01-01, macOS arm64, gh 2.100.0):
- All 55 public files were downloaded anonymously. They matched GitHub's asset
  digests and were byte-identical to the run's `verified-release-assets`
  artifact. All 53 payloads matched `SHA256SUMS`.
- `gh attestation verify` passed with the same policy as the earlier records.
  The signing run is the tagged run's attempt 1, on a GitHub-hosted runner.
- The tag's own `scripts/check-release-assets.mjs` passed the 53 assets as
  qualified. The signed `SHA256SUMS` bytes were unchanged afterwards.
- The chart is byte-identical to the drill's `release-assets` artifact. The
  console and plugin archives have identical file contents; only their entry
  timestamps differ. The reference bundle differs from the drill's only in its
  40 image digest pins.
- All six client reports name the exact source with a clean tree and list the
  same checks as v0.4.13's, and their archive hashes match the inventory.
- Both architectures' reports passed: Docker (7 checks and 5 fault checks),
  consumer (20 checks) and the four Kubernetes ownership modes. Docker Hub and
  GHCR serve the product image anonymously under one digest. The bundled
  PostgreSQL image reports `PG_VERSION` `17.11-1.pgdg12+2`, as in v0.4.13.
- The shell installer, pinned to the tag and commit, installed the client on
  macOS arm64. It reported `synveda 0.4.14`.
- `npm install -g @synveda/cli` installed the published package on macOS arm64
  and in a Debian 13 arm64 container. The first command downloaded the client
  and reported `synveda 0.4.14`. The npm archive is byte-identical to the one
  the run tested, and `npm audit signatures` verified its registry signature
  and provenance.
- The README and Helm download blocks, run unchanged in new empty directories,
  verified the publisher and checksums and extracted the bundle and chart.

The [retained record](../../demos/evidence/ops12-0414-controlled-release.json)
follows the v0.4.13 record's shape and adds the npm package.

`docs/installation.json` and the four `installation-version` markers now say
published, and the guides name v0.4.14 with source `cfe16b42`. README and the
agent setup guide install the CLI from npm first, and with the installer where
there is no Node. The deployment contract gives v0.4.14 its own published tier,
and the upgrade table pins its source.

Next steps:
1. Tag `sdk-v0.1.0-rc.3` on the same commit, then list it in the SDK guide.
2. Drill v0.4.13 → v0.4.14 with the published launchers.
3. Run the Windows installer and browser sign-in on a Windows host.
4. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.14, and the three unfamiliar engineers' guide-only trials.
5. Build the Linux client against an older glibc, so that it starts on
   Debian 12, Ubuntu 22.04 and RHEL 9.

### Published v0.4.13 to v0.4.14 upgrade drill (2027-01-01)

The published v0.4.13 → v0.4.14 pair was drilled with both releases' own
bundles, images and launchers, on one empty Linux arm64 Docker engine in a
microVM on this macOS host. The pair runs no migration. The
[OPS-6 checkpoint](OPS-6.md#published-v0413-to-v0414-pair-2027-01-01) gives the
results:

- a clean 283-second run with a 281-second readiness gap, which changed only
  the stamp's `updated_at`;
- one upgrade refused twice in `migrate`, once after it and once on the
  resume, which the same command then completed;
- one restore with the v0.4.13 bundle.

It found no new gap. It is the first published run of the launcher messages
that state only the recovery direction.

The [retained record](../../demos/evidence/ops12-0414-upgrade-drill.json) holds the detail. That closes
the second next step of the [v0.4.14 publication](#v0414-publication-2026-12-31).

Next steps:
1. Tag `sdk-v0.1.0-rc.3` on the v0.4.14 commit, then list it in the SDK guide.
2. Run the Windows installer and browser sign-in on a Windows host.
3. Rerun the published sample and the native Codex and Copilot adapter
   install on v0.4.14, and the three unfamiliar engineers' guide-only trials.
4. Build the Linux client against an older glibc, so that it starts on
   Debian 12, Ubuntu 22.04 and RHEL 9.
5. The remaining
   [OPS-6 gates](OPS-6.md#published-v0413-to-v0414-pair-2027-01-01).

### Linux client for glibc 2.34 (2027-01-01)

The Linux client now links in the product image's pinned Debian 12 Rust builder
instead of on the hosted runner
([ADR-0065 amendment 16](../adr/adr-0065-release-and-distribution.md)). Nothing is released yet.

Measured on Linux arm64 on 2027-01-01:
- The published v0.4.14 client refuses to start on AlmaLinux 9 and Ubuntu 22.04
  (`GLIBC_2.39' not found`). Two weak symbols, `pidfd_spawnp` and
  `pidfd_getpid`, are the only ones above 2.34; both architectures have them.
- The same source linked in the builder needs 2.34 and OpenSSL 3.0.0 at most. Its
  CLI and the private Node started on AlmaLinux 9, Ubuntu 22.04 and Debian 12.
- The new start check passed that client and refused the published one.

The installation guides keep glibc 2.39, because v0.4.14 is the current
release and needs it.

Next steps:
1. Tag `sdk-v0.1.0-rc.3`, awaiting the owner's decision, then list it in the SDK guide.
2. At the next release, change the glibc requirement in the README, the agent
   setup and CLI guides, the npm README and the release notes to 2.34, and check
   the published client on Debian 12, Ubuntu 22.04 and a RHEL 9 rebuild.
3. Run the Windows installer and browser sign-in on a Windows host.
4. Rerun the native Codex and Copilot adapter install on v0.4.14, and the three
   unfamiliar engineers' guide-only trials.
5. The remaining
   [OPS-6 gates](OPS-6.md#published-v0413-to-v0414-pair-2027-01-01).

### Published v0.4.14 sample rerun (2027-01-01)

The guide's sample ran to the end on a fresh installation of the published
v0.4.14 bundle, using its `./synveda-compose` launcher, which the
[v0.4.8 rerun](#published-v048-sample-rerun-2026-11-04) could not. It ran in an
empty Ubuntu 24.04 arm64 virtual machine with Docker Engine 29.10.2 and Compose
5.8.1. The bundle's publisher and checksum were verified on the host, and the same
file was copied in. An ad hoc Playwright script, not retained, drove the console
inside the release's browser image and clicked the controls that the guide names.

Results ([record](../../demos/evidence/ops12-0414-sample-rerun.json)):
- `up` took 317 seconds, including the image downloads. `sample` chose Team
  for the organisation and ended with `learning_pending`.
- `synveda-demo-member` approved and applied the learning. Context for "How
  should a client retry an ingestion request?" then selected it, with the two
  notices that the guide describes.
- The Skill's install and its project binding each needed a reviewer and a second
  administrator. Skills then listed it as available to sessions, and the context
  preview listed it too.
- `synveda-demo-viewer` was offered no Approve, Reject or Apply control on an open
  change.
- After `down` and `up` (18 and 235 seconds) the volumes, Team profile, applied
  changes, Skill and context were unchanged, and the audit chain verified at 231
  events.

It found one defect; the same code is in v0.4.8. **Advanced → Reviews** showed
the sample's learning as *approved*, with *nothing* outstanding, before anyone had
reviewed it. The organisation-wide list works out each change's approvals without
the curators set on the change's own project. From the code, it also misses a
review profile set below the organisation. The change's own page and the
project's list said *open* and named the missing reviewer, and applying the
change was refused (409) for the administrator and the member. So the list
misinforms, but it lets nothing through.

This was an agent's run, not one of the three guide-only trials. It did not run
`./synveda-compose credential`, which needs an interactive terminal.

Next steps:
1. Make the organisation-wide review list resolve each change at its own scope,
   with tests for a project's curators and for a stricter profile on a workspace.
2. The next steps of the
   [Linux client change](#linux-client-for-glibc-234-2027-01-01).

### Published v0.4.14 client with native Codex and Copilot (2027-01-01)

The published v0.4.14 client was installed from npm and connected to native Codex
CLI 0.152.0 and GitHub Copilot CLI 1.0.107 with `synveda adapter install`, against
the sample above. Only macOS arm64 was run. The
[run record](../../demos/evidence/ops12-0414-agent-install.json) and the
[Codex](../integrations/codex-evidence.md#published-v0414-client-2027-01-01) and
[Copilot](../integrations/copilot-cli-evidence.md#published-v0414-client-2027-01-01)
records give the results.

- **Codex install.** It works in a repository without `.codex/hooks.json` and after
  an uninstall. Both failed in v0.4.8.
- **Codex live.** Context, `recall`, resume, manual compaction and delivery passed. Codex
  still writes its MCP calls as `custom_tool_call` with `gpt-5.6-luna`, which the
  reader skips, so they are not recorded.
- **Copilot live.** Context, an approved `recall`, tool recording and delivery
  passed.
- **Spend.** Four Codex turns and one compaction on a ChatGPT plan, and 0.27 Copilot
  AI credits under a 30-credit cap.

That closes the macOS rerun listed under the
[Linux client change](#linux-client-for-glibc-234-2027-01-01).

Next steps:
1. Finish the review-list fix from the
   [sample rerun](#published-v0414-sample-rerun-2027-01-01).
2. Translate Codex `custom_tool_call` records, or hold them with a diagnostic.
3. Repeat the native Codex and Copilot run on Linux and Windows, and run the
   three unfamiliar engineers' guide-only trials.
4. Steps 1, 2, 3 and 5 of the Linux client change.
