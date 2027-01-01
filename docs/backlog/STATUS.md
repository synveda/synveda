# Feature inventory

163 features in this index. This file owns feature identity and delivered/open
state. Delivered names identify historical slices; current behavior comes from
code, generated contracts and accepted decisions. Only open features retain
implementation briefs.

118 delivered; 45 open. CI checks the counts, IDs and open-brief contract.

The current [v0.4.14 release](https://github.com/synveda/synveda/releases/tag/v0.4.14)
is available for controlled self-hosted evaluation. Three unfamiliar engineers'
guide-only trials remain pending. [Production readiness](../PRODUCTION_READINESS.md)
tracks deployment and recovery gaps; the generated [client support matrix](../CLIENT_SUPPORT.md)
tracks tested agent versions. The release history and implementation diaries
remain in Git and the linked release evidence.

v0.4.14 was published on 2026-12-31, and its CLI on npm as `@synveda/cli` on
2027-01-01. Search reads flags, quotes and dashes in a question as plain
words (CPR-17), and the console shows runs that have gone quiet and can end them
(CPR-11). Its upgrade from v0.4.13 runs no migration. The
[OPS-12 v0.4.14 checkpoint](OPS-12.md#v0414-publication-2026-12-31) records its
runs and its [retained record](../../demos/evidence/ops12-0414-controlled-release.json).
v0.4.13 was published on 2026-12-07. No `upgrade` message says that a
migration ran or that the installed release cannot serve the database (OPS-6),
and Knowledge expansion in another person's Session serves only items that
Session's opener may still read. Its upgrade from v0.4.12 runs no migration
and has not been drilled. The
[OPS-12 v0.4.13 checkpoint](OPS-12.md#v0413-publication-2026-12-07) records its
runs and its [retained record](../../demos/evidence/ops12-0413-controlled-release.json).
v0.4.12 was published on 2026-11-26 with a read-only migration check that
refuses every open transition and an `upgrade` that runs it after a failure in
`migrating` (OPS-6); the
[OPS-12 v0.4.12 checkpoint](OPS-12.md#v0412-publication-2026-11-26) records its
runs, the draft recovery and its [retained record](../../demos/evidence/ops12-0412-controlled-release.json).
v0.4.11 was published on 2026-11-24 with governed business links between
Knowledge items (MEM-11), graph expansion that follows a relation only where
its step would hold on replay (CPR-38), and the fix for
[GHSA-vw7m-hcfr-4g9v](https://github.com/synveda/synveda/security/advisories/GHSA-vw7m-hcfr-4g9v)
(CPR-6); the
[OPS-12 v0.4.11 checkpoint](OPS-12.md#v0411-publication-2026-11-24) records its
runs and its [retained record](../../demos/evidence/ops12-0411-controlled-release.json).
v0.4.10 was published on 2026-11-19 with the migrator's open transition before
a schema change, the Keycloak realm convergence retry and friendlier
progressive disclosure (CTX-10); the
[OPS-12 v0.4.10 checkpoint](OPS-12.md#v0410-publication-2026-11-19) records its
runs and its [retained record](../../demos/evidence/ops12-0410-controlled-release.json).
v0.4.9 was published on 2026-11-14 with opt-in progressive context disclosure
(CTX-9), the Codex adapter install fix and the Docker launcher's lock fix for
Ubuntu 26.04; the
[OPS-12 v0.4.9 checkpoint](OPS-12.md#v049-publication-2026-11-14) records its
runs and its [retained record](../../demos/evidence/ops12-049-controlled-release.json).
v0.4.8 was published on 2026-11-04 with the organisation profile at the tenant
root, the Docker bundle's upgrade command, request limits, tenant lifecycle
commands, signed-in session management and bounded Capture retries; the
[OPS-12 v0.4.8 checkpoint](OPS-12.md#v048-publication-2026-11-04) records its
runs and its [retained record](../../demos/evidence/ops12-048-controlled-release.json).
v0.4.7 was published on 2026-10-23 with PostgreSQL 14–18 support, the patched
pgvector 0.8.7, the invitation repair and one-step agent setup, and
[v0.4.6](https://github.com/synveda/synveda/releases/tag/v0.4.6) on 2026-10-18.
Their retained records are
[v0.4.7](../../demos/evidence/ops12-047-controlled-release.json) and
[v0.4.6](../../demos/evidence/ops12-046-controlled-release.json).

The published v0.4.8 → v0.4.9 upgrade was
[drilled](OPS-12.md#published-v048-to-v049-upgrade-drill-2026-11-18) on
2026-11-18 and found three OPS-6 gaps; v0.4.10 fixes two of them. The
published v0.4.9 → v0.4.10 upgrade was
[drilled](OPS-12.md#published-v049-to-v0410-upgrade-drill-2026-11-19) on
2026-11-19 with a realm convergence failure. The published v0.4.10 → v0.4.11
upgrade, the first whose migrator opens a transition, was
[drilled](OPS-12.md#published-v0410-to-v0411-upgrade-drill-2026-11-25) on
2026-11-25 with refusals before and inside the transition. The published
v0.4.11 → v0.4.12 upgrade, which runs no migration, was
[drilled](OPS-12.md#published-v0411-to-v0412-upgrade-drill-2026-11-26) on
2026-11-26 with the migration boundary lock held. The published
v0.4.13 → v0.4.14 upgrade, which also runs no migration, was
[drilled](OPS-12.md#published-v0413-to-v0414-upgrade-drill-2027-01-01) on
2027-01-01 with the same lock held, the new gateway stopped after `migrate`
and a changed configuration on the resume. Neither can close the
published-drill gate.

The nightly semantic retrieval gate failures are
[explained](OPS-12.md#semantic-retrieval-gate-failures-explained-2026-11-16):
the 100 ms query-embedding deadline, not ranking. A semantic paraphrase that
lost its embedding found nothing by keyword search.

The [OPS-12 managed Windows installer increment](OPS-12.md#managed-windows-installer-increment-2026-10-29)
makes `install.ps1` name refused folders and accounts, configurable through
environment variables, usable behind authenticated proxies and internal
mirrors, and able to fetch a hash-pinned GitHub CLI when none is current
(ADR-0132 amendment 1). The bundled Node runtime stays. Native Windows runs are
the next action.

On `main` and unreleased, the Linux client
[needs glibc 2.34](OPS-12.md#linux-client-for-glibc-234-2027-01-01) instead of
2.39, so it also starts on Debian 12, Ubuntu 22.04 and the RHEL 9 family.

The [OPS-12 v0.4.5 checkpoint](OPS-12.md#v045-release-checkpoint-2026-10-11)
and [release record](../../demos/evidence/ops12-045-controlled-release.json) retain
the exact-source CI, native qualification and verified publication evidence.

The [published v0.4.5 install probe](OPS-12.md#published-v045-clean-install-probe-2026-10-11)
and [install record](../../demos/evidence/ops12-045-clean-install.json) add a fresh
isolated macOS ARM64/OrbStack deployment, published CLI login, retained restart,
audit verification and logout checks. After console onboarding, that probe's
optional sample stopped at a pending Configuration: its matrix needs two
reviewers other than the author and a separate administrator to apply. ADR-0162,
below, removed that stall in v0.4.8. The three unfamiliar engineers' guide-only
trials and broader qualification remain pending.

[Accepted ADR-0162](../adr/adr-0162-adopt-the-first-profile-at-the-tenant-root.md)
(2026-11-01) explains that stall: onboarding adopted its profile at the new
workspace, so the tenant root stayed on the `regulated-strict` fail-safe.
From v0.4.8, onboarding offers all three canonical templates at the tenant
root, and the no-approval first adoption stays open until the root is bound;
the demo and sample adopt at the root while the choice is open. The
[OPS-12 v0.4.8 checkpoint](OPS-12.md#v048-publication-2026-11-04) records the
release. The [published v0.4.8 sample rerun](OPS-12.md#published-v048-sample-rerun-2026-11-04)
(2026-11-04) chose Team in the console, then took the sample through
learning review, Context, the Skill's install and binding reviews and a
retained restart with the four demo accounts
([record](../../demos/evidence/ops12-048-sample-rerun.json)). The
[published v0.4.14 sample rerun](OPS-12.md#published-v0414-sample-rerun-2027-01-01)
(2027-01-01) used the guide's launcher, whose sample chooses Team itself. It found
that the organisation-wide review list can show an unreviewed change as
approved, although applying it is still refused
([record](../../demos/evidence/ops12-0414-sample-rerun.json)). Both were agent-run,
not guide-only trials. The
[published v0.4.14 client](OPS-12.md#published-v0414-client-with-native-codex-and-copilot-2027-01-01)
then ran with native Codex and Copilot on macOS arm64; Codex's MCP calls are still
not recorded with `gpt-5.6-luna`.

## Phase 0 — Foundation

- [x] FND-1: Workspace scaffold — delivered
- [x] FND-2: Dev environment — delivered
- [x] FND-3: synveda-types + error model — delivered
- [x] FND-4: Migrations & bitemporal base tables — delivered
- [x] FND-5: Observability baseline — delivered
- [x] FND-6: Foundational architecture decisions — delivered
- [x] FND-7: Public website and canonical brand assets — delivered

## Phase 1 — Core runtime

- [x] TEN-1: Tenant model & resolution — delivered
- [x] TEN-2: Postgres row-level security as backstop — delivered
- [x] AUTH-1: OIDC login (code+PKCE) — delivered
- [x] HIER-1: Hierarchy store — delivered
- [x] AUTHZ-1: Cedar PDP embedded — delivered
- [x] AUTH-2: JIT user provisioning from claims — delivered
- [x] AUTHZ-2: Policy packs — delivered
- [x] AUTHZ-3: Roles & role bindings — delivered
- [x] HIER-2: Scope chain resolver — delivered
- [x] HIER-3: Cedar entity sync — delivered
- [x] AUTH-3: Service identities — delivered
- [x] AUD-1: Hash-chained audit log — delivered
- [x] MEM-1: observe API + PGMQ buffer — delivered
- [x] MEM-2: Redaction & secret scanning — delivered
- [x] MEM-3: Extraction pipeline — delivered
- [x] MEM-4: Transactional embed-or-fail — delivered
- [x] CTX-1: Hybrid retrieval — delivered
- [x] CTX-2: Composition engine — delivered
- [x] CTX-3: inject API — delivered
- [x] ADPT-1: Claude Code adapter — delivered
- [x] EVAL-1: Eval harness skeleton — delivered

## Phase 2 — Governance

- [x] FLOW-1: Object store — delivered
- [x] FLOW-2: Channels — delivered
- [x] FLOW-3: Proposals & approval matrix — delivered
- [x] FLOW-4: Auto-promotion rules — delivered
- [x] FLOW-5: Cross-scope promotion — delivered
- [x] FLOW-6: CLI review flow — delivered
- [x] FLOW-7: Rollback & pinning — delivered
- [x] AUTHZ-4: Lapses (controlled relaxation) — delivered
- [x] AUTHZ-5: ABAC conditions — delivered
- [x] MEM-5: Always-on dedup & conflict detection — delivered
- [x] MEM-6: Decay, TTL & staleness — delivered
- [x] CTX-4: Tiered injection / progressive disclosure — delivered
- [x] CTX-5: recall API + MCP tool — delivered
- [x] GRPH-1: Multi-graph schema — delivered
- [x] GRPH-2: Graph-linking stage — delivered
- [x] GRPH-4: AGE performance spike / graph fallback assessment — delivered
- [x] AUD-2: Audit query & auditor role surface — delivered
- [x] EVAL-2: Extraction quality suite — delivered
- [x] EVAL-4: Retrieval & injection quality — delivered
- [x] EVAL-5: Security evals — delivered
- [x] PRMT-1: Prompt templates as assets — delivered
- [x] PRMT-2: Context packs — delivered

## Phase 3 — Deployment foundations

- [x] SKIL-1: agentskills.io-compliant model — delivered
- [x] SKIL-2: Security scanning gate — delivered
- [x] SKIL-3: Skill quality scoring — delivered
- [x] SKIL-4: Scope-targeted distribution — delivered
- [x] OPS-1: SMB profile — delivered
- [x] CNSL-1: Proposals inbox (hero screen) — delivered
- [x] ADPT-2: Generic MCP server — delivered
- [x] CNSL-2: Hierarchy & policy explorer — delivered
- [x] AUTH-4: SCIM 2.0 server — delivered
- [x] AUTH-5: Directory sync fallback — delivered
- [x] EVAL-3: Public benchmark adapters — delivered
- [x] OPS-2: Helm chart / enterprise profile — delivered
- [x] TEN-3: Dense-leg retrieval benchmark — delivered
- [x] TEN-4: Per-tenant encryption keys — delivered
- [x] OPS-8: Release & distribution — delivered
- [ ] [OPS-9: Release-shaped beta acceptance](OPS-9.md) — open
- [ ] [OPS-10: Uninstall & cleanup](OPS-10.md) — open
- [ ] [TEN-5: Tenant lifecycle](TEN-5.md) — open
- [ ] [TEN-6: Cross-tenant isolation test harness](TEN-6.md) — open
- [ ] [AUD-3: External immutable audit retention](AUD-3.md) — open
- [ ] [AUD-4: SIEM streaming](AUD-4.md) — open
- [x] GRPH-3: Graph-augmented recall — delivered
- [ ] [EVAL-6: Load & latency suite](EVAL-6.md) — open
- [ ] [CTX-7: Dense-leg plan stability](CTX-7.md) — open
- [ ] [OPS-3: Residency routing](OPS-3.md) — open
- [ ] [OPS-4: Vector index scale decision](OPS-4.md) — open
- [ ] [ADPT-3: Additional API transport decision](ADPT-3.md) — open
- [ ] [CTX-6: Session compression assist](CTX-6.md) — open
- [ ] [CTX-8: Governed context optimisation](CTX-8.md) — open
- [x] CTX-9: Progressive context disclosure — delivered 2026-11-12; ADR-0163
- [x] CTX-10: Friendlier progressive disclosure — delivered 2026-11-20; ADR-0163 amendment

TEN-5 now has source-tested operator suspension, revalidated resumption and a
dry-run inventory under ADR-0157 ([operator guide](../TENANT_LIFECYCLE.md)).
Every ordinary tenant transaction re-reads the status under the shared
admission lock with no extra round trip; operator custody and evidence keep
working while suspended. A catalogue test pins the 116-table inventory and
its restore order, and forward migration `0014` makes the eleven
cycle-closing foreign keys deferrable but initially immediate. Store,
gateway and cross-process CLI cases pass on fresh exact-role databases; a
same-machine debug-build measurement shows no detectable p95/p99 change in
`GET /v1/me` or bare admission. The sealed streaming tenant archive and
drained single-transaction restore are source-tested: a populated tenant
restores into fresh storage with all 114 portable table digests, the frozen
audit prefix and sealed-secret behavior intact, and damaged, oversized,
wrong-key, wrong-schema, colliding and connected-writer archives refuse with
nothing written ([evidence record](../../demos/evidence/ten5-tenant-lifecycle-source-acceptance.json)).
Erasure is source-tested under the interim fixture rules behind `--force`
and `--fixture-rules`. Forward migration `0015` adds the `erasing`/`erased`
states and an owner-only exception, valid only for an erasing tenant, in the
deletion guards and restrictive policies. Deletion follows a
catalogue-derived order in leased, bounded steps. A populated tenant with a
row hidden from every role erases beside an unchanged canary, resumes after
interruption without double counting and yields a content-free receipt; a
held revision stops erasure before any deletion
([evidence record](../../demos/evidence/ten5-tenant-erasure-source-acceptance.json)).
`compose.sh tenant` and an opt-in Helm Job wrap the commands; Helm wraps
only the migrator commands. Owner retention, hold and certificate decisions,
live wrapper runs, and scale, hidden-row, cross-major and published-artifact
archive evidence remain open.

CTX-9 delivers progressive context disclosure under
[ADR-0163](../adr/adr-0163-progressive-context-disclosure.md). Every Knowledge
command runs one admission scan: PII follows the effective pack's ladder and a
credential is always refused. A governed `manifest` ContextRun delivers
entries in place of bodies. `knowledge-expand` re-authorises each id, refuses
alike and appends one content-free `context.knowledge_expanded` event, and a
`restart` run re-reads up to 32 expanded items under fresh Cedar.
`knowledge-query`, the MCP `recall` tool and `synveda recall` default to
`summary`, and `synveda mcp` offers `expand`. Property tests, seeded
policy-leak and cross-tenant fuzz, every trace-retention mode and the
`make claude-acceptance` replay pass; `make claude-acceptance-live` passed on
2026-11-10 with Claude Code 2.1.322. On the same 10 of 500 LongMemEval
instances, with the deterministic embedder and a predeclared pull of the first
8 entries, evidence recall was 0.571 under `full` and 0.643 under `manifest`
at 1,413.7 and 1,805.6 mean tokens. On the judged tier at `a8053e72`,
`claude-opus-5` at high effort answered 0.200 and 0.400 with judge agreement
1.000; two of ten instances from one run per mode does not show that manifest
delivery answers better. The judged figures are not published in
[the benchmarks](../BENCHMARKS.md), whose rows name no disclosure mode. Of 26
accepted evidence items not active at readback, 12 belong to a session the
corpus dates after its question and 14 remain undiagnosed. Built-in
Configuration stays `full`.

CTX-10 delivers the
[2026-11-16 amendment](../adr/adr-0163-progressive-context-disclosure.md#amendment-2026-11-16-entries-a-model-can-read-expansion-that-does-not-miss-on-an-edit)
to ADR-0163. Each manifest entry is one plain line,
45–50% smaller than the earlier JSON entry by the o200k counter; a short
captured item's entry is still about twice its body, so a manifest saves
tokens only on long items. Saved-manifest replay is keyed by item, and
expansion serves the current head, flagging an item revised since the
manifest offered it. Agents are told when to recall and expand, and the
console and the Claude Code adapter can request a manifest. The
`progressive_disclosure` and `context_runs` suites and the
`make claude-acceptance` replay pass;
`make claude-acceptance-live` passed on 2026-11-20 with Claude Code 2.1.327
under the built-in `full` delivery, expanding as its prompt directed.
Whether manifest delivery helps is unmeasured; ADR-0163 defers that
evaluation.

CTX-7 and EVAL-6 have source implementations under ADR-0160 and a proposed
[capacity envelope](../CAPACITY.md). The dense Knowledge statement now plans
with its arguments on every execution, transaction-locally, and additive
`0018` caches the three cleanup-authority routines' plans. A same-machine
1024-dimension benchmark on PostgreSQL 17.11 showed the base commit's
statement going generic at execution 6 for 50,000-item broad search, the
generic plan 1.2–44 times slower, no plan using HNSW and about 35 ms per
withdrawn-source row; after the change the planner's dense leg at 10,000
items fell from 229 to 55 ms p50 ([evidence](../../demos/evidence/ctx7-dense-plan-stability.json)).
Four default database tests guard the policy and are in the PostgreSQL 14–18
compatibility list. `synveda-eval load` and `evals/load.sh` run the mixed
public-API workload, fault phases and a resumable soak profile against
release builds with a 1024-dimension stub provider. On one M5 Max host the
proposed 1x (24 agents) met the append and search budgets, held isolation in
every phase and kept process memory flat, but ContextRun p95 rose from 86 to
196 ms as data accumulated, a shared 1,000–10,000-item corpus costs 0.7–1.3 s
per ContextRun, a 20-fold second tenant broke the measured tenant's latency
budgets (ContextRun p99 0.95–7.4 s across two runs), storage grew about
3.9 GB/day with no purge, and 10x saturated the pool with seconds-long tails
and 9% admission refusals. Both stay
open: the owner must approve the envelope and budgets, the 24-hour soak
(`make eval-load LOAD_PROFILE=soak-24h`) has not been run, hosted
PostgreSQL 14–18 runs and Linux production-shaped hardware are pending, and
no reviewed load baseline exists yet.

- [ ] [FLOW-8: Git bridge — export](FLOW-8.md) — open

FLOW-8 now implements local bare-repository and pinned private GitHub export
through the same authenticated API/CLI, deterministic Prompt/ContextPack
evidence, independent verification, fresh Cedar/Configuration checks,
recoverable VedaFlow receipts and content-free audit/telemetry (ADR-0138/0139).
The 2026-10-05 source demo passes six exact-role API cases and eleven Git tests,
including controlled verified HTTPS with real receive-pack, uncertain push
recovery, force-push races and exact encrypted-secret custody. Both transports
remain disabled by default. The feature stays open for provider and deployment
failure/recovery qualification. The 2026-10-06 public-CLI
canary runner has thirteen passing controller
tests and records export/replay plus independent clone verification separately
from recovery.
The 2026-10-08 pre-commit checks repeat all seventeen Git/API cases on a fresh
disposable exact-role database, plus focused unit/OpenAPI/controller tests,
strict Clippy, Rustdoc and fast/dependency/demo gates; all pass.
The review follow-up passes eighteen Git/API cases, including advertised
symbolic-destination refusal, and corrects product image inputs and stop guidance.
The thirteen canary-controller cases pass in pinned Linux Node 22 without network
access; native macOS controller/deployment fixture reruns hit subprocess deadlines.
The complete required [CI run](https://github.com/synveda/synveda/actions/runs/37844684400)
passes at `98241b902a4e3773e9321c54eb5454169577d720`, including all six native CLI
targets and three Helm jobs. On 2026-10-09, the private, empty, non-fork
[sujitn/synveda-git-export-canary](https://github.com/sujitn/synveda-git-export-canary)
was created and its repository ID `1411339644` verified. The fresh loopback
operator fixture passes readiness and real OIDC/PKCE login for four synthetic
users. Normal Configuration review/binding, scoped curator grants and reviewed
Prompt/ContextPack publications enable its exact sealed-credential target.
Initial GitHub writes reveal a second HTTP flush after the successful status
report; the original parser refuses it, retaining prepared intent. A same-head
empty-pack probe verifies the framing without changing the ref. Prompt retry
resumes and its independent clone verifies. Two regressions fail before the
bounded parser fix and pass afterwards; all fourteen Git adapter cases pass.
The corrected source at `29566928bb3cbaaa4fccc08d9c5aecf3d477b7ce` now passes
the complete live canary on the locally built Linux/ARM64 gateway at OCI digest
`sha256:128b38a9c6177ac8f30fd751a504676faca2945b3122cf223e27ac325fe79d82`,
independently bound to its running image/executable. Existing prepared receipts
recover; second governed source revisions advance both remote branches with
`completed` on the first request, exact `no_op` replays and independent clone
verification of four source commits and two objects per channel. The public
audit verifier passes a 137-event snapshot; nineteen Git events and eight
successful corrected-gateway metric/duration samples are retained privately.
The subsequent canonical paired logical backup/restore passes into a fresh
private macOS/OrbStack project. Ordinary tenant verification checks all 139
restored audit events, opens the original key and refuses an unrelated key.
Four new real PKCE logins preserve issuer/subjects after old CLI refresh is
refused. The original sealed GitHub credential/reference/revision works without
reprovisioning; both first exports and replays return the original exact no-op
receipts and independent clones verify unchanged heads. The frozen 137-event
audit prefix and nineteen prior Git event hashes match, and a new 147-event
snapshot verifies. Four successful export operation/duration samples are
retained. Both isolated projects are stopped with source, backup and restored
volumes retained. The required [CI run](https://github.com/synveda/synveda/actions/runs/37895821790)
passes at `65fdc6516d140f1e988d35fb9167889179d54bc9`.
The retained restored fixture now passes a genuine distinct-PAT rotation:
the secret reference, destination digest and exact no-op receipts survive
revision 1 to 2, then fresh curator-reviewed synthetic revisions export with
first-request `completed`, exact replay and independent clone verification of
six commits and three objects per channel. Local secret revocation at revision
3 refuses both exports without moving source/remote heads; reactivation with
the same replacement at revision 4 recovers exact receipts and clones. Public
custody audit records identify each revision, all 27 baseline Git event hashes
remain intact, and a 210-event public chain verifies with 41 Git export events.
Sixteen successful and two expected rejected operation/duration samples are
retained. A new canonical paired backup of the replacement state verifies;
owned fixtures are stopped with all volumes retained. Required
[CI](https://github.com/synveda/synveda/actions/runs/37903182003) passes at
`aef89e78af9ea12a308bbf1eb4426c787bfd3b3b` after retrying a failed pinned Syft
download without weakening binary inspection.
Provider revocation now passes after the owner deletes the original PAT:
verified HTTPS observes old HTTP 401/new HTTP 200, and active sealed custody
with the revoked PAT at revision 5 refuses both public exports without moving
source/remote refs or using the independent clone credential. The working
replacement at the same reference/revision 6 restores all four exact no-op
receipts and both verified clones. The frozen 210-event public prefix and all
41 prior Git event hashes match; a 235-event chain verifies with 49 Git export
events. Eight successful and two expected rejected operation/duration samples
are retained. A new canonical paired backup of revision 6 verifies; both owned
projects are stopped with all eight volumes retained. Required
[CI](https://github.com/synveda/synveda/actions/runs/37914720349) passes at
`4a015e1ae6ecade7e3635dead83b4d2c3fe2bab8`.
Controlled outage/retry now passes with unchanged active credential revision 6
and fourth curator-reviewed synthetic revisions. Disconnecting only the owned
gateway egress interface blocks both GitHub hosts while preserving its internal
networks and sampled public readiness/authentication. Five failed requests,
including retries across a gateway restart, retain the exact prepared source,
Git head, mapping and destination digest; public audit records prepared, failed
and resumed intent. Restoring the original network attachment produces two
`resumed` exports, exact no-op replays and independent clone verification of
eight source commits and four objects per channel. The frozen 235-event public
prefix and all 49 prior Git event hashes match; a 295-event chain verifies with
69 Git events. Metrics from the two process intervals total eight successful
and five failed operations with matching duration samples. A new canonical
paired backup verifies; both owned fixtures are stopped with all eight volumes
retained. The open brief records operator preflight corrections and the exact
fault/recovery boundary.
Branch-protection preflight receives HTTP 403 for both private export branches
because GitHub requires an eligible plan; visibility and billing stay unchanged.
Another four exact no-op receipts and two clones pass. Preparation verifies a
331-event public snapshot, preserved 295-event prefix and all 69 prior Git hashes.
Fifth
curator-reviewed synthetic revisions and a separate private recovery repository
now pass append-only divergence/new-target recovery. Preflight discovered both
dedicated tokens covered all owner repositories, correcting earlier scope claims.
After explicit owner approval, saved GitHub settings restrict each token to its
own canary repository; verified HTTPS refuses cross-canary Git content access
with HTTP 404. Original custody stays active at revision 6; the new credential
is separately sealed at the exact scope/revision 1.
Two same-tree, single-parent foreign fast-forwards preserve original history and
checkpoint refs. Four public conflict refusals leave source/remote heads unchanged
and retain exact prepared intent across retries. Independent clones verify both
retained projections and refuse both foreign tips. The new Configuration version
and the existing pinned binding's revision 1-to-2 update each pass distinct
administrator review and apply. The separate new target completes both exports,
exact replays and independent clones with ten source commits/five objects per
channel. Old-target requests refuse at the Configuration boundary; the retained
diverged repository and original destination mapping stay unchanged.
A 377-event public chain verifies with 87 Git events, preserving the 295-event
prefix and all 69 prior Git hashes. Metrics across both gateway process intervals
total eight successes/six expected rejections/no errors with matching durations.
A new canonical paired backup verifies; both owned projects are stopped with all
eight volumes retained. Required
[preparation CI](https://github.com/synveda/synveda/actions/runs/37961537501) passes
at `06e994a76c587b36ffb66c847284ee6c9b5af95c`.
Prepared-receipt paired restore now passes at the active recovery target with
sixth synthetic revisions reviewed by a distinct curator and unchanged sealed
custody at revision 1/key 1. Four expected failures during interruption of only
the owned
gateway egress retain exact prepared source, Git head, mapping, destination and
Configuration; sampled public readiness/authentication, internal networks and
source/remote heads remain unchanged. The restored attachment receives no further
export request before a new canonical paired backup. Restore into a separate
empty project verifies all 426 restored audit events, original-key opening and
unrelated-key refusal. Gateway/CLI/descriptor hashes, effective Configuration,
secret metadata and issuer/tenant/subjects match without reprovisioning.
Before resumption, the complete 421-event frozen public prefix and all 99 Git
hashes at that checkpoint match the restored copy. Both exports resume the exact
intent, replay
as exact no-ops and pass independent clone verification of twelve source commits/
six objects per channel without duplication. The retained diverged destination
stays unchanged. Public verification passes 446 events; a 447-event frozen export
independently verifies, preserving the full prepared prefix and all 87 prior Git
hashes, with 105 Git events retained. Metrics across both process intervals total
eight successes/four expected transport errors/no rejections with matching
durations. Prepared and completed-state paired backups verify; all three owned
projects are stopped with all twelve volumes retained. Required
[CI](https://github.com/synveda/synveda/actions/runs/37968302068) passes at
`389e893fb3dfa0f8d22e470df8895af7b55a4cb9`. Current protection reads still return
HTTP 403 for both active recovery branches; an eligible private fixture remains
required.

Controlled live post-write response loss now passes for both channels after
seventh distinctly reviewed synthetic revisions. A fixture-only opaque TLS relay
drops the provider responses while preserving public-PKI verification; independent
reads prove both GitHub heads advanced to their exact prepared intent. The normal
gateway restart removes the fault. Both exports resume exactly, replay as no-ops
and pass independent clone verification of fourteen source commits/seven objects
per channel, with no further remote advancement. Configuration, artifacts and
sealed custody remain unchanged. A 507-event public snapshot and 508-event frozen
export verify, preserving the full uncertain prefix with 119 Git events retained.
Metrics across both process intervals record eight successes/two expected errors/
no rejections. A new canonical paired backup verifies; all three owned projects
are stopped with all twelve volumes retained. Full
[CI](https://github.com/synveda/synveda/actions/runs/37982221842)
passes at `8b2d09b09bf2ed850d9884b108c56b7cdd4eed5b`.

The pre-merge upload-timeout fix keeps metadata/discovery at 15 seconds and the
overall export at 60 seconds, with a separate 45-second receive-pack budget.
Its controlled TLS/native-Git regression reproduces the old failure and verifies
slow-response success plus unchanged metadata refusal. All fifteen adapter tests,
strict Clippy, formatting and fast repository gates pass. Live measurements remain
bound to their recorded gateway artifacts; large uploads and connection pressure
remain open.

Next qualify live old-head/force-push/deletion races on retained synthetic
fixtures; post-write paired restore remains a separate case. Published deployment,
encrypted off-host recovery, owned egress/retention, large-export deadlines and
gateway connection pressure remain open. FLOW-8 remains open for those provider/
deployment checks.

CTX-6 now has an exact-role tested deterministic Claude checkpoint/restart path, a passing source demo, direct capture-candidate and scoped retention probes, and a passing create/read/use/capture policy matrix including revocation and foreign-tenant comparisons. Four predeclared synthetic task probes pass in the fresh-database 23-scenario product suite: 12/12 Session facts and four exact Knowledge bodies retained, provenance intact, local assisted preview p95 below the 500 ms guard. A separate combined-mode gate preserves checkpoint source attribution and exact required Knowledge in both off and conservative modes, omitting optional restart text under a tight shared budget. An opt-in export now prepares the actual paired synthetic ContextRun blocks against a fixed JSON-answer rubric without calling a model, and a capped no-tools runner passes a fake-client end-to-end test. This does not measure model task success or provider usage. A live proprietary-client run remains open. CTX-8's conservative path is implemented and its optional learned backend has a no-go promotion decision. An isolated hostname handoff and resolver check passed without resetting retained interop state, and the original mapping was restored. The pinned product source image built on 2026-09-29 after official Cargo index/archive access recovered. Fresh CTX-6/CTX-8 Compose/browser acceptance and held-out model quality remain open. Next rerun paired deployment checks, then the bounded factual/model and live Claude probes when credentials and spend permission are available. The open briefs hold the exact evidence and limits.

## Phase 4 — Clients and operations

- [ ] [ADPT-4: Python & TS SDKs](ADPT-4.md) — open
- [ ] [ADPT-5: Source-format converters](ADPT-5.md) — open
- [ ] [ADPT-6: LlamaIndex memory adapter](ADPT-6.md) — open
- [ ] [ADPT-7: Microsoft Agent Framework context provider](ADPT-7.md) — open
- [ ] [ADPT-10: Harness-native memory coexistence](ADPT-10.md) — open
- [ ] [ADPT-11: Agent SDK session-store adapters](ADPT-11.md) — open
- [ ] [ADPT-12: LangGraph memory adapter](ADPT-12.md) — open
- [x] ADPT-8: Observation that survives a session that does not wait — delivered
- [x] ADPT-9: GitHub Copilot CLI adapter — delivered
- [ ] [PRMT-3: Prompt experiment evidence](PRMT-3.md) — open
- [ ] [SKIL-5: Authentic Skill usage reporting](SKIL-5.md) — open
- [ ] [MEM-7: Identity stitching](MEM-7.md) — open
- [x] MEM-8: Source lineage and lifecycle invalidation — delivered
- [ ] [MEM-9: Inbound Git source reconciliation](MEM-9.md) — open
- [ ] [MEM-10: Governed scheduled consolidation](MEM-10.md) — open
- [ ] [MEM-11: Typed business entities and relationships](MEM-11.md) — open
- [ ] [FLOW-9: Git bridge — GitLab and Bitbucket providers](FLOW-9.md) — open
- [x] SKIL-6: Verified procedure improvement candidates — delivered

MEM-11 follows [ADR-0164](../adr/adr-0164-typed-business-entities-from-standard-vocabularies.md),
accepted on 2026-11-20 and amended the same day. Entity classes and business
links, each enabled per scope by governed Configuration, are in source: links
are reviewed commands over migration `0020` with a bitemporal read. Links in
recall and traversal, mention resolution, export and the pilot remain, and the
[brief](MEM-11.md) gives the next action.

The 2026-10-14 context increment on `codex/context-memory-improvements` repairs
saved delivery admission (ADR-0141), adds bounded typed revision claims
(ADR-0142), preserves exact applicability/exception passage groups (ADR-0118
amendment), and adds authorized Inspector health (ADR-0143). The fresh 26-scenario
product suite passes with existing quality floors and all six trust bounds at
zero; affected public-API, Rust, console and SDK checks pass. The MEM-8 brief
records exact source/patch identity, measured token/latency boundary and remaining
work. ADR-0144 adds private all-mode delivery dependencies at additive head
`0004`, exact authored/Skill replay and addressed item-erasure copies. The expanded
31-scenario suite, prior-head migration/authority checks, genuine pgvector
0.8.2–0.8.6 profiles and private-manifest RLS/tamper checks pass. Complete source
withdrawal, admission ordering and durable cleanup were open at that checkpoint.
ADR-0145 adds exact frozen stored-policy replay before process refresh.
Accepted ADR-0146/0147 qualify Session and actual ImportArtifact withdrawal,
suppression, concurrent admission and bounded fenced cleanup. ADR-0148/0149 add
governed local/private Git reconciliation with complete observations, stable
provider identity and targeted freshness. ADR-0150 supplies grounded TaskState,
replacement checkpoints and explicit cross-Session handoff. ADR-0151 at additive
`0010` completes authenticated outcome custody, exact deterministic Procedure
appends, frozen independent qualification and separate normal publication review.
Historical derivation is independently authorized and participates in holds,
source suppression, erasure and interrupted receipt recovery. MEM-8 and SKIL-6
are delivered; their current contracts and executable matrix are in
[context memory](../integrations/context-memory.md) and
[Procedure learning](../integrations/procedure-learning.md).

Controlled acceptance passes 125 lifecycle/source/context cases, including nine
Procedure, 24 ContextRun, two health and 14 real-Git/controlled-HTTPS cases. The
separate serial Capture preflight fence, 66 ordinary RLS and five administrator
tamper checks pass. Thirty-five serial epoch cases preserve exact retained
`0009` bytes; genuine pgvector 0.8.2–0.8.6 qualification, generated
SQLx/OpenAPI/clients, strict Clippy, Rustdoc, console and adapter regression pass.
The 40-scenario product inventory preserves all six zero-tolerance trust gates
and baseline floors. The fresh [Iris demo](../integrations/iris-domain.md) composes
actual Git, reviewed definitions, a real CLI receiving preview, fixed local
runner cases, exact-root removal and an independent survivor. Local encoding
counts do not establish provider usage, cost or live model quality.

CPR-27's OKF adapter uses maintained `noyalib` 0.0.57 with explicit inert-YAML
limits under the [ADR-0087 amendment](../adr/adr-0087-okf-v0-2-exchange-boundary.md#yaml-dependency-remediation-2026-10-14).
The selected graph removes both `serde_yaml` and `unsafe-libyaml`; all unchanged
`cargo deny check` advisory, licence, ban and source gates pass. Focused boundary
fixtures preserve prior artifact/bundle/Knowledge identities and scalar types,
reject hostile expansion/tags and pin deterministic export/reimport. No advisory
or licence exception was added; published-release qualification stays separate.

MEM-9's separate live private-source check remains open. Existing secret reuse
is owner-authorized; the saved profiles are expired and the retained inbound
credential file/deployment reference has not been located. Next provide that
reference, provision the correct `source_read` custody through normal authority
and qualify the owned canary without publishing its token. CTX-6/CTX-8 retain
separate live vendor/model/deployment qualification; implementation does not
establish those claims. No paid provider or external publication was performed.

FLOW-9's provider decision is [Accepted ADR-0161](../adr/adr-0161-gitlab-bitbucket-and-self-hosted-git-providers.md)
(2026-11-01); no runtime change has landed. Next implement export to GitLab.com
and Bitbucket Cloud, then inbound through the Git protocol v2 one-object reader,
then the self-hosted hosts. No provider is claimed until its credentialed canary
passes against an owner-authorized synthetic private repository. Those canaries
need the token kinds and licences the brief lists, and must settle Bitbucket
Cloud restricted-branch pushes and GitHub Enterprise Server token
authentication.
- [ ] [OPS-5: Backup/restore & DR](OPS-5.md) — open

OPS-5 / CPR-45 under Accepted ADR-0154 selects pgBackRest PITR for bundled
Compose PostgreSQL 17, where one WAL stream covers both the product and
Keycloak databases. The source lifecycle now has these pieces:

- `pitr-seal` seals a custody generation with a separate custodian key
  (`synveda kms custody`, purpose `recovery.custody`) once per change to an
  escrowed entry, while writers are stopped and a full backup is bound to it.
- Scheduled `pitr-backup` runs without that key and binds each backup to the
  current generation with KEK-keyed pgBackRest annotations; it refuses when
  an escrowed entry has changed.
- `pitr-mark` records named restore points once a bound backup exists.
- `pitr-restore` restores into a fresh project. It selects the newest backup
  bound to the generation that ends before the target. Before any target
  change it proves the binding, WAL contiguity, a clean verify of that
  backup, and image, tenant and repository binding; after promotion it
  proves replay reached the planned WAL. It runs with archiving off and leaves a guard that
  blocks archiving into the source repository.
- `kek-rewrap` replaces the KEK by compare-and-set with content-free audit.
  With PITR it refuses: `pitr-seal` replaces the KEK inside its writer stop.
  A ceremony that fails before its backup is bound stays recorded, fencing
  the writers, until a rerun with the same inputs finishes it from the
  recorded position.
- `pitr-drill.sh` restores into a disposable target, then runs `pitr-verify`,
  a `verify` of every retained backup, outside the timed restore, and then
  one per superseded repository path the operator presents. It records
  each result, the restore's duration and generation age.
- `pitr-expire` runs 14-day time retention only after a passing drill at most
  eight days old that verified every superseded path it trims, spends that
  pass, and then requires the window's anchor, newer backups and contiguous
  WAL from the oldest retained backup to the newest backup's stop WAL to
  remain. It trims each superseded path the same way, and removes them all
  once the current path alone covers the window, confirming each removal
  before its record becomes a tombstone.

The work also fixed a latent `pgbackrest` role default in the existing backup.
Deterministic Rust, store, planner and fake-Docker lifecycle tests pass, as
does the full Compose gate. A 2026-10-22 local two-point rehearsal used the
real `pitr` image, local TLS S3, product schema, tenant keys and audit, and a
stand-in identity database. It restored `point-1`, `point-2` and `latest`
with an equal frozen audit prefix and verified appends. It rewrapped the KEK
and refused eight faults before target state changed. A later local
application drill ran the real Compose actions with the full graph. It
restored `point-1` and `latest` into fresh projects with the exact audit heads
and browser login in 391 and 439 seconds, and lost only the unarchived writes.
It passed public-API reads and an audited write. The product's demo verifier
failed on both targets because its client receipt lives on a state volume
that a restore into a new project leaves empty. A receipt-free
`restore-acceptance` check now replaces it there. On 2026-12-21 it passed
live on a source, on an empty state volume and on a target restored by PITR
from a local S3 store; that run also fixed a `pitr-backup` that refused to
start before the first mark. The first `pitr-drill.sh` failure came from
Compose `up --wait` naming a single one-shot bootstrap; both restore paths now
run the bootstraps to their exit status. The application drill also found and
fixed Docker Engine 29 network drift and a `pitr` image-target race. A
2026-12-21 live rerun confirmed the one-shot fix, then failed because Keycloak
realm convergence passed 23 seconds after its health budget, and it could not
remove its target while the restore kept the project lock. Every start that
creates the convergence container now has a 15-minute start period, and `down`
or `reset` takes over a lock kept after a definite Docker failure; a
2026-12-22 rerun then passed and removed its target. The `pitr` image now pins
pgBackRest 2.60.2. Both local rehearsals passed on it, and a live drill
restored a generation that 2.59.1 wrote. A 2026-12-23 rehearsal of custody
generations sealed a generation through Compose, bound a scheduled backup
without the custodian key, and restored a mark from it through
`pitr-drill.sh`; generations sealed before then cannot be restored and must
be moved out of the custody root. The pinned local S3 server enforced
compliance-mode object lock in a probe. The store was not off-host. The live
gate needs an owner-selected bucket, custodian, RPO/RTO and isolated target,
then the full public-API application restore. The OPS-5 brief has the exact
commands and the unmet criterion. ADR-0122's CNPG route remains separately
unqualified.

- [ ] [OPS-6: Upgrade and rollback discipline](OPS-6.md) — open

OPS-6 / CPR-45 / OPS-11 under Accepted
[ADR-0156](../adr/adr-0156-quiesced-release-upgrade-and-restore-rollback.md)
now set one upgrade contract. The [upgrade guide](../UPGRADING.md) holds the
closed compatibility table and the recovery direction for every phase. Each
upgrade is a planned interruption, and rollback after DDL means a restore. In
source:

- the migrator drains gateway and worker sessions before changing an installed
  schema;
- lock waits are bounded server-side;
- every failure names its phase and SQLSTATE;
- Helm sizes the drain from the shutdown grace;
- the evaluation launcher gains a resumable
  `./synveda-compose upgrade <backup-id>`.

The full exact-role epoch suite passes (48 of 48, five new). The
[published v0.4.6 → v0.4.7 drill](../../demos/evidence/ops6-published-upgrade-drill.json)
used the published bundles and images with the candidate launcher on one
Linux Docker VM. It upgraded a four-person public-API dataset with every
tenant digest and the frozen 313-event audit prefix unchanged. It survived an
injected lock wait, a killed migrator, a competing migrator and a PostgreSQL
restart, each rolled back, then rolled forward. It showed the previous binary
refusing the new schema, and restored the pre-upgrade set with the v0.4.6
bundle exactly. A clean run took 384 seconds, with a 377.9-second readiness
gap; Keycloak's restart took 353 seconds of that.

v0.4.8 ships the drain, the bounds and the command. The
[published v0.4.7 → v0.4.8 drill](../../demos/evidence/ops12-048-upgrade-drill.json)
(2026-11-05) ran them with both releases' own launchers on one Linux arm64
Docker engine. A held table lock stopped `0014` within 10 seconds, and a
planted gateway-login session held the drain for 120 seconds. Each refused
without loss, and the same command then resumed. v0.4.7 refused `0018`, and
the v0.4.7 bundle restored the pre-upgrade set. A clean run took 230 seconds,
with a 225-second readiness gap. Its v0.4.7 installation was fresh, so it
drilled the portable lineage.

The [published-lineage drill](../../demos/evidence/ops6-published-lineage-drill.json)
(2026-11-07) took a fresh v0.4.6 to v0.4.7 with only the published commands,
then to v0.4.8 with the `upgrade` command, and repeated the same refusals,
stamp repair, restore and resume on that lineage. It also ran the DBA's
pgvector catalogue update.

The [published v0.4.8 → v0.4.9 drill](../../demos/evidence/ops12-049-upgrade-drill.json)
(2026-11-18) repeated the lock-bound and writer-drain injections, the
refusals, the stamp repair and the restore from a fresh v0.4.8. A clean run
took 303 seconds, with a 300-second readiness gap. The
[published v0.4.9 → v0.4.10 drill](../../demos/evidence/ops12-0410-upgrade-drill.json)
(2026-11-19) retried a failed realm convergence within one upgrade and
recovered one held past the launcher's limit without `stop`. The
[published v0.4.10 → v0.4.11 drill](../../demos/evidence/ops12-0411-upgrade-drill.json)
(2026-11-25) ran the open transition: after a writer-drain refusal and
lock-bound refusals in `0020` and `0021`, the same command completed, and
v0.4.10's worker, check and migrator refused every open state. A clean run
took 235 seconds, with a 233-second readiness gap. The
[published chart pair](OPS-6.md#published-v048-to-v049-chart-pair-on-kubernetes-2026-11-19)
ran on Kubernetes on 2026-11-19. v0.4.12 publishes the read-only check that
refuses every open transition, and the launcher's message after a failure in
`migrating` follows it. The
[published v0.4.11 → v0.4.12 drill](../../demos/evidence/ops12-0412-upgrade-drill.json)
(2026-11-26) drilled that message after a boundary-lock refusal, with the
check passing, and found that v0.4.11 accepted the upgraded database although
the launcher says it cannot serve it. A clean run took 250 seconds, with a
248-second readiness gap. In v0.4.13, the launcher's completion and
`migrated` messages, and a preparation failure on a resume from `migrating`
or `migrated`, state only the direction. The
[published v0.4.13 → v0.4.14 drill](../../demos/evidence/ops12-0414-upgrade-drill.json)
(2027-01-01) printed those messages from published bundles, the preparation
failure only on a resume from `migrated`. A clean run took 283 seconds, with a
281-second readiness gap. The
[latest OPS-6 upgrade checkpoint](OPS-6.md#published-v0413-to-v0414-pair-2027-01-01)
lists the remaining gates:

- a published drill, on a pair that runs a migration, of the launcher's
  refusing branch, a refused writer drain and the check over a transition
  left open on the old ledger;
- a launcher route back to the installed release without a restore when
  nothing committed;
- a same-mode Kubernetes restore, an upgrade overlay rule and a replica
  order, found by the
  [published chart pair drill](OPS-6.md#published-v048-to-v049-chart-pair-on-kubernetes-2026-11-19),
  and a Kubernetes rollout against an open transition;
- the published lineage;
- the off-host recovery set;
- an owner-sized dataset;
- an upgrade that stays within the owner's 30-minute maximum outage
  (chosen 2026-12-20).

- [ ] [OPS-7: Gateway horizontal scale](OPS-7.md) — open
- [ ] [OPS-13: Capture retry and provider backpressure](OPS-13.md) — open
- [ ] [OPS-14: Request limits and tenant usage budgets](OPS-14.md) — open
- [ ] [OPS-15: Operational signals and recovery runbooks](OPS-15.md) — open

OPS-13 owns PR-05. ADR-0158 and additive migration `0016` now give Capture a
database-time retry deadline, a closed failure classification (only provider
timeouts, connection loss, 429, 503/529 and 408/500/502/504 retry; everything
else closes after one attempt), deterministic jittered backoff bounded by five
attempts and a cycle age, an installation-wide provider-slot lease reserved in
the claim transaction, and a `SessionWrite`-governed, audited manual retry
that never resets the attempt fence. Exact-role source tests and a local
three-process drill passed: the ceiling of two held through owner SIGKILL,
lease expiry, 429, 503 and a client timeout, with one candidate per batch.
A source-image, one-node disposable Kind drill then held the same ceiling
across one combined and two Capture-only pods, refilled a force-deleted
owner's slot after one 60 s lease and retried a 429 and a 503 once each. The
provisional values await owner adoption; a loaded queue-age objective remains
open.

OPS-14 owns PR-07. ADR-0159 and additive migration `0017` now give one
gateway process enforced request admission and durable tenant usage. Every
catalogued route declares one of six cost classes. Login-plane requests and
credential failures spend a per-source budget before any credential is read,
with forwarded addresses believed only from loopback, private and link-local
proxies by default. After verification and before the tenant lookup, each
request spends independent principal and tenant rate budgets and takes
bounded principal, tenant and process concurrency; refusals are one
`rate_limited` 429 with `Retry-After` 1–60 s, and `observe` mode is the
rollback. Stored Session event bytes and created ContextRuns are charged
once, per database UTC day, by the transaction that accepts them; `GET
/v1/usage` and expiring narrowing-only overrides are Cedar-governed and
audited. Exact-role store and gateway suites cover independent budgets,
refusal before database work, unverified credentials that allocate no
identity, permits held across body extraction and released on cancellation,
exactly-once charging under duplicates, replay and concurrent completion,
governed foreign-tenant isolation, observe mode and restart. In a paired
same-machine run, 24 adversarial clients in one tenant raised another
tenant's append p99 to 155–247 ms and saturated the pool without limits;
with the enforced defaults it stayed at 49–107 ms with the pool saturated
under 1% and no refusal of the measured tenant
([evidence record](../../demos/evidence/ops14-request-limits-source-acceptance.json)).
Provisional values await owner adoption; declared-envelope load and
cluster-wide fairness, which needs a distributed limiter store and OPS-7
cross-pod evidence, remain open.

OPS-15 owns PR-10's SLIs, alerts, release markers, tenant-safe diagnostics and
exercised runbooks. Raw Prometheus/OTLP signals and an optional private
Collector do not establish an on-call or SLO contract. Backend, retention,
thresholds and response ownership remain to be selected before paging.

The 2026-09-30 Rust review found no enforced tenant/pack envelope for the
serial all-tenant policy sweep within its five-second deadline. Next measure
that sweep at a declared maximum and preserve fail-closed Cedar behavior
while isolating failures. Active-tenant and per-tenant stored-pack counts are
now exported without tenant or pack labels beside sweep duration/outcome; no
supported work limit is yet enforced. A manual exact-role 32 × 4 local probe
passed the five-second sweep deadline: cold 0.353 seconds, slowest unchanged
0.026 seconds across five passes, and all-pack revision 0.324 seconds. It had
no request traffic, cross-pod propagation or fault injection and does not
qualify a production envelope or isolate a failed tenant. Proposed ADR-0131
maps the request, core-worker and Apalis tenant-lease checks needed for safe
failure isolation; the global ADR-0127/0128 lease remains authoritative. The
source gateway now retries deployment-key provisioning and unwrap checks
within five-second attempts, keeps readiness closed until both key and policy
convergence succeed, and emits content-free key-ready/attempt metrics. An
exact-role process test proves timeout, retry
recovery and wrong-KEK refusal. Live OIDC/KMS faults and cross-pod key rotation
remain unqualified; a disabled KMS still permits bearer-only readiness.

OPS-7 has a first single-process drain slice under ADR-0124: SIGTERM withdraws
gateway readiness and new request admission before HTTP stops, preserves the
authority sentinel until admitted work drains, and exits inside the configured
bound in an isolated exact-role subprocess test. ADR-0125 then closes the
startup/recovery window between database authority and first stored Cedar
policy-pack convergence by binding readiness and requests to one authority
generation. The chart still pins one gateway and one combined worker by
default, with Recreate updates. Durable
login state is now a source candidate under ADR-0126: additive `0003` stores
sealed, hash-selected one-time rows with database TTL and atomic consumption;
isolated mock-IdP tests complete OIDC login and CLI handoff across independent
gateway instances, and 25 exact-role epoch tests pass. ADR-0127 adds a
provisional 30-second gateway policy lease: a complete successful bounded
sweep renews it, while failed/time-out sweeps do not; expiry withdraws HTTP
admission/readiness and cancels in-flight work. Source route and isolated
two-engine compilation tests pass. ADR-0128 extends the provisional lease to
core and optional Apalis workers; synthetic tests cover core readiness,
cancellation and bounded join. A one-node Kind Helm drill passed baseline
database failover and direct three-pod JSON/CLI login handoff with replay
refusal. Two audited test-pack revisions compiled on all three pods with
maximum database-timestamp-to-metric lags of 1.065 and 4.945 seconds at
light load. A public governed Configuration and project-scoped review grant
then selected a test pack: all three direct pod requests changed from permitted
`ScopeUpdate` to revision-specific 403 after a restrictive edit, with a
maximum database-timestamp-to-denial lag of 5.259 seconds; repeat denials
held, the binding was disabled and the grant revoked. The chart returned to
one gateway. A separate audited, test-only invalid Cedar pack left database
authority ready while all three gateways recorded failed refreshes; 486 paired
authenticated/readiness samples saw all close by 28.996 seconds and recover by
45.747 seconds from baseline after pack removal. This is one-node light-load
evidence, not a production traffic bound. A further live claimed-Capture drill
held the extractor, expired the worker's policy-only lease and saw readiness
withdrawn and the first provider call cancelled after 28 seconds. After pack
repair and fenced lease reclaim, the second call produced one durable candidate
in two attempts, with no candidate before the retry completed. This remains
one-node/one-worker evidence, not multi-worker ownership or exactly-once
provider effects. A second Kind probe temporarily ran two core workers,
deleted the one owning a blocked Capture claim, and observed the other remain
ready while the cancelled claim was reclaimed by a different pod. Two attempts
still produced one candidate after the second provider call completed. This
qualifies one Capture owner-pod loss only; Knowledge indexing can duplicate
external embedding calls and directory pull still lacks a cross-worker pass
owner. ADR-0129 therefore retains one combined worker and adds a closed
capture-only runtime profile. The source profile runs the same authority and
policy gates without maintenance tasks or embedder/KMS configuration; focused
subprocess acceptance passes. The source Helm chart now keeps the combined
worker singleton and accepts zero to two additional capture-only pods, counting
each database pool in the bundled/CNPG budget. A source-image, one-node Kind
run proved three distinct Capture claims across those pods. Deleting one
capture-only owner cancelled its provider call; two surviving calls completed,
a different pod reclaimed the expired claim, and all three batches held one
candidate each after four provider calls. A separate provider 503 retried once
and completed with one candidate. The harness restores the default chart
values. This is Capture-only evidence, without a provider-wide quota,
sustained traffic or cross-node/rolling-upgrade proof. The drill also
exposed a CNPG chart bootstrap defect: PUBLIC
CONNECT had been revoked on `postgres` without restoring it for CNPG's reserved
`streaming_replica` role. A retained standby stayed unready after promotion;
the disposable cluster recovered after a narrow operator grant. The source
chart now grants only that reserved role in the required administrator Job,
after CNPG creates it. A fresh chart-rendered two-instance cluster passed
bootstrap and replica restart with PUBLIC and product maintenance access still
closed; contract checks and an operator repair note cover retained clusters.
The retained release then upgraded to the fixed source image and completed its
administrator bootstrap with two ready CNPG instances. A crash-style second
primary loss promoted the other instance and recovered 2/2 readiness; the
three-gateway login, policy-reload and restrictive-decision probe passed after
promotion, then exact saved Helm values restored the published image baseline.
A normal pod delete had first waited under CNPG's 30-minute termination grace
with failover pending, so this does not qualify planned switchover or timed
recovery. Other worker-family ownership, in-flight process/load, key rotation, multi-node loss
and rolling acceptance remain open in the brief.
Scope, grant, identity and Configuration decisions already use fresh
request-time database rows and exact-shape Cedar fragments; a generic
cross-process entity invalidation bus is not presumed necessary.

- [ ] [OPS-11: Small-team Kubernetes release](OPS-11.md) — open
- [ ] [OPS-12: Consumer installation and harness setup](OPS-12.md) — open

OPS-11 also records the [issue #71 Helm parent-chart compatibility plan](OPS-11.md#issue-71-helm-parent-chart-compatibility-plan),
prepared with GPT-6 Astra at max reasoning. The strict root schema currently
admits the optional shared `global` object while preserving unsupported-setting
refusals. The canonical packaged-parent regression fails before the fix and
passes on Helm 4.2.3, including enabled Keycloak and unchanged manifests.
Focused contract checks, `make check-fast` and `make chart-lint` pass.
All deployment components pass after rerunning the full convergence suite
with its temporary loopback listener permitted; the restricted aggregate's
environment failure is recorded in the brief. The fix is included in the
published v0.4.5 chart. OPS-11 remains open.

OPS-11 records the [issue #73 managed PostgreSQL extension ownership plan](OPS-11.md#issue-73-managed-postgresql-extension-ownership-documentation),
prepared with GPT-6 Astra at max reasoning. The configuration and operations
guides now distinguish trusted administrator-owned extensions from ordinary
migration, explain bootstrap session identity and give Azure/RDS provisioning
and refusal diagnosis. Fast checks, the focused reproducible chart-packaging
test and diff checks pass; Astra's source/diff review finds no actionable gaps.
The guides ship in v0.4.5. Managed-provider qualification and OPS-11's open
state remain unchanged.

OPS-11 records the [issue #74 KMS key backup warning plan](OPS-11.md#issue-74-kms-key-backup-warning-before-installation),
prepared with GPT-6 Astra at max reasoning. Four Helm guides now require an
encrypted offline backup before key use and explain key loss and Secret
replacement. Fast checks, the focused reproducible chart-packaging test and
diff checks pass. The guides ship in v0.4.5; OPS-11's qualification and open
state are unchanged.

OPS-11 / CPR-45 now records the [issue #72 extension compatibility plan](OPS-11.md#issue-72-postgresql-extension-compatibility-plan)
and [Accepted ADR-0140](../adr/adr-0140-finite-pgvector-catalogue-profiles.md).
That change admitted exactly pgvector 0.8.2, 0.8.3, 0.8.4, 0.8.5 or 0.8.6
with separate reviewed catalogue fingerprints; bundled packages and fresh
creation were then pinned to 0.8.6 (ADR-0153 now adds and defaults to 0.8.7). All existing member bounds, owner/role/schema proof, Cedar, forced RLS
and audit remain. Published migrations and application fingerprints are unchanged.
CLI preflight proves roles/targets; migration/runtime proves extensions.
The [Azure reuse walkthrough](../../deploy/helm/synveda/examples/README.md#reuse-existing-services-on-azure)
supports the existing AKS/external-service and VM/Compose recipes. Azure's
advertised 0.8.2 now fits source version admission, but catalogue/authority,
TLS and recovery still require independent proof. Published v0.4.5 includes
this finite version admission. No live Azure/Entra qualification is claimed or
required for this source implementation.

Fresh SQLx prepare/check passes; four extension-authority query hashes were
reviewed with unchanged parameter/result descriptions. Genuine upstream native
0.8.2, 0.8.3, 0.8.4 and 0.8.5 each pass seven Knowledge store tests, all six
API lifecycle cases and all four schema/native cases. The default unfiltered
0.8.6 wrapper passes its workspace, serial authority/audit/lifecycle checks,
all 29 live epoch cases and final readiness refusal. Successful fixtures clean
their owned resources.
Formatting, strict store/CLI/gateway Clippy, fast/dependency gates and the
aggregate deployment/chart/CI gates pass, including 23 onboarding, 45 convergence
and 53 CI tests, plus actionlint 1.7.7. The repeatable closed fixtures are
documented in DEVELOPMENT and run in Rust CI; local proof
is macOS ARM64/OrbStack source acceptance. The earlier CPR-17 current-head
archive/search correction and FLOW-8 live explorer refresh remain in
[PR #75](https://github.com/synveda/synveda/pull/75) with their assertions preserved.
The prior Rust CI failure reproduces a nanosecond fixture mismatch; the corrected
persisted-time fixture passes all six lifecycle cases with explicit microsecond
assertions. Next review the completed profiles and hosted PR checks; no local
source-validation blocker remains. Supporting
0.8.2 is controlled-evaluation compatibility: known HNSW maintenance fixes in
0.8.3/0.8.4 and the IVFFlat fix in 0.8.7 are absent upstream. Patched artifact,
retained-data transition/recovery and provider qualification remain open in
OPS-11; these source checks do not establish production support.

OPS-11 / CPR-45 now admits customer-operated PostgreSQL 14, 15, 16, 17 and 18
under [Accepted ADR-0152](../adr/adr-0152-postgresql-14-to-18-portable-lineage.md):
one build detects the server major, fresh installations run a byte-pinned
portable baseline, retained PostgreSQL 17 databases converge through `0011`,
Knowledge reads no longer use views, PostgreSQL 14/15 authority follows their
role-inheritance semantics and `synveda db setup-sql` renders the DBA script.
Bundled images, backup/PITR and the shared-Keycloak Compose row stay on
PostgreSQL 17. The [OPS-11 checkpoint](OPS-11.md#postgresql-1418-compatibility-checkpoint-2026-10-18)
records the exact matrix, retained-data, isolation and performance evidence and
the remaining Compose and provider limits.

OPS-11 / OPS-6 / CPR-45 now default to patched pgvector 0.8.7 under
[Accepted ADR-0153](../adr/adr-0153-default-to-patched-pgvector-0-8-7.md)
(CVE-2026-103484). Bundled Compose/PITR, Helm, CNPG, `db setup-sql`, reset and
every per-major fixture install the provenance-checked PGDG 0.8.7 package.
Two 0.8.7 catalogue profiles were measured on clean 14–18 installations. The
0.8.2–0.8.6 profiles remain as a legacy exception until 2027-01-31, with named
scope and owners. The closed `pgvector-transition-*` tasks prove the retained
ceremony on both schema lineages: package swap on the same volume, rolled-back
interruption, DBA catalogue update, prior-build refusal, restart and cold-copy
restore. No schema migration was needed. The
[OPS-11 checkpoint](OPS-11.md#patched-pgvector-087-checkpoint-2026-10-21)
records the evidence; hosted CI passed all 30 checks on [PR #97](https://github.com/synveda/synveda/pull/97),
including Kind on the new CNPG base. Native ARM64, published images and the
release drill, and providers remain open.

OPS-11 / CPR-45 now prepare one enterprise route: the customer's own PostgreSQL
14–18 and OIDC provider on the existing chart, with one gateway and one worker.
The [deployment contract](../DEPLOYMENT_CONTRACT.md#postgresql-compatibility)
separates source, released, protocol, provider and recovery support. Published
v0.4.7 admits PostgreSQL 14–18; v0.4.6 and earlier support 17 only. It also lists upstream
end-of-life dates; 14 ends on 12 November 2026 and 19 stays refused. The
external/external starter case takes `POSTGRES_MAJOR=14–18`. It provisions a
genuine server only through the rendered DBA script and checks five refusals
before Helm. It then enforces NetworkPolicy and verifies retained reinstall and
ordinary role authority. CI runs it on 14. The
[OPS-11 checkpoint](OPS-11.md#enterprise-external-postgresql-and-oidc-route-2026-10-22)
records local evidence. Live qualification needs the target inputs listed in
the [portability guide](../../deploy/helm/synveda/PORTABILITY.md#first-enterprise-target-external-postgresql-and-oidc).

The 2026-10-03 OPS-11/OPS-12/OPS-8 candidate under Accepted ADR-0137 adds native
repeatable Kubernetes preparation, packaged customer recipes, mode-specific
storage refusal, prerequisite checks, private human admission, readiness tests
and allowlisted diagnostics. CPR-8/CPR-39 regenerate registry-backed manual
Codex/Copilot choices and distinguish browser access, setup confirmation and
authenticated Session evidence. The guide carries shared and loopback first-use
review paths. [Local validation](../../demos/evidence/ops11-first-install-source.json)
is separate from immutable v0.4.3 and hosted release proof. The owner's
2026-10-04 OrbStack target passed packaged local installation with namespace-only
RBAC, dedicated 37Gi storage, real browser authentication, native CLI MCP
Knowledge/context/source delivery and retained uninstall/reinstall. The
[OrbStack record](../../demos/evidence/ops11-orbstack-first-use.json) labels its
source/image bytes and excludes shared ingress, real vendor loading and human
timings. `make chart-package` removes manual source packaging steps. ADR-0100's
accepted amendment makes a pending sample Configuration resumable and exposes
effect-actor separation. The owner-approved
[reviewed continuation](../../demos/evidence/ops11-orbstack-reviewed-resume.json)
now passes both original Configuration effects through a separate normally
invited operator, then Capture, distinct Knowledge/Skill review/apply, pinned
binding, revision/source Context, safe replay and audit verification. Temporary
provider administration was removed. Selected PR checks pass at `97c12bc1`;
three unfamiliar engineer participants remain unavailable. The owner authorised
0.4.4 as controlled evaluation with those trials explicitly pending. Archive
guides carry matching version/source pins and source-bound outside links under
ADR-0137, without editing the original chart tools or dependency.
The [current checkpoint](OPS-11.md#orbstack-local-acceptance-checkpoint-2026-10-04)
owns the exact next action. Both features remain open. The controlled evaluation
v0.4.5 release passes
exact-source full main-push CI, the nonpublishing drill and tagged publication
at `5c450bffdb7b61ff5a76eb3f18a213b4253fa7ed`; the
[release record](../../demos/evidence/ops12-045-controlled-release.json) retains its proof.
Next recruit the three guide-only trial participants and qualify shared
first-human/HTTPS admission separately. Setup time, shared platform support and
production readiness remain unclaimed.

OPS-12 / ADR-0132 requires source installers to verify the signed checksum
inventory with a trusted GitHub CLI, fixed publisher/workflow/tag/runner policy
and expected source commit before remote code execution. Real macOS verification
of v0.4.3 rejects wrong tag/source and corrupted inventory; wrong-source
reinstall retains the installed manifest. Native Windows verifier-policy and
pre-execution refusal fixtures now pass on both hosted architectures. These
fixtures do not qualify Windows real issuer login or signed future publication.

Clean source `f433eb1719bc58b5f36b0516bedf71e886d23185` passed all 23 jobs in
[full CI](https://github.com/synveda/synveda/actions/runs/36765529532) and the
same-source [nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36765540733)
(fifteen jobs passed, final publication skipped). All six native clients and
both native Linux full Compose/Helm drills passed, including four ownership
modes, three-row migration reruns, outage/reinstall recovery and restricted
local browser login/logout. First-party notice bytes/hashes pass in native
archives, charts, plugin packages and all six Synveda image targets.
[Independent evidence](../../demos/evidence/ops12-source-qualification.json)
verifies the original assembled checksum inventory, all 31 payloads and every
same-run native/deployment report; no earlier run supplies evidence. Dry-run
registry-copy and anonymous public-pull steps were skipped. OPS-11/OPS-12 and
the production verdict remain open; no tag or release was published.

Published v0.4.3 product SBOM inspection found no identified Cargo, Cedar or
SQLx packages on either Linux architecture. Rust dependency coverage is the
next release-security gate. Complete third-party notice/SBOM review,
vulnerability and publisher incident policy, OS signing, real issuer/harness
acceptance and support-window ownership also remain open. The
[OPS-12 brief](OPS-12.md) owns the exact evidence and next action.

[ADR-0133](../adr/adr-0133-embed-rust-dependency-inventory-in-release-binaries.md)
now embeds pinned Rust metadata in product/browser images and requires actual
OCI subject/hash and Cargo-content checks during candidate creation and assembly.
[Local native ARM evidence](../../demos/evidence/ops12-oci-rust-sbom.json)
contains 351/295 distinct Cargo identities and an ordinary-binary refusal.
Clean OCI source `3beeb1cb` passed all 23 CI jobs and 15 nonpublishing Release
jobs, with final publication skipped. [Retained verification](../../demos/evidence/ops12-oci-source-qualification.json)
binds the original 31-payload inventory, six native client reports, both
Rust-bearing image report sets and complete Compose/Helm evidence to that source
and run. Native archive SBOM qualification and broader dependency coverage
remain open under OPS-12.

The following native archive source slice extends the same locked metadata
contract to all six client and both server archives. Every final Rust executable
needs its own hash-bound SPDX document; all 20 report/document sidecars are
required in the release checksum and publisher inventory. Local macOS ARM client
and stripped server checks pass, including private client execution, while the
clean-source gate refuses the local dirty reports. Full hosted qualification of
this new source remains the next action. Non-Rust coverage and release-security
policy remain open; [OPS-12](OPS-12.md) owns the exact boundary.

Native source qualification remains open. The `c535d4f4` runs were cancelled
after a regression test reproduced a Windows CRLF lockfile-reader defect.
Correction `668a3f96` passed native Linux archive checks, but its Windows x64
SBOM check refused pinned Syft's actual `\synveda.exe` file spelling after all
11 packaged-client checks passed. The validator now requires that exact Windows
root-relative name, while retaining the single-file SHA-256 and Cargo checks;
foreign, nested and drive-qualified paths refuse. All 27 CI-tooling tests pass.
The `aea91758` CI again failed on Cargo registry HTTP/2 transfers before
CNPG/native tests; its native runs were cancelled after the transport correction.
Native jobs and the product builder now select Cargo's HTTP/1.1 transport,
preserving TLS and locked dependency checks. Failed qualification source
`1edb6255` is bound to [full CI](https://github.com/synveda/synveda/actions/runs/36798188473)
and an independent [nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36798194065).
Both Windows x64 jobs passed 11 packaged-client checks, then refused an SPDX
file entry without the required SHA-256 checksum. The correction selects all
metadata within the single-file source and requires exactly its pinned synthetic
root plus the expected executable's actual SHA-256 digest. Missing executable
digests, placeholders, foreign hashes and extra entries refuse. The
[local macOS ARM probe](../../demos/evidence/ops12-native-file-digests-probe.json)
passes all three unchanged stripped members and refuses dirty producer evidence;
eleven archive tests cover all six root contracts. Both Windows ARM jobs
subsequently refused the same omitted checksum. The failed CI completed; its
nonpublishing Release was cancelled after the correction was committed. Source
`02023908` started
[full CI](https://github.com/synveda/synveda/actions/runs/36802763712) and
[nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36802769936).
Both trigger SHAs were independently checked. All 29 CI-tooling and 77
release-parity tests, fast checks, pinned actionlint, Rust formatting and diff
checks pass locally. Its Windows x64 CI job passed native Rust/private-state
tests and packaged-client execution, then refused the actual empty synthetic
root filename. Corrected fixtures reproduce that refusal before the fix and
reject the wrongly assumed backslash root. The root now requires the exact
empty name on all targets, retaining the executable's Windows spelling and
actual SHA-256 checks. Latest hosted native source `ef6d61db` is bound to
[full CI](https://github.com/synveda/synveda/actions/runs/36805252052) and
[nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36805260636);
both trigger SHAs were independently checked. The obsolete Release is cancelled
and CI cancellation was requested. All 29 CI-tooling and 77 release-parity tests,
fast checks, Rust formatting, pinned actionlint and diff checks pass for the
correction. Actual retained macOS archive/SPDX bytes still verify, with dirty
source refusal. Both Windows x64 jobs again refused the missing executable
SHA-256 despite full file-metadata selection; this is an unresolved scanner
defect, not a transient download failure. Independent review reproduced a
separate assembly gap with coherently changed report/SPDX digests. Assembly now
rehashes the actual unique regular executable and verifies its platform and
size before SPDX; real ZIP fixtures and Linux libarchive provisioning cover
Windows archives. All 30 CI-tooling / 77 release-parity tests, fast checks,
formatting, actionlint and diff checks pass. Downloaded same-run Linux ARM bytes
pass the stricter check, but no full native source is qualified. Both failed
`ef6d61db` runs are cancelled. [Retained blocker evidence](../../demos/evidence/ops12-native-windows-scanner-blocker.json)
identifies Syft's native Windows path lookup defect: upstream fix 5341 merged
as `6ac7afb4`, while latest released 1.52.0 still has pinned 1.51.0's faulty
resolver bytes. A fixed scanner must pass native path/digest probes before a
new clean-source qualification. The owner's subsequent `continue` resumes the
recommended independent inventory/notices work under ADR-0134 while retaining
the native scanner blocker. Latest upstream release remains 1.52.0; no custom
scanner build is selected. No new qualification source/run is
selected, and the temporary validation branch still points at failed
`ef6d61db`; do not resume its runs. Independently verify all 51 same-run
payloads, eight archive reports and twelve SPDX documents before retaining
proof. The open brief owns the exact failures and next action.
Superseded reports cannot qualify the new source; the preceding `3beeb1cb` OCI
qualification is retained separately. The independent non-Rust slice follows
below; its earlier mechanism probe remains separately retained in [OPS-12](OPS-12.md).

ADR-0134 now pins the maintained build-only SBOM tool and requires independent
rendered React/React DOM/scheduler identities, full package/helper/font notices
and actual console archive source/file hashes. [Local candidate evidence](../../demos/evidence/ops12-console-inventory-candidate.json)
records identical 12-file outputs on macOS ARM and native Linux ARM with unchanged
JavaScript. Eight focused refusal tests, 38 CI-tooling, 77 release-parity and
258 console tests, deployment checks and strict chart lint pass; no clean hosted
qualification follows from the dirty candidate. The follow-up ADR-0134 reader now
checks actual stopped product-image console bytes and binds their entire output
inventory to the archive. [Actual Linux ARM evidence](../../demos/evidence/ops12-console-image-candidate.json)
matches all 12 files to the independent macOS ARM archive; stale and coherently
changed image-content controls refuse. All 38 CI-tooling, 81 release-parity and
258 console tests, deployment/chart checks, formatting, pinned actionlint and
fast/diff checks pass.
The [Node mechanism probe](../../demos/evidence/ops12-node-runtime-probe.json)
checks all six pinned client upstream distributions, both product Linux
distributions and the preceding task-owned product ARM image. Actual product
Node/licence bytes match official upstream content. Syft identifies no embedded
library versions and no Node identity from the original Windows filenames.
Native Node metadata exposes reported dependencies; complete upstream licence
carriage still omits a separate nbytes MIT notice. This is local mechanism
evidence, not six native executions or new source qualification.
ADR-0135 selects reuse of Node's built-in metadata and existing manifests/reports,
with exact executable/licence pins and supplementary upstream notices.
The client source increment now implements six exact executable/licence pins,
supplementary nbytes/SQLite notices and 21 reported dependencies in the existing
manifest/native report. Assembly reads actual archive bytes independently.
[Actual macOS ARM evidence](../../demos/evidence/ops12-client-node-inventory-candidate.json)
passes all nine native archive checks; coherently changed runtime/notice controls
refuse. Six-target TAR/ZIP fixtures pass; this dirty dev-profile candidate is not
Cargo SBOM or clean hosted qualification.
The product follow-up now pins both reviewed Linux Node 22 distributions,
carries supplementary notices and checks actual stopped-image bytes before
isolated native metadata execution. Existing local and both-registry image
reports retain that inventory; assembly independently refuses substitutions.
[Actual Linux ARM evidence](../../demos/evidence/ops12-product-node-inventory-candidate.json)
passes all three complete notice checks, 21 reported dependencies and same-image
console validation. Altered executable and truncated-notice images refuse
before Node starts; owned controls and inspection containers were removed.
This dirty source candidate is separate from clean hosted qualification.
The [native package/notice probe](../../demos/evidence/ops12-native-package-notice-probe.json)
now uses existing Syft catalogers on that retained image: 106 installed Debian
packages, 119 complete copyright/common-licence files and four native-library
files match independent stopped-image reads. All installed package notices map
to verified bytes; SPDX file hashes match. Six static private-Node probes expose
macOS/Linux host-library imports, but PE import lists remain unavailable.
This selects no new production mechanism and qualifies no new source or target.
Next finish the pinned Node/V8 source and notice review, then record the narrow
choice for installed-package/raw-notice checks in existing image/SBOM reports.
Official source downloads and the branch push currently fail with TLS connection
timeouts/reset; retry after GitHub access recovers. Then continue plugin/chart
and other-image coverage before vulnerability and publisher incident policy.
The [pinned source review](../../demos/evidence/ops12-node-source-notice-review.json)
now verifies both official source archives and identifies missing V8 helper
notices. The existing pins/readers carry four additional complete notices in
both Node versions, plus Highway in private Node 24 clients. Installed LLVM
reads both original Windows import lists; this is static metadata only.
[Actual local carriage](../../demos/evidence/ops12-node-helper-notices-candidate.json)
passes seven product notices, eight client notices, same-image console checks
and all nine macOS client checks. Coherently changed/truncated new notices refuse;
owned controls are removed. All 54 focused, 44 CI-tooling and 84 release-parity
checks pass, together with deployment/chart, formatting and fast/diff checks.
No new scanner, report format, release sidecar or clean hosted qualification is
introduced. Ncrypto/fast_float provenance and conditional V8 selection remain
open; GitHub source reads and branch push remain transport-blocked. Next resolve
those exact upstream gaps and independently record the narrow installed-package
and raw-notice report choice before implementation, then plugin/chart/other-image
coverage and security policies. The saved automation remains paused. The native
Windows scanner blocker and OPS-12's open state remain unchanged; its brief owns
the exact next action.

ADR-0136 now extends the existing product SPDX and image reports with installed
Debian identities, complete notice hashes and native-library ownership. Independent
stopped-image reads corroborate the database, actual bytes and native ELF target;
assembly requires matching local and both-registry evidence inside the unchanged
51-payload plan. [Actual ARM evidence](../../demos/evidence/ops12-product-package-inventory-candidate.json)
binds a new clean `7d1ab12e` product artifact to the dirty reader candidate:
106 packages, 119 full notices, four native libraries and the database pass.
Two real changed-image controls refuse and are removed. This is local candidate
evidence, not clean hosted qualification. A chart packaging defect exposed by
the unchanged reproducibility gate is fixed by stable private staging timestamps;
notice bytes remain intact. All 44 focused, 53 CI-tooling and 85 release-parity
tests pass, with fast, deployment/chart, Rust formatting and diff checks.
Next resolve the pinned ncrypto/fast_float provenance and remaining Node/native
coverage, then plugin/chart/other-image inventory and notices before security
policies. GitHub source reads and the feature push remain transport-blocked;
retry when access returns. The saved automation stays paused. The Windows
scanner, operator bucket and real issuer/harness blockers remain separate;
the OPS-12 brief owns the exact continuation checkpoint.

The [plugin/chart inventory probe](../../demos/evidence/ops12-plugin-chart-inventory-probe.json)
now identifies unused test/mock/driver outputs in Claude's broad copy. ADR-0065
amendment 14 closes that payload to the existing runtime module list; native
clients reuse it without a separate filter, and Darwin tar metadata is excluded.
All 73 retained plugin files preserve original runtime/notice bytes. Three actual
controls refuse; 35 archive replay tests, 21 client-package tests and nine actual
macOS ARM client checks pass. All 28 original locked chart members and its retained
complete licence match packaged bytes. Explicit Syft installed-package cataloging
finds four first-party npm occurrences; its initial empty scans and missing
Claude/Helm component identities cannot establish complete coverage. Next record
the narrow metadata/notice inventory choice before implementing existing-artifact
source/hash gates, resolve pinned Node notice provenance when GitHub access
recovers, then complete other-image coverage before security policies. No clean
hosted or six-target qualification follows; all external blockers and the paused
automation remain unchanged.

Completed slices are committed as `4ff8e6ac` and `fe3e1e4f`. The owner
explicitly authorized the pending feature-branch commits and checkpoint with
`push it`, resolving the earlier automatic approval rejection. After the initial
HTTPS/TLS failures and refused SSH authentication, the requested HTTPS retry
succeeded: all seven pending commits through
`e665d486c85a39e951b302858cbe23372a1a1c52` reached `synveda/synveda` on
`codex/synveda-production-roadmap`. An independent `git ls-remote` read confirmed
the exact remote/local HEAD match. The push blocker is resolved; no new product
or hosted qualification follows. Retry the exact pinned upstream notice reads
as needed rather than assuming their earlier TLS failures persist. The
implementation order above and paused automation remain current; the OPS-12
brief owns the exact continuation checkpoint.

[PR #67](https://github.com/synveda/synveda/pull/67) now reviews the branch.
Its initial CI `36908968804` packaging job failed a ZIP fixture because Linux
`bsdtar` was absent. The job now installs the existing ADR-0133
`libarchive-tools` prerequisite; 53 CI-tooling and 21 client-package tests and
pinned actionlint pass. Corrected source `854bc77f` passed that job in
[CI 36919629883](https://github.com/synveda/synveda/actions/runs/36919629883);
only both native Windows SBOM jobs failed the missing executable SHA-256 gate.
The official immutable Syft 1.54.0 release now contains upstream fix 5341.
ADR-0133 records the reviewed native pin upgrade; all six archives, extracted
executable hashes/sizes and platform headers were independently checked.
Both Windows probes in
[diagnostic CI 37117271010](https://github.com/synveda/synveda/actions/runs/37117271010)
passed the actual SHA-256 binding and reported the exact basename `synveda.exe`.
[Retained resolver evidence](../../demos/evidence/ops12-native-syft-release-probe.json)
binds those observations to the reviewed tool bytes and source. That diagnostic
run was stopped after both probes; it is not product qualification. The
validator now requires the basename on every target; the former Windows spelling
refuses. The regression failed against the former check before the fix, and the
temporary script/workflow step is removed. Implementation source
`92a1e26ad43fa93fd0983a0d12c4a3c42c014f94` passes all 53 CI-tooling tests,
fast/dependency gates, formatting, pinned actionlint and diff checks. Its initial
PR run `37118099996` is superseded by this documentation checkpoint; assess the
latest PR checks before continuation. Complete same-source native/archive and
nonpublishing Release qualification remains separate and pending; do not resume
the obsolete `ef6d61db` runs. Next select one clean corrected source and record
fresh full CI/nonpublishing Release IDs before retaining the original 51-payload
proof. No new full qualification pair is selected. The documented inventory
order follows that qualification.
Production qualification and the operator/issuer blockers remain open; the
automation remains paused.

- [ ] [CNSL-3: Audit temporal and disclosure views](CNSL-3.md) — open
- [x] CNSL-4: Knowledge browser — delivered
- [x] CNSL-5: Console theme and everyday usability — delivered
- [ ] [AUD-5: Compliance mapping doc](AUD-5.md) — open
- [ ] [AUTHZ-6: Authorisation scale decision](AUTHZ-6.md) — open
- [ ] [AUTHZ-7: Governed admin-plane mutation](AUTHZ-7.md) — open
- [ ] [AUTHZ-8: Delegated agent authority](AUTHZ-8.md) — open
- [ ] [TEN-7: Tenant storage partition decision](TEN-7.md) — open
- [ ] [EVAL-7: A second public benchmark](EVAL-7.md) — open

## Phase 5 — Context platform

- [x] CPR-1: Implementation baseline & locked decisions — delivered
- [x] CPR-2: Fresh schema epoch, startup guard & local reset — delivered
- [x] CPR-3: Generic governed scope substrate — delivered
- [x] CPR-4: Workspaces, projects & canonical repository identity — delivered
- [x] CPR-5: Membership, groups, grants & invitations — delivered
- [x] CPR-6: Governed scope anchors — the PDP re-cut — delivered
- [x] CPR-7: The hierarchy cutover — one scope tree — delivered
- [x] CPR-8: The console product shell & first-run onboarding — delivered
- [x] CPR-9: The foundation audit — hardening the scope and access cutover — delivered
- [x] CPR-10: The session ledger and runtime API — delivered
- [x] CPR-11: The session product experience — delivered
- [x] CPR-12: Durable Claude session delivery — delivered
- [x] CPR-13: The demo corpus re-point — delivered
- [x] CPR-14: Live Claude Code session acceptance gate — delivered
- [x] CPR-15: Versioned Knowledge aggregate and provenance — delivered
- [x] CPR-16: Governed Knowledge mutation lifecycle — delivered
- [x] CPR-17: Public Knowledge API, search and browser — delivered
- [x] CPR-18: Session-based capture batches and reviewable candidates — delivered
- [x] CPR-19: New Learnings lightweight review workflow — delivered
- [x] CPR-20: Explainable Knowledge context planning and scoped query — delivered
- [x] CPR-21: Context Inspector and outcome feedback — delivered
- [x] CPR-22: Core individual and small-team MVP acceptance — delivered
- [x] CPR-23: Immutable skill versions, bindings and usage — delivered
- [x] CPR-24: Skills Library product experience — delivered
- [x] CPR-25: Trusted MCP server catalogue and project bindings — delivered
- [x] CPR-26: MCP Tools catalogue product experience — delivered
- [x] CPR-27: OKF v0.2 knowledge exchange adapter — delivered
- [x] CPR-28: OKF import and export product workflows — delivered
- [x] CPR-29: Public contract and client convergence — delivered
- [x] CPR-30: Governed runtime configuration artifacts — delivered
- [x] CPR-31: Governed auto-apply and policy relaxations — delivered
- [x] CPR-32: Unified approvals across governed artifacts — delivered
- [x] CPR-33: Context-platform audit query and deterministic export — delivered
- [x] CPR-34: Directory adapter convergence — delivered
- [x] CPR-35: Context-platform key and secret convergence — delivered
- [x] CPR-36: One-runtime deployment convergence — delivered
- [x] CPR-37: Conflict, supersession and freshness engine — delivered
- [x] CPR-38: Bounded graph-augmented retrieval — delivered
- [x] CPR-39: Second verified client — delivered
- [x] CPR-40: Context-platform product and trust evaluation — delivered
- [x] CPR-41: One-command realistic product demo — delivered
- [x] CPR-42: Context-platform security and product-integrity audit — delivered
- [x] CPR-43: Final context-platform hard cut — delivered
- [x] CPR-44: Production hardening and maintainability cut — delivered
- [ ] [CPR-45: Docker-first portable reference deployment](CPR-45.md) — open

CPR-5/CPR-8 invitation and multi-user onboarding repair (2026-10-17, amended
ADR-0072 and ADR-0075): People now shares `invite_url`, a console page carrying
the token only in the URL fragment; an API-shaped link redirects there without
consuming it, and acceptance is an explicit authenticated `POST` after the page
names the signed-in account. `/v1/me` adds `access_required` and decides workspace
and project creation at their real targets; selection admits projects shared
without their workspace; inherited project controls use selected-target
capability forecasts; Refresh access re-reads both. A same-recipient retry for a
grant already held now replays that grant. Source evidence on an unqualified
Windows/Docker Desktop host: console 296/296 tests and production build, gateway
library and OpenAPI tests (including the unauthenticated landing), all ten
`check-fast` gates and the browser static suite on a Linux LF copy, and SQLx
metadata regenerated by the wrapper (one query). `db-test.sh`, run from a local
Linux container, reproduced the held-grant retry failure on the pre-fix store.
On the fixed tree the store `access` suite passes (33, 4 ignored), and nine
gateway suites pass: `access_api`, `anchors_api`, `workspaces_api`,
`jit_provisioning`, `foundation_audit`, `openapi`, `sessions_api`,
`context_runs` and `context_packs`. Those runs found that shared listing
decisions used the process policy engine rather than the request's snapshot, so
onboarding could offer a project target its operation refused; fixed.
`authz_hierarchy::an_invalid_stored_pack_keeps_the_last_good_state` fails (409
from the request policy snapshot when a stored pack does not compile). It fails
identically on unmodified HEAD (`d0787ace`), so the failure predates this change.
CI does not catch it because it runs that suite without a database.
A two-person journey (`deploy/compose/browser/invite-journey.mjs`) passed through
the v0.4.5 consumer graph with product and PostgreSQL images built from this
source, including the listing-engine fix, and bundled Keycloak. The follow-up
below reconciles that failure and adds the CI database gate.

AUTHZ-1/AUTHZ-2/OPS-8 database acceptance and invalid stored policy
(2026-10-18, ADR-0012 amendment 1): the failing test expected an obsolete
contract. Accepted ADR-0145/0146 make each governed request compile the
tenant's current stored packs, so its `409` was correct fail-closed behavior
with a misleading saved-replay message. The last-good compile is process-cache
state only. Ordinary admission now refuses with a neutral `409 conflict` naming
no pack, source or replay remedy; saved replay keeps its ADR-0141 message.
Replacement cases cover the cache (a failed refresh keeps the valid compile), an
invalid new pack, an invalid replacement of a selected pack, a cleared and
recreated name/version, a committed restrictive selection before any refresh,
and break-glass repair with a verifying audit chain. A CLI process test covers
`synveda policy apply` refusing a malformed file before writing and auditing
apply/clear. Database tests share one required-mode helper; `db-test.sh` sets
`SYNVEDA_TEST_REQUIRE_DATABASE=1`, proves a missing URL fails, logs every phase
and reports executed binaries and ignored cases, failing when a named suite ran
nothing or a serially ignored case never ran. CI adds the required
`Database acceptance — workspace` job. Fixtures that installed policy only in
the process (explorer, git_bridge, prompts) now store it, and
`source_withdrawals` no longer stores an uncompilable pack that poisoned later
readiness sweeps. Evidence on this unqualified Windows/Docker Desktop host:
`db-test.sh` in a local Linux container reproduced the failure on unmodified
`f97145cb` (`GET /v1/admin/scopes` → `409` saved-replay message from
`gather_inner` → `policy_snapshot::current`). The same run shows
`relaxations` failing on main with `503 storage` once a relaxation is active
(personal and standard profiles). Its version digest hashed the reviewed
instants at full precision while `timestamptz` stores microseconds, so Linux
nanosecond clocks made every read-back refuse; the digest now uses stored
precision, as audit and VedaFlow hashes already do. On the changed
tree, strict Clippy for the six changed crates (apart from the known
Windows-only `claude_lifecycle` warning), the policy and snapshot unit tests,
the required-mode control (4/4 and 1/1 cases fail without a database; plain runs
skip), `check-fast`, `check-deps`, workflow lint and the CI/summary tests pass.
The changed database suites have not yet run against a database: both local
full-gate attempts were stopped by host memory guards. The first hosted run
(draft PR #95) passed the required-mode control, then stopped at a new CLI
test whose read transaction kept the shared admission lock while the CLI child
needed it exclusively; the test now ends that transaction. The second hosted
run executed 122 binaries in 32 minutes: 1,918 passed, 3 failed, 30 ignored. Its
failures found that capability probes and context-pack redaction resolved the
process cache instead of the request snapshot (fixed), and that one console
explorer fixture predated the `git_sources` field (refreshed). Review also found
that `claude_lifecycle` skipped without the built hook; required mode now fails
that case and the job builds the hook. The third hosted run (1,917 passed, 4
failed) showed the probe fix exposing two more fixtures that installed packs
only in the process cache (`anchors_api`; `context_packs` passed only through
the strict fallback), now stored; the explorer capability fixture re-recorded
(stored pack version 1; `outcome.attest` and `source.read` since added); and a
`scopes` slug race ordered by 50 ms sleeps that flipped on a loaded runner. All
three sleep-ordered `scopes` races now commit their first writer only after
`pg_blocking_pids` shows the second queued behind it. A focused local Linux run
of the five affected suites passed (71 cases). `append_ack_sustains_1k_events_per_second`
is not a debug-bound question alone: hosted it measured 906/s with ack p50
513 ms, locally 980/s with p50 316 ms, so the debug collapse guard (3× the
budget, about 80 ms hosted) fails as well as the rate. Main measured 974–980/s
locally before this branch, whose append-path change is error mapping only. The
owner chose to hold this AC in an optimized build, with the summary failing if
that phase never passes it. The fourth hosted run (1,985 passed, 0 failed, 31
ignored) cleared every earlier failure, but its last phase never ran: `cargo
test --release` builds the gateway and worker binaries beside a gateway test,
and both refuse `test-support` without debug assertions, as they must. (The
test's comment had claimed `demos/mem-1-observe.sh` ran it in release; that
demo ran a debug build, and a release run cannot compile beside that guard.) The AC is
now a plain ignored serial case that the gate's last phase runs alone under a
test-only `ingest-load` profile: release, with debug assertions kept on in the
gateway package only so those binaries build. Every dependency compiles as for
release, the guard is unchanged, and the test's debug-only collapse guard is
gone, so every execution asserts the same bound. The fifth hosted run gave the
first optimized figure, and it missed: 993 events/s, ack p50 186.98 ms (p95
220.24, p99 262.39) against a 24.93 ms budget at a 379.54 µs `select 1`
baseline; every other case passed again. The request snapshot was not the cost
(a local probe: 23 µs to build it, about 0.2 ms per decision even in debug).
Per-phase timing of a local debug run put 244 ms of a 342 ms mean ack in the
store append, which since MEM-8 (5fb8b054) checked source suppression with one
query per event: a hundred round trips per batch, the pattern the batched insert
had removed. That check is now one statement for the batch, refusing the whole
batch as before, and `source_withdrawals` now also refuses a mixed batch whose
suppressed event comes second, by client id or by unchanged payload, writing
nothing. The sixth hosted run measured the fix and still missed: 994 events/s,
ack p50 165.77 ms (p95 234.49, p99 266.99) against 24.56 ms at a 350.76 µs
baseline, while `source_withdrawals` passed 14/0/0. The fix removed about what a
hundred round trips cost on that link (about 21 ms), so the remainder is not link
time, and the round-trip count cannot explain it. Every hosted measurement had
run on a volume other cases had already written to (the last two after about
2,000 of them), which the AC describes as fresh. The gate now runs the AC first and alone, holding its result until the
rest has run, and its report adds the first-ten and last-ten batch medians and
the rows each batch read per table. The seventh run did that and still missed on
the fresh volume: 995 events/s, ack p50 157.04 ms (p95 184.87, p99 236.48)
against 24.85 ms at a 372.90 µs baseline, first-ten median 179.64 ms and
last-ten 149.95 ms. The cost neither grows with the data nor comes from a large
scan: the busiest table read per batch was 197 index probes over 15,052 index
entries of `sessions`, microseconds of work. The report now also splits each
batch's database time into executing statements and idle in transaction, and
samples what the gateway's backends are doing, so the next run says whether the
time is Postgres work, an IO or lock wait, or the gateway between statements.
The eighth run (86a1f96e) missed again, with every other case passing: 994
events/s, ack p50 168.00 ms (p95 219.87, p99 246.43) against 24.83 ms at a
371.23 µs baseline. Each batch spent 152.3 ms executing statements and 8.5 ms idle
in transaction, read no blocks from disk, and 573 of the backend samples were
active, with no wait event, inside the `session_events` insert: Postgres CPU in
that one statement. A local PostgreSQL 17 profile of the same insert (all
migrations, ordinary roles, 100 rows) took 70 ms, and 4.5 ms with the table's
user triggers disabled. The per-row `AFTER INSERT` trigger
`synveda_source_projection` (0005, current in 0010) calls
`synveda_source_admissible`, whose `EXISTS` on `session_events` passes the
restrictive `session_source_eligibility` policy and so calls
`synveda_source_available` once per row. Both are `LANGUAGE sql` with
`SET search_path`, which PostgreSQL before 18 neither inlines nor keeps a plan
for, so every row re-plans their bodies (460 µs and 88 µs a row). As plpgsql they
still re-planned, because the `CASE` dispatch makes a custom plan look cheaper;
with `plan_cache_mode = force_generic_plan` as well, the insert took 25.5 ms.
Even then the triggers add about 21 ms a batch locally, about the whole ack
budget, and hosted runs about twice local. Meeting the AC therefore needs a
set-based projection or a revisited bound, and either is a forward migration
(0012). The owner chose to keep this gate red and make that fix in its own
change once they approve its design. They also authorized one diagnostic run
(b784e526, since reverted). After the suites, it ran the AC on the used volume
first as is and then with the three projection triggers disabled. As is, it
measured ack p50 229.79 ms, with 205.1 ms a batch active, about 40% more than
on the fresh volume, where that run's p50 was 155.63 ms. With the triggers
disabled, the AC's tenant fixture refused the migrator authority because the
trigger inventory no longer matched, as designed, so no floor was measured.
That run also failed `context_runs`
`conservative_required_fact_matrix_preserves_exact_task_evidence` once
(`conservative_tokens <= off_tokens`), on code this branch does not change.
The test compares exact token counts of renders that carry generated
identifiers. That failure stopped the serial privileged phases. A second
authorized diagnostic (014fdeda, since reverted) let the AC itself disable the
triggers after its fixture had proved the migrator authority. It restored them
and re-proved that authority before reading any result. With the triggers
disabled the AC measured ack p50 30.19 ms (p95 34.64) against a 24.46 ms budget
at 1,007 events/s, with 26.5 ms a batch active, and as is in the same run it
measured 162.42 ms. Without the triggers, the store's read-back of the appended
rows through the restrictive policy took about as many backend samples as the
insert itself. So even a projection that cost nothing would leave the AC about
6 ms over its bound. That run passed `context_runs` and failed only this AC in
the database job; its macOS x86_64 CLI job failed once in the Copilot adapter's
outage-retry hook test, on code this branch does not change. The gate's summary had also called this AC
"never executed" though it ran and failed; it now reports the failure. The
seventh run's PostgreSQL 14 job failed once in
`worker_process`: after the BYPASSRLS drift the worker exited non-zero without
printing connection material, but not with the generic refusal line the test
expects. That test passed in the six earlier runs and on main, and this branch
does not change it. Its message hid the worker's exit reason; it now prints it,
and the job passed in the eighth run.
The fifth run's Claude
replay job failed once on the Keycloak quarantine fixture (first such failure in
about 60 runs; unchanged code, and the workspace job passed the same step). Its
message hid the bootstrap's refusal; it now prints the exit status and the
bootstrap's own fixed refusal lines; it passed in the sixth run. The owner
chose to fix the routines first and set the bound from the measured result.
Forward migration `0012`, on both lineages, keeps the two routines' 0010
bodies byte for byte under plpgsql with
`plan_cache_mode = force_generic_plan`. Locally it took the 100-row insert from
70 ms to 24 ms, and only the routine catalogue fingerprint changed. Its first
hosted run passed PostgreSQL 14 to 18 compatibility, so the new routine
fingerprint is the same on every admitted major, and the database job passed
1,993 cases and failed only this AC. The AC measured ack p50 50.50 ms (p95
111.76, p99 144.04) against a 22.82 ms budget, with 42.9 ms a batch active
(152.3 ms before), at 999 events/s. It failed on the sustained-rate half first:
the last of the 100 paced batches starts at 9.9 s, so that half holds only while
the last ack stays under about 100 ms. Unlike every earlier run, the ack rose
through the run, from a first-ten median of 49.17 ms to a last-ten median of
106.07 ms. Locally on PostgreSQL 17 the same insert stayed flat at 26 to 28 ms
over 92,000 events, and with 100,000 sessions the routines used only index
scans. That run's two Helm operations jobs failed because their fixture still
expected a fresh installation to record the portable baseline alone; it now
expects `0012` too. The second hosted run passed both Helm operations jobs and
PostgreSQL 14 to 18 compatibility again, and the database job again failed only
this AC, in 34 minutes (39 in the first). It measured ack p50 39.40 ms (p95
59.75, p99 135.89) against a 22.01 ms budget, with 33.8 ms a batch active, at
1,005 events/s, so the sustained-rate half passed. The ack rose less, from a
first-ten median of 35.28 ms to a last-ten median of 49.77 ms. From these two
runs the owner set the ack bound to 20 ms plus 250 select-1 round trips, in
place of 13 (2026-10-20). It admits both measurements, including the slower
p50 at the faster link, and still refuses every hosted measurement before
`0012` (p50 155 ms or more at a 306 to 380 µs select-1). Because the extra
cost is Postgres CPU rather than link latency, a slow link loosens the bound
(about 570 ms on Docker Desktop), and hosted acks of 39 to 51 ms stay above
the seed's 20 ms target. The database job's timeout is now 75 minutes; its
hosted runs took 34 to 52 minutes without a saved cache. The first run with
that bound failed PostgreSQL 14 in
`source_reconciliation` `iris_domain_context_lifecycle_is_governed_end_to_end`,
which had failed once before with the same `400`: a valid task state was
refused as invalid. Task-state derivation scanned its whole payload, validated
UUIDs included, and a UUIDv7 reads as an international phone number when the
low bits of its millisecond timestamp start `00` and the following groups are
digits, or as a Luhn card through its last two groups (about 4 and 0.4 in
10,000 random UUIDv7s). It now scans only the statements' copied text and the
checkout's ref and branch, as Procedure learning already does, and still
persists the full payload. Observe-event redaction and the knowledge, pack and
skill scans still scan whole payloads, so a UUID can trip the same rules there;
that is open for the owner. With that fix every job passed except the AC's
sustained-rate half: 998 events/s, while its ack p50 of 77.86 ms met a
99.00 ms budget. The rate counted the time to the last batch's ack, so it held
only while that one ack stayed under the 100 ms send interval, and it failed
two of four hosted runs of `0012`. The owner chose to take the rate over the
send schedule, first send to last send plus one interval, as the test's own
definition says (2026-10-21). Every batch must still be fully admitted, and
the last ack is judged by the ack half like every other. The next run failed
only that half at 999.5 to 1,000 events/s: paced at exactly 100 ms, the send
schedule is exactly 1,000/s, so timer rounding alone decides it. Its ack p50
was 70.95 ms against a 110.35 ms budget, and the last ten batches were faster
than the first ten. The owner chose to pace at 99 ms, about 1,010 events/s
offered, and keep the 1,000/s check (2026-10-21).

## Unscheduled — not listed in the Sequencing section

- [ ] [AUTH-6: Session & token hygiene](AUTH-6.md) — open

ADR-0130 amendment 1 records the source implementation of 2026-10-24.
Forward migration `0013` adds a forced-RLS console-session index beside
pre-tenant custody and a bounded ledger of token and session-family digests.
Self inventory, revoke-one, bounded revoke-all and presented-credential
revocation have tenant-only Cedar actions, content-free audit, OpenAPI, CLI
and console surfaces. An issuer opts into the bundled-Keycloak profile in
`observe` or `enforce` mode; refresh and console renewal verify the new bearer
first, and the worker purges expired ledger rows in every tenant. The new
database suite passes 12 cases. An isolated live probe used Keycloak 26.7.2
with the shipped realm and the real `synveda` client, and showed bounded
`jti`/`sid`, 300-second tokens, stable `sid` through refresh and refusal of a
reused refresh token. Two source gateways sharing one database refused revoked
bearers and families from console, public-API and native CLI callers on the
first request after commit. The lookup adds four statements per request.
Hosted CI passed on [PR #107](https://github.com/synveda/synveda/pull/107),
including database acceptance (2,073 cases), PostgreSQL 14 to 18 and both Helm
operations jobs. The profile remains a candidate until the production-mode
bundled stack, a 30-second bound under load and ledger capacity are measured,
and the owner decides the bundled default. It is source-only and in no published release.
