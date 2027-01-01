# Production readiness

Assessment baseline: 2026-09-24; source claims reconciled 2026-10-04. Scope:
the current context-platform checkout as a self-hosted service. Passing
repository gates establishes repeatable behaviour; it does not establish
availability, recoverability, supportability or a releasable supply chain.
The [production roadmap](PRODUCTION_ROADMAP.md) proposes the order of work;
this register owns the current readiness verdict and evidence.
The [current Rust architecture review](RUST_ARCHITECTURE_REVIEW_2026-09-30.md)
records source-level risks and limits separately from deployment qualification.

The Git export bridge now has source-tested [local and private GitHub export](integrations/git-bridge.md)
under Accepted ADR-0138/0139. Real repositories/clones preserve Prompt and
ContextPack topology/evidence; six exact-role API cases cover fresh Cedar,
forced RLS, Configuration revocation, exact active encrypted-secret custody,
prepared recovery, destination identity and content-free audit. Fourteen Git tests
include controlled verified HTTPS with real receive-pack, uncertain push
recovery, old-head races, privacy/identity refusal, TLS trust, redirects, outages,
native subprocess bounds and signature verification. Local operation requires
installed Git and a private Unix root; GitHub runtime uses the existing TLS stack
without a native Git prerequisite. Both remain disabled by default. The
2026-10-09 isolated operator fixture now has a private canary repository,
sealed fine-grained PAT, real OIDC/PKCE logins and governed synthetic asset
publications. Initial writes reveal GitHub's additional HTTP flush terminator;
the parser fix has fourteen passing Git adapter tests, with two regressions
that fail before the fix. Prompt retry resumes the prepared remote head and
independent clone verification passes. The corrected source at
`29566928bb3cbaaa4fccc08d9c5aecf3d477b7ce` passes complete two-channel live
acceptance on the local Linux/ARM64 gateway at OCI digest
`sha256:128b38a9c6177ac8f30fd751a504676faca2945b3122cf223e27ac325fe79d82`,
independently checked against its running image and executable. A second
governed synthetic revision produces two first-request completed exports,
exact no-op replays and independent full-history clone verification. The public
audit chain passes a 137-event snapshot; nineteen Git events and eight successful
corrected-gateway operation/duration samples are retained without content or
credentials. A subsequent unchanged canonical paired logical-recovery drill
restores the database pair and original keys into a fresh private project on
macOS/OrbStack. Ordinary tenant verification checks all 139 restored audit
events, opens the original key and refuses an unrelated key. Four new PKCE
logins preserve issuer/subjects after old CLI refresh is refused. The recovered
sealed secret/reference/revision works without reprovisioning; both channels
return the original exact no-op receipts on first request and replay, with
independent clone verification and unchanged heads. The frozen 137-event public
audit prefix and nineteen Git event hashes match; a new 147-event snapshot
verifies, and four successful operation/duration samples are retained. Both
isolated projects are stopped with source, backup and restored volumes retained.
This explicit source gateway/provider/loopback override is same-host
completed-receipt recovery evidence, not published consumer upgrade, off-host
recovery or broader platform qualification. The separate credential drill on
the retained restored fixture passes
genuine rotation between distinct fine-grained PATs at the same secret reference,
preserving exact receipts/destination identity at revision 2. Fresh reviewed
synthetic publications complete both exports, with exact replay and independent
verification of six source commits and three objects per channel. Local custody
revocation at revision 3 refuses both exports without moving source/remote
heads; reactivation of the working replacement at revision 4 restores exact
receipts and clones. Content-free custody audit records identify the transitions,
all 27 baseline Git event hashes persist, and a 210-event public chain verifies
with 41 Git export events. Sixteen successful and two expected rejected
operation/duration samples are retained. A new canonical paired backup of the
replacement state verifies, with owned fixtures stopped and all volumes retained.
GitHub provider revocation also passes after owner deletion: independent HTTPS
observes old-credential HTTP 401 and replacement HTTP 200. Active sealed custody
with the revoked PAT at revision 5 refuses both public exports without moving
source/remote refs or falling back to the independent clone credential.
The working replacement at the same reference/revision 6 recovers all four
exact no-op receipts and both verified clones. The frozen 210-event public
prefix and all 41 prior Git event hashes match; a 235-event public chain verifies
with 49 Git export events. Eight successful and two expected rejected
operation/duration samples are retained. A new canonical paired backup of the
recovered revision 6 verifies, with both owned projects stopped and all eight
volumes retained. These measured credential cases use the same source artifact
and synthetic same-host fixture.
The controlled outage/retry drill now passes on that source artifact with
unchanged active credential revision 6 and fourth reviewed synthetic revisions.
Only the gateway egress interface is disconnected; GitHub becomes unreachable
while its internal networks and sampled public readiness/authentication remain
available. Five failed requests retain exact prepared intent across a gateway
restart. Restoring the original network attachment produces two resumed
exports, exact no-op replays and independent clones verifying eight source
commits and four objects per channel. The frozen 235-event prefix and all 49
prior Git event hashes match; a 295-event public chain verifies with 69 Git
events. Metrics across the two process intervals record eight successes/five
errors with matching duration samples. A new canonical paired backup verifies;
both owned projects are stopped with all eight volumes retained. This proves
pre-write egress interruption and process-restart recovery on the same host.
At that checkpoint, live post-write acknowledgement loss, branch protection,
prepared-receipt paired restore and broader deployment qualification remained
open; the later prepared restore result below covers its pre-write window.

The private GitHub branch-protection preflight now receives HTTP 403 for both
export branches because the repository plan lacks that capability. Live
protection is unqualified; no visibility or billing change is made. Another
baseline passes four exact no-op receipts and two clones. A 331-event public
preparation snapshot verifies, preserving the 295-event prefix and 69 prior Git
hashes. Reviewed
fifth synthetic source revisions and a separate private recovery repository now
pass append-only divergence/new-target recovery. Preflight corrected earlier
credential-scope claims: both dedicated tokens initially covered all owner
repositories. After explicit owner approval, GitHub settings restrict each to its
own canary repository, and verified HTTPS refuses cross-canary Git content access
with HTTP 404. Original sealed custody remains active at revision 6; separate
exact-scope recovery custody uses revision 1.
Two same-tree, single-parent foreign fast-forwards preserve original history and
checkpoint refs. Four public conflict refusals retain exact prepared intent and
leave source/foreign heads unchanged. Independent clones verify the retained
projections and refuse the foreign tips. Both the new Configuration version and
the existing pinned binding's revision 1-to-2 update pass distinct administrator
review and normal apply. Using the same gateway artifact and a separate mapping,
the new target completes both exports, exact replays and independently verified
clones with ten source commits/five objects per channel. Old-target requests
refuse through effective Configuration; the diverged repository stays unchanged.
A 377-event public chain verifies with 87 Git events, preserving the 295-event
prefix and all 69 prior Git hashes. Metrics across both gateway process intervals
record eight successes/six expected rejections/no errors with matching duration
samples. A new canonical paired backup verifies; both owned projects are stopped
with all eight volumes retained. This synthetic same-host drill qualifies
append-only unexpected-head refusal and governed recovery to a new destination.
Live branch protection still needs an eligible private fixture.

Prepared-receipt paired restore now passes at that active recovery target with
sixth curator-reviewed synthetic revisions and unchanged credential revision
1/key 1. Four expected failures during interruption of only the owned gateway
egress retain exact prepared intent; public readiness/authentication and internal
networks remain available, and source/GitHub heads stay unchanged. Restoring the
egress attachment leaves the receipts pending until canonical paired backup.
The unchanged consumer ceremony restores into a separate empty project and
verifies all 426 restored audit events, original-key opening and unrelated-key
refusal. The gateway, executable, CLI and descriptor hashes match; four fresh
PKCE logins preserve issuer/tenant/subjects, and Configuration and sealed-secret
metadata match without reprovisioning. Before export, the complete 421-event
frozen public prefix and all 99 Git hashes at that checkpoint match the restored
copy.
Both exports resume the exact prepared projection, replay as exact no-ops and
pass independent clone verification of twelve source commits/six objects per
channel without duplication. The retained diverged destination stays unchanged.
Public verification passes 446 events; a 447-event frozen export independently
verifies, preserving the prepared prefix and all 87 prior Git hashes, with 105
Git events retained. Metrics across both process intervals record eight successes/
four expected transport errors/no rejections with matching durations. Separate
prepared and completed-state paired backups verify; all three owned projects
are stopped with all twelve volumes retained. These are synthetic same-host
pre-write recovery results. Current reads still receive HTTP 403 for protection
on both active recovery branches.

Controlled live post-write response loss now passes for both channels. A
fixture-only relay drops the encrypted provider responses with public-PKI
verification enabled; independent reads prove both GitHub heads match the frozen
prepared projection. A normal gateway restart removes the fault, and exact
resumption/replay plus independent clones verify fourteen source commits/seven
objects per channel without further remote advancement. Artifacts, Configuration
and sealed custody stay unchanged. Public verification passes 507 events and a
508-event frozen export verifies offline, preserving the entire uncertain prefix
with 119 Git events retained. Both process intervals record eight successes/two
expected transport errors/no rejections. A new canonical paired backup verifies;
all three owned projects are stopped with all twelve volumes retained. This
qualifies recovery across a gateway restart. Post-write paired restore, live ref
mutation races, published deployment, encrypted off-host recovery and broader
egress/retention/load qualification remain open. Git export and the readiness verdict
remain unchanged.

The 2026-10-06 public-CLI canary runner adds thirteen passing controller tests,
artifact/source-head preflight and content-free export/replay/clone evidence.
Its report labels the observed tier `live_github_export_replay`; credential
failure/recovery and deployment checks above remain separate.

The 2026-10-03 Kubernetes and consumer installation candidate under Accepted ADR-0137 improves human
fresh installation: native repeatable preparation, packaged customer presets,
storage-mode refusal, prerequisite checks, private human admission, truthful
resumable client setup and Knowledge/review/context guidance.
[Local validation](../demos/evidence/ops11-first-install-source.json) records
offline renders, controlled API regressions and console checks. The owner's
2026-10-04 [OrbStack local probe](../demos/evidence/ops11-orbstack-first-use.json)
adds actual namespace-only installation, selected 37Gi retained storage,
NetworkPolicy enforcement, real browser PKCE, native CLI MCP exact-revision
Knowledge/context/source delivery and retained reinstall. It uses local source
images and synthetic identities, not the final 0.4.4 release artifact set.
Shared HTTPS ingress, first-human bootstrap removal, real harness/model use and
three unfamiliar engineer trials remain pending. With explicit owner approval,
the [strict Configuration resume](../demos/evidence/ops11-orbstack-reviewed-resume.json)
now passes through a separate normally invited operator, preserving the original
changes and receipt. The staged Capture, distinct review/apply, Skill binding,
revision/source Context and audit checks also pass. Temporary provider
administration was removed. The controlled evaluation v0.4.5 release passes
full main-push CI and
same-source dry-run/tagged qualification at `5c450bffdb7b61ff5a76eb3f18a213b4253fa7ed`.
The [release record](../demos/evidence/ops12-045-controlled-release.json) retains exact
run/report/inventory hashes, all six native clients and both image architectures.
The historical OrbStack probe remains tied to its recorded source images.
[Small-team Kubernetes release](backlog/OPS-11.md#orbstack-local-acceptance-checkpoint-2026-10-04)
owns these blockers and next actions. The owner authorised 0.4.4 as controlled
evaluation with the three guide-only trials explicitly pending. Private chart
staging binds its guides to the archive version and source without changing
tools, presets or locked dependencies.
Published v0.4.5 includes these tools and instructions. Its verified publisher
and packaging evidence changes neither the Not ready verdict nor the unresolved
HA, N-1, shared CNI/CSI/ingress, off-host recovery and human acceptance gaps.

The 2026-09-19 [Kubernetes deployment audit](../deploy/README.md#kubernetes-release-contract)
defines small-team Kubernetes release's narrower next release. The portable chart increment implements
external PostgreSQL/OIDC, verified TLS/private CAs, file-mounted Secrets and
bounded migration/tenant convergence; current measured checks are recorded in
[Small-team Kubernetes release](backlog/OPS-11.md). ADR-0110 adds the persistent starter with a locked
optional Keycloak chart, retained CNPG Cluster, explicit owner/member admission
and scoped service credentials. Platform and release qualification remain
separate and do not close this register's custody or recovery gaps.

On 2026-09-19 its independent PostgreSQL/Keycloak Kind fixture passed private-CA
TLS (database client certificates included), real PKCE and Session/context/audit,
negative credential/CA/hostname/issuer/audience checks, pod restarts and a
same-source Helm migration rerun. The application endpoint was private HTTP.
Public HTTPS ingress, cloud providers, OpenShift, CNPG failover on this increment,
joint restore and published installation remain unverified.

The subsequent ADR-0110 starter run passed all four PostgreSQL/Keycloak ownership
combinations through a private-CA HTTPS fixture proxy. It covered explicit owner,
member/viewer/stranger and cross-workspace denial, existing service/MCP access,
400 captured events and 80 context runs per case, planned pod recreation,
same-source upgrade, retained reinstall and unchanged-token revocation. The
[resource report](../demos/evidence/ops11-starter.json) records short-run server
CPU/memory peaks; test clients, operator and cluster overhead are excluded.
This adds single-instance continuity evidence, not ingress-controller,
OpenShift, managed-cloud, registry-pull, soak, N-1 upgrade or joint-restore
qualification. Initial resource requests are not capacity guarantees.

ADR-0111 adds explicit restricted workload settings, assigned-ID handling, edge
Routes with organisation certificate references, opt-in NetworkPolicies and a
restricted-v3 post-renderer in the existing chart. Structural checks cover the
OpenShift 4.19/4.20 API targets; no real OpenShift or managed-cloud environment
was available. The [portability guide](../deploy/helm/synveda/PORTABILITY.md)
separates local restricted-UID evidence from outstanding SCC, router, CNI/CSI,
dependency and provider qualification. This does not change the verdict below.

The Kubernetes release work documents the [exact PostgreSQL compatibility contract](DEPLOYMENT_CONTRACT.md#postgresql-compatibility)
and fixed content-free installation/authority refusals for issue #72.
[Accepted ADR-0140](adr/adr-0140-finite-pgvector-catalogue-profiles.md) admitted
exactly pgvector 0.8.2, 0.8.3, 0.8.4, 0.8.5 or 0.8.6,
with separate reviewed fingerprints and all ownership, catalogue bounds, Cedar, forced RLS and audit
requirements preserved. [ADR-0153](adr/adr-0153-default-to-patched-pgvector-0-8-7.md)
now pins bundled and fresh creation to the patched 0.8.7 and keeps the earlier
profiles as a legacy exception until 2027-01-31 (see the paragraph below). CLI preflight
proves roles/target identity; migration/runtime performs full extension proof.
The [Azure reuse instructions](../deploy/helm/synveda/examples/README.md#reuse-existing-services-on-azure)
allow existing services; Azure's advertised 0.8.2 fits source version admission,
but AKS, Entra and managed PostgreSQL remain unqualified. Published v0.4.5
includes this finite version admission; the historical v0.4.4 release still
refuses 0.8.2. Known upstream HNSW maintenance defects remain in
0.8.2, and all admitted versions have the IVFFlat vulnerability fixed in 0.8.7.
This controlled-evaluation source compatibility does not change the readiness
verdict or establish native patch provenance, retained-data transition/recovery
or provider support. Those follow-ups remain in [Small-team Kubernetes release](backlog/OPS-11.md#separately-gated-patched-version-and-azure-qualification).
Fresh SQLx prepare/check passes; four generated query replacements retain their
parameter/result descriptions. Genuine 0.8.2, 0.8.3, 0.8.4 and 0.8.5 each pass
seven Knowledge store, six API lifecycle and four schema/native cases. The default
0.8.6 unfiltered workspace and serial authority/audit/lifecycle gate passes,
including all 29 live epoch cases and final readiness refusal.
Strict Clippy, formatting, fast/dependency checks, aggregate deployment/chart/CI
gates and pinned workflow lint pass on local macOS ARM64/OrbStack. The repeatable
genuine fixtures are wired into Linux Rust CI. The public Knowledge API, search and browser current-head archive/search
correction and git bridge — export explorer refresh remain included with their existing
acceptance assertions intact. No provider or production claim follows.
The failed Rust CI timestamp case is reproduced and corrected using the persisted
revision time; all six lifecycle cases pass with explicit microsecond assertions.
Hosted Linux evidence is tracked in [PR #75](https://github.com/synveda/synveda/pull/75).

The Kubernetes release work extends the external contract to customer-operated PostgreSQL
14, 15, 16, 17 and 18 under [Accepted ADR-0152](adr/adr-0152-postgresql-14-to-18-portable-lineage.md).
One build reads the server major before version-sensitive SQL; fresh
installations run a byte-pinned portable baseline; retained PostgreSQL 17
databases converge through append-only `0011`; Knowledge reads use
caller-executed CTEs instead of views; PostgreSQL 14/15 authority follows
their role-inheritance semantics; and `synveda db setup-sql` renders the DBA
script. The real-database matrix passes on 14.24, 15.19, 16.15, 17.11 and 18.6,
and PostgreSQL 13 is refused before any change. Bundled images, backup/PITR
and the Compose shared-Keycloak row stay on PostgreSQL 17; managed providers
and a live Helm install below 17 remain unqualified. The verdict is unchanged;
evidence and limits are in the [Small-team Kubernetes release checkpoint](backlog/OPS-11.md#postgresql-1418-compatibility-checkpoint-2026-10-18).

The Kubernetes release and upgrade work under [Accepted ADR-0153](adr/adr-0153-default-to-patched-pgvector-0-8-7.md)
closes the native CVE-2026-103484 gap in every artifact Synveda builds or
selects. Bundled Compose/PITR, Helm, CNPG, setup SQL, reset and every
per-major fixture use the PGDG 0.8.7 package, and its provenance is verified:
the source tree matches upstream `v0.8.7`, and the CNPG `vector.so` matches the
signed package on AMD64 and ARM64. Measured 0.8.7 profiles cover 14–18. The
retained ceremony is in the [deployment contract](DEPLOYMENT_CONTRACT.md#retained-pgvector-transition).
Fixture evidence on both schema lineages covers a package swap on the same
volume, interrupted and completed catalogue updates, prior-build refusal,
restart and cold-copy restore, with exact Knowledge, retrieval, audit and
sealed-secret checks. The legacy 0.8.2–0.8.6 profiles remain for controlled
evaluation and transition until 2027-01-31. The fingerprint cannot attest the
loaded library, so production support still needs the operator's package or
provider evidence. This does not change the verdict. Hosted CI passed on
[PR #97](https://github.com/synveda/synveda/pull/97), including Kind on the new CNPG base; native
ARM64, published images and the release drill, and providers remain open in the
[Small-team Kubernetes release checkpoint](backlog/OPS-11.md#patched-pgvector-087-checkpoint-2026-10-21).

The Kubernetes release work selects the first enterprise route as external PostgreSQL 14–18
plus external OIDC on the existing chart. The
[deployment contract](DEPLOYMENT_CONTRACT.md#postgresql-compatibility) now keeps
source support (14–18) apart from published v0.4.7 to v0.4.14 (admit 14–18;
their artifacts were tested on 17 only), v0.4.6 and earlier (PostgreSQL 17 only),
protocol reachability, providers (none qualified) and recovery (not
ready). A Kind rehearsal provisions a genuine server through the DBA script,
checks five refusals and enforces NetworkPolicy. It is source-image evidence
only. No customer platform, provider, OpenShift SCC or published artifact is
qualified, so the verdict is unchanged. The required live inputs are in the
[Small-team Kubernetes release checkpoint](backlog/OPS-11.md#enterprise-external-postgresql-and-oidc-route-2026-10-22).

The 2026-09-20 ADR-0112 operational increment adds locally packaged-chart
acceptance for claimed Capture interruption, concurrent migration, repeated
public-API workloads and native logical restore into fresh storage. Restore
checks preserve issuer/subjects, membership, Knowledge retrieval, a durable
Session payload, the original sealed console session and a frozen audit prefix.
The drill found and fixed a migration-stamp race by retaining SQLx's existing
advisory lock through the complete migration boundary. Exact results and
durations are in [Small-team Kubernetes release](backlog/OPS-11.md) and the
[starter](../demos/evidence/ops11-operations-cnpg-packaged.json) and
[external](../demos/evidence/ops11-operations-external-external.json) reports. This local drill
does not qualify encrypted off-host custody, WAL/PITR, a published N-1 upgrade,
production RPO/RTO or recurring drills.

**Verdict: Not ready.** Published v0.4.5 establishes native Linux AMD64/ARM64
candidate deployment/recovery, all six native client archives, anonymous public
image/chart checks and an attested 53-payload inventory (55 public files) for
controlled evaluation.
The earlier v0.4.3 required verified draft-by-ID recovery; v0.4.1 and v0.4.2
stopped before their final releases. Published installation evidence does not
establish HA or production readiness.
Release parity also remains conditional on the optional CNPG deployment path; production key
custody/rotation and backup/PITR with recurring live restore remain P0 gaps.
P1 gaps also leave the gateway single-replica, restart-shaped, without production
abuse controls, operational SLOs or a tested tenant lifecycle. A controlled
evaluation remains useful, but it is not a production deployment.

The 2026-09-20 [ADR-0115](adr/adr-0115-prebuilt-container-release-verification.md)
increment prepares required release gates that anonymously pull the complete
image set on fresh native AMD64/ARM64 runners, check source/version/platform,
then exercise the packaged Docker lifecycle and four Kubernetes ownership modes
before creating the GitHub Release. The
[server-only archive guide](../deploy/compose/PREBUILT.md) removes source-build,
host Node/OpenSSL and hostname-edit prerequisites from loopback evaluation.

The published [v0.4.0 release](https://github.com/synveda/synveda/releases/tag/v0.4.0)
passed anonymous image pulls, real browser/CLI authentication, optional repeatable
sample Capture, preserved credentials/data across recreation, deliberate fault
refusal and paired logical restore on native Linux AMD64/ARM64. Both runners
also passed the packaged chart's four ownership modes, restricted admission,
assigned UID, migration refusal/recovery, retained reinstall and joint restore.
The [installation record](backlog/CPR-45.md#installation-mission-2026-09-20)
links the six checksummed reports and exact source/image identities. All 15
public assets were anonymously downloaded and matched the qualified bytes;
the OCI/downloadable chart archives are identical. The upload-only workflow
failure was recovered using its original artifacts, without rebuilding or
moving the tag. Local macOS/OrbStack candidate evidence remains separately labelled.

The [v0.4.1 tagged run](https://github.com/synveda/synveda/actions/runs/35900269117)
passed exact-source native OCI and six client archive candidate jobs, copied
the images to Docker Hub and GHCR, and assembled release assets. Both native
anonymous verification jobs then failed. The linked ARM64 job reported its
first Docker Hub image mismatch because the verifier expected `docker.io/` in
Docker's familiar `RepoDigests` entry.
Compose/Helm verification, final attestation and GitHub Release publication
were skipped. The immutable tag and registry coordinates remain preserved;
the public v0.4.3 release passed its separate native and anonymous gates.
This does not qualify Docker Desktop/WSL2, real OpenShift, a supported N-1
upgrade or production custody.

The [v0.4.3 tagged run](https://github.com/synveda/synveda/actions/runs/36062182772)
passed both native Compose and Helm candidate drills, copied the six-image set
to Docker Hub and GHCR, and passed anonymous public image/chart checks on both
architectures. It attested and uploaded all 35 assets, then failed at a
post-upload draft-by-tag lookup. The exact draft was checked against the signer,
source SHA, expected asset set and every server-computed digest before promotion.
The [public release](https://github.com/synveda/synveda/releases/tag/v0.4.3)
and `SHA256SUMS` are anonymously retrievable. The [CI guide](CI.md) records the
exact-source main and dry-run gates and the failed workflow/recovery boundary.

Docker Desktop, Windows/WSL2, real OpenShift, an optional CNPG controller-backed
deployment of these published bytes, and a supported published N-1 pair remain
unqualified. Docker-first portable reference deployment's single-host and Kind drills do not establish production
custody/rotation, encrypted off-host retention, PITR or recurring measured
recovery against owned RPO/RTO.

The 2026-09-21 consumer installation and harness setup plain-Compose candidate separately passed its 20-check
local artifact lifecycle and named-volume recovery gate on macOS arm64 with
OrbStack. It quiesces the source, restores the logical database pair into a
private empty target, verifies the original sealed keys and audit chain, and
reuses the original browser identity/sample receipt. An initial empty-directory
copy defect was fixed and the complete drill rerun from fresh extracted bytes.
The candidate used cached local images plus a rebuilt PostgreSQL image; native
Linux anonymous release qualification was still pending at that checkpoint.
Release CI now requires
separate consumer reports on both architectures. This adds local recovery
evidence, not encrypted off-host custody, PITR or a changed readiness verdict.

ADR-0116 adds native consumer lifecycle, public-API project setup
and managed Claude/registry-backed MCP registration. Private receipts bind
deployment ownership and exact adapter entries; managed observation requires
matching project/profile consent. The source macOS arm64 CLI started the earlier
extracted candidate on OrbStack, passed real browser login/API/logout and shut
down with all volumes retained. This local run alone did not qualify the
subsequently published native clients. User-wide hook consent, Codex/Copilot
automatic hook setup and a supported upgrade window remain open.

The v0.4.1 consumer installation and harness setup candidate packages the existing CLI and three adapters with
private checksum-pinned Node, retaining its complete licence notices. The
client installer downloads no server artifacts and uses private ownership and
content receipts with an atomic release selection. Native build jobs passed
separate archive and installed-binary reports for four Unix and two Windows
targets; no public v0.4.1 client archives exist. Real issuer/harness use, OS
signing/notarization and broader platform support remain unqualified. This does
not change the readiness verdict or the published v0.4.0 installation contract.

ADR-0117 isolates the Unix deployment peer witness and shares client path
fixtures between Rust and Node. Missing HOME no longer selects a repository-local
spool. The ADR-0117 candidate extends private storage to Rust receipts and
version-1 spools plus Windows Node hooks through a bounded local CLI protocol.
Snapshot comparison refuses stale writes/removals; unsafe or oversized files
remain held. On source `418669f`, both native architectures passed strict Clippy,
Rust storage and mock-gateway refresh checks, and all five Rust/Node private-state
checks. [Consumer installation and harness setup](backlog/OPS-12.md) records the exact hosted job identities.
Real issuer login and harness use remain unqualified.

ADR-0065 amendment 13 adds a Windows ZIP/PowerShell installation candidate with
protected staging, bounded archive/PE checks and native private-file operations.
Windows uses an atomic `current.json` selection and a digest-checked PowerShell
launcher; it retains prior releases and user state. Native Windows x64 and arm64
passed all seven archive checks on clean source `418669f`, including PowerShell
install/reinstall, restricted-PATH execution, storage interoperability and
archive/installer refusals. The downloaded x64 archive hashes and native identities
match its report. Exact source, native job and arm64 evidence-bundle identities,
plus x64 local-file timings, are in [Consumer installation and harness setup](backlog/OPS-12.md).
ADR-0117 amendments 3 and 4 make every Windows client surface native:
- setup and MCP configuration edits;
- Claude plugin and adapter registration;
- demo and skill receipts;
- hook diagnostic logs.

Amendment 3 passed hosted Windows x64/arm64 CI. Amendment 4 passed native
Windows 11 x64 fixture tests. Only Compose deployment still refuses. Live
harness use on Windows is recorded separately in
[Consumer installation and harness setup](backlog/OPS-12.md).

Clean source `f433eb1719bc58b5f36b0516bedf71e886d23185` passed all 23 jobs in
[full CI](https://github.com/synveda/synveda/actions/runs/36765529532) and the
same-source [nonpublishing Release](https://github.com/synveda/synveda/actions/runs/36765540733)
(fifteen jobs passed, final publication skipped). All six native client targets,
both full native Linux Compose recovery paths, four Helm ownership modes and
local restricted-admission browser cases passed. The
[retained verification](../demos/evidence/ops12-source-qualification.json)
checks the original inventory and all 31 same-run payloads, exact report/source
bindings, notices and complete deployment evidence. No earlier run supplies
missing reports. Registry copying and anonymous public pulls did not run at
`publish=false`; real client issuer/harness use, off-host PITR, HA and broader
platform support remain open. The readiness verdict is unchanged.

The subsequent native archive Rust SBOM contract requires each archived
executable's actual SHA-256, size and platform, plus its own SPDX Cargo content.
Assembly correction `31980069` closes a coherent report/SPDX digest substitution
gap; focused checks pass. The native Windows file lookup defect is fixed in
the official Syft 1.54.0 release. Its six native distributions are independently
checksum/header reviewed. Both native Windows tool probes pass actual digest
binding and report `synveda.exe`; the validator requires that exact basename.
[Resolver evidence](../demos/evidence/ops12-native-syft-release-probe.json)
does not establish product coverage; complete qualification was pending at that
checkpoint. The
[blocker evidence](../demos/evidence/ops12-native-windows-scanner-blocker.json)
records both native x64 gate failures and exact upstream source comparison.
Failed reports provide no target qualification. PR CI repair does not replace
the complete same-source drill. Consumer installation and the verdict remain open.

ADR-0134 adds a console source candidate with independently checked rendered npm
identities, complete MIT/Vite-helper/Inter notices and actual archived output
hashes. [Local evidence](../demos/evidence/ops12-console-inventory-candidate.json)
records identical 12-file outputs on macOS ARM and native Linux ARM with
unchanged JavaScript. [Actual product-image evidence](../demos/evidence/ops12-console-image-candidate.json)
checks the stopped native Linux ARM image and matches all 12 files to the
independently built console archive. A coherently changed image inventory with
unchanged source/SBOM/notices still fails the archive binding. These dirty source
candidates are separate from clean hosted qualification. The v0.4.4 release
record now establishes the required native Rust and rendered-console checks;
broader third-party coverage and the readiness verdict remain unchanged.

The [Node mechanism probe](../demos/evidence/ops12-node-runtime-probe.json) checks
all six official client distributions and both product Linux distributions.
The preceding local ARM product's Node and complete licence match upstream
bytes. Generic binary scanning misses embedded library versions and both
original Windows Node identities. ADR-0135 selects a small packaging/report
increment using native Node metadata, exact executable/licence pins and missing
upstream notices. The [client source candidate](../demos/evidence/ops12-client-node-inventory-candidate.json)
now passes actual macOS ARM packaging/installation and coherent-substitution
refusals. The [product source candidate](../demos/evidence/ops12-product-node-inventory-candidate.json)
passes stopped-image byte/notice checks and native Linux ARM metadata execution;
altered executable and truncated-notice images refuse before execution.
Existing assembly gates require that inventory without adding a sidecar.
Clean hosted and six-target native qualification were pending at that
checkpoint and now pass in v0.4.4. Reported versions do not establish complete
transitive native coverage or change the readiness verdict.

The [native package/notice mechanism probe](../demos/evidence/ops12-native-package-notice-probe.json)
uses existing Syft catalogers on the retained local product image. Its 106
installed Debian packages map to independently checked complete notices;
119 copyright/common-licence files, four C-library files and the package database
match actual stopped-image bytes. Static metadata confirms the Rust executables'
OpenSSL imports and private Node's macOS/Linux host-library imports. Windows
import metadata, unreported static Node/V8 components and production report
gates remain pending. This probe does not qualify another source or change
readiness.

The [pinned Node/V8 source review](../demos/evidence/ops12-node-source-notice-review.json)
adds complete Abseil, FP16, rapidhash and separate V8-zlib notices to both Node
versions, plus Highway to Node 24 clients, using the existing pins and readers.
[Actual local carriage](../demos/evidence/ops12-node-helper-notices-candidate.json)
passes the seven product and eight client notices, nine macOS client checks and
same-image console binding; coherently altered/truncated notices refuse. Static
LLVM inspection supplies the two original Windows import lists without execution
or host-version claims. Ncrypto/fast_float provenance, conditional V8 selection,
installed-package report gates and complete third-party coverage remain open.
This dirty source candidate changes neither hosted qualification nor readiness.

ADR-0136 implements the product package/notice report gate using the existing
hashed OCI SPDX and stopped-image readers. The [local ARM candidate](../demos/evidence/ops12-product-package-inventory-candidate.json)
checks all 106 installed Debian identities against the actual database, 119
complete notice files and four owned native ELF library files against original
SPDX hashes. Changed notice bytes and a coherently rehashed foreign database
source refuse; owned controls are removed. Local and both-registry reports and
assembly require the same native image inventory without a new scanner or
release sidecar. Private chart staging timestamps now preserve reproducible
packaging across clock seconds and complete notice bytes. Clean hosted/AMD64
evidence, remaining native and other-artifact coverage and security policies
remain pending; the readiness verdict is unchanged.

The [plugin/chart probe](../demos/evidence/ops12-plugin-chart-inventory-probe.json)
also exposes unused test/mock/driver and filesystem-metadata files in the plugin.
The packager now selects only runtime modules, and native clients use that same
payload. All 35 extracted configuration/hook replay tests, 21 client-package
tests and nine actual macOS ARM client checks pass. All 28 locked upstream chart
members and its retained complete licence match packaged bytes. Explicit Syft
installed-package cataloging identifies four first-party npm occurrences;
initial empty scans, the uncatalogued Claude plugin manifest and zero Helm
components cannot establish complete third-party coverage. The narrow component
inventory/report choice and upstream notice provenance remain open.

The status vocabulary below is `Ready`, `Conditional`, `Not ready` and
`Not assessed`. Severity is the consequence of leaving the gap standing, not a
score for the implemented code.

## Docker reference programme

| Scope | Status | Exit evidence | Limit |
|---|---|---|---|
| Bundled loopback release | Conditional | Published v0.4.5 binds anonymous image retrieval to the same-run native Linux AMD64/ARM64 installation, authentication, sample, recreation and paired restore checks; local macOS/OrbStack source acceptance is recorded separately | Localhost HTTP and one host; Docker Desktop/WSL2, off-host custody and N-1 remain unqualified |
| Development Compose | Not ready | Repeat the clean-volume browser/product lifecycle on Linux and Docker Desktop; one macOS/OrbStack run passed | Explicit loopback HTTP; no reference security claim |
| Single-host reference | Not ready | Linux and desktop HTTPS runs with the restart matrix, joint logical database/key restore, Apalis canary and the implemented Operations view | One host; planned interruption; no HA, owned RPO/RTO or DR |
| External OIDC | Not assessed | Same product image boots against a named conformant provider | Configuration-only evidence is not provider support |
| Hosted promotion | Not ready | Published artifacts, off-host recovery, custody, abuse controls and runbooks | Compose evidence is necessary, not sufficient |

The current canonical graph has a proxy-only public edge, separate Synveda and
Keycloak databases/roles, production-mode Keycloak, containerized gateway and
worker, mounted secret files and a private OpenTelemetry Collector. Static
Compose checks cover the provider/runtime/OTLP matrix plus optional
observability and Apalis renders. The direct acceptance command, fixed restart
matrix and two-principal public-API team scenario are implemented and
deterministically tested. On 2026-09-10, the clean development path also passed
on macOS 26.6.2 arm64 with OrbStack Docker Engine 29.4.0 and Compose 5.1.2,
including PKCE browser login, worker Capture completion, exact issuer recovery
after PostgreSQL/Keycloak restarts and persisted receipt verification. A
subsequent canonical down/up retained the exact PostgreSQL volume and generated
key set. That one host run does not prove reference TLS, Linux or Docker Desktop
support, live database recovery or a published installation.

ADR-0105 removed the clean-engine/Colima simulation because it supplied no live
Docker evidence. Direct Compose/browser and native restart acceptance still
await repetition on Linux and Docker Desktop; the Compose logical recovery
entry points remain live-unproved on that supported-host matrix. The separate
Kind drill above does not close it. The logical database pair,
separate KMS/Keycloak recovery set and fresh private restore are implemented
and deterministically tested. The same-schema product-image upgrade lifecycle
and its read-only compatibility refusal are also implemented and
deterministically tested, but await live reference evidence. The
disabled-by-default Apalis 0.7.4 `skill_validation@1` canary is implemented
behind forced-RLS operation/attempt/outbox state with the native worker as
rollback. Its separate queue holds only opaque routing references, not business
state. Fresh isolated exact-role PostgreSQL acceptance covers its authoritative
operation/outbox concurrency, retry, cancellation, dead-letter and tenant
isolation; live Apalis startup/delivery/restart evidence remains pending. The
customer-safe Operations route is implemented from four bounded public APIs;
it deliberately labels the operational signals those APIs cannot yet provide.
Executable external PostgreSQL plus external OIDC and external OTLP wiring are
implemented deterministically but remain live-validation pending.

Deterministic logical recovery checks are implementation evidence only and do
not close the production P0. Live recovery on a supported host, encrypted
off-host retention, application PITR, RPO/RTO and recurring drills remain open.
ADR-0154 builds on ADR-0123's opt-in pgBackRest image. It adds custody
generations sealed once per change to an escrowed entry, scheduled base
backups bound to a generation by a KEK-keyed MAC, restore marks, a
fresh-target `pitr-restore` that proves the binding, WAL contiguity and a
clean verify of the selected backup before any change, a source-repository
archive guard, `kek-rewrap` and a recurring drill script. A 2026-10-22 local
two-point rehearsal used local TLS S3 and a stand-in identity database. It
restored product schema, keys and audit at two marks and the archive end and
refused eight faults before target change. It did not start the application
or use off-host storage, so the backup/PITR row below remains Not ready.
OpenTelemetry traces establish the core seam. External mode forwards traces
over public-PKI TLS through the same private Collector with bounded in-memory
queueing; private CA, authentication, mTLS and remote-receipt evidence remain
open. The optional bounded local
Collector-to-Prometheus path is implemented with loopback-only operator access,
72-hour/1-GB TSDB block-retention thresholds (not a disk quota) and
deterministic lifecycle/smoke checks. Live metrics visibility and richer
tenant-safe operational aggregates remain open; a general dashboard/support
platform remains later supportability work.

## Runtime and availability

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Gateway availability, statelessness and multi-AZ | Not ready | P1 | Helm fixes `replicas: 1` and `Recreate` (`deploy/helm/synveda/templates/gateway.yaml:1-16`). ADR-0124 adds source-only admission/drain ordering; ADR-0125 requires first stored-policy convergence for the current authority generation; ADR-0127/0128 add provisional 30-second gateway, core-worker and optional Apalis policy leases renewed only by complete successful bounded sweeps. None lifts that pin. ADR-0126 adds deployment-key-sealed pending login and CLI handoff rows at additive migration `0003`; the chart still refuses gateway and combined-worker replica settings (`deploy/helm/synveda/templates/_helpers.tpl`). | `make chart-lint`; `make check-deploy`; current live Kind acceptance deleted the CloudNativePG primary, observed promotion, repeated the same public context run and rechecked worker readiness | Isolated cross-process mock-IdP login and process-local policy revision refresh pass. A one-node Kind Helm drill passed baseline database failover and direct three-pod JSON/CLI login handoff, replay refusal and per-pod identity reads. Two audited test-pack revisions compiled on all three pods with maximum database-timestamp-to-metric lags of 1.065 and 4.945 seconds at light load. A governed project Configuration and second reviewer then selected a disposable policy pack; a restrictive revision changed `ScopeUpdate` from 200 to revision-specific 403 on all three pods with maximum database-timestamp-to-denial lag 5.259 seconds. The binding was disabled and the review grant revoked; the immutable version and referenced pack remain in the isolated cluster. A separate ordinary-role, content-free-audited invalid test pack made all three gateways fail policy refresh while database authority stayed ready: 486 paired authenticated/readiness samples closed by 28.996 seconds and reopened by 45.747 seconds from baseline after pack removal. A separate claimed-Capture Kind drill saw the worker withdraw readiness and cancel its blocked provider call 28 seconds after policy-only failure; after repair and fenced retry, two attempts produced one candidate. This is one-node/one-worker evidence. A separate two-worker Kind probe deleted the Capture owner pod: the other worker stayed ready, a different pod reclaimed the expired claim, and two provider calls (one cancelled) produced one candidate. This qualifies Capture only; Knowledge indexing can duplicate external embedding calls and directory pull lacks a cross-worker pass owner. ADR-0129 keeps one combined singleton and allows zero to two separate capture-only pods. The source profile passes real-process startup, and the chart counts each additional database pool while refusing a third pod. A source-image, one-node Kind run proved three distinct Capture claims, a cancelled call and fenced reclaim after capture-owner pod loss, and a separate provider 503 followed by one successful retry; all four tested batches committed one candidate each. The drill also exposed a retained CNPG standby unable to reconnect after promotion because `streaming_replica` lacked CONNECT on `postgres`; a narrow grant restored two ready instances. The source chart's required administrator bootstrap Job now grants that reserved role; a fresh chart-rendered two-instance cluster passed bootstrap, a maintenance-access check and replica restart. The retained one-node release upgraded to the fixed source image and passed its bootstrap Job with two CNPG instances ready. After crash-style primary loss, CNPG promoted the other instance and restored 2/2 readiness; three gateway pods repeated cross-pod login, policy reloads (3.917 and 4.937 seconds) and a restrictive 200-to-403 decision within 5.249 seconds. A graceful Pod delete had remained pending under CNPG's 30-minute termination grace, so planned switchover and a timed recovery objective are not qualified. Key rotation during login, multi-node loss, restrictive decision-level latency under production load, ownership of other worker families, provider-wide concurrency and rolling upgrade remain unproved. The source now exports unlabeled active-tenant and per-tenant stored-pack counts beside policy-sweep duration/outcome. A manual idle exact-role 32 × 4 local probe passed the five-second deadline (cold 0.353 seconds, slowest of five unchanged sweeps 0.026 seconds, full revision 0.324 seconds); it did not exercise traffic, multiple pods or faults. No owner-selected tenant/pack limit or cross-tenant failure isolation is qualified; proposed ADR-0131 maps the gateway, core-worker and Apalis tenant-lease boundary without changing the current global fail-closed rule. Database failover does not make the request plane HA. | A three-replica test begins login on one pod, finishes on another, observes a scope mutation on every pod within a stated bound, and loses a pod during traffic without an incorrect decision. | Gateway horizontal scale: extend cross-pod login through key rotation and multi-node loss, qualify fail-closed freshness at production traffic and prove other worker-family ownership before lifting the gateway or combined-worker replica refusals. | Choose policy-pack staleness and availability targets, then a refresh transport only if measurement requires it; reserve provider capacity before capture-only scaling. |
| Startup, liveness, readiness, drain and shutdown | Not ready | P1 | The gateway retains process liveness and database/schema readiness. The gateway now retries bounded deployment-key provision-and-unwrap checks before opening application readiness when a KMS is configured; disabled KMS retains bearer-only readiness. ADR-0124 now withdraws new request admission and readiness on SIGTERM before stopping HTTP, keeps its authority sentinel alive through in-flight drain, then stops background tasks and flushes telemetry. ADR-0125 also refuses readiness and application work until stored policy packs converge for the current authority generation. The separate core worker defaults to loopback-only health/readiness/metrics; the optional Compose observability profile permits only an explicit unspecified-address bind on private networks and publishes no worker port. It refuses work until schema, exact runtime role and initial policy convergence pass, continually re-proves epoch/role through a supervised authority sentinel, withdraws readiness on SIGINT/SIGTERM, cancels and joins supervised tasks within a configured 3–300 second bound, closes its pool and flushes telemetry (`crates/synveda-gateway/src/worker.rs`; `crates/synveda-gateway/src/shutdown.rs`). Gateway shutdown accepts 2–300 seconds so its cooperative cleanup and forced-join windows are both non-zero. | Real gateway subprocess acceptance now observes 503 readiness and new-work refusal while HTTP remains live after SIGTERM, then bounded exit; a synthetic in-flight request finishes after withdrawal. A separate exact-role process test forces a deployment-key attempt timeout, proves closed readiness until retry succeeds, and refuses readiness under a wrong KEK. Policy-gate route tests cover initial refusal, convergence and generation mismatch. Real worker subprocess tests cover boot outage, readiness, any-schema owner/elevated/membership/wrong-role refusal, live `BYPASSRLS` drift causing a non-zero critical-task exit and bounded idle SIGTERM; synthetic tests cover drain deadline, policy-expiry cancellation/readiness and configuration bounds. Both Compose manifests give the default 75-second join an 85-second outer window; Helm derives its outer grace as the configured join plus ten seconds. | The new gateway drain keeps its authority gate live until HTTP completes. The local small-team Kubernetes release drill observes cooperative gateway/worker exit and one claimed Capture retry after lease expiry. A further drill additionally observes a real claimed Capture provider socket cancelled on policy expiry with worker readiness withdrawn, then one fenced candidate on the second attempt. In-flight real-process HTTP drain, multi-replica shutdown and per-loop progress remain unproved; supervisor heartbeat proves scheduling only. | Process tests send SIGTERM during requests and claimed work, observe readiness fail first, complete or safely release work, flush telemetry and exit within the pod grace period; every permanent authority refusal exits non-zero. | Extend the measured single-instance shutdown through in-flight HTTP and per-loop progress before claiming broader availability. | Set request/worker drain SLOs and the allowed treatment of interrupted provider calls. |
| Durable jobs, retry, backpressure and dead-letter handling | Not ready | P1 | Capture uses the incremented attempt as a tenant/batch/owner fence, re-proves the claim after preflight, renews independently during extractor calls, checks statement-time expiry before terminal transitions, writes no candidate before the completion fence and terminalises an expired final attempt with content-free audit (`crates/synveda-store/src/capture.rs`; `crates/synveda-ingest/src/capture_worker.rs`). From v0.4.8, ADR-0158 and migration `0016` add a database-time `next_attempt_at`, a closed failure classification with capped `Retry-After`, deterministic jittered backoff bounded by five attempts and a cycle age, terminal reasons, an installation-wide provider-slot lease reserved inside the claim transaction and a governed, audited manual retry that keeps the attempt fence (`crates/synveda-ingest/src/retry.rs`; `crates/synveda-gateway/src/capture.rs`). Capture, Knowledge indexing, relaxation expiry and optional directory pull run in the separate supervised core worker. The isolated `skill_validation@1` canary separately has persisted next-attempt/cancellation/dead-letter state, attempt/effect fences, queue-age metrics and a transactional outbox; optional Apalis is only its replaceable transport. | Deterministic DB acceptance covers Capture fencing and exhausted-attempt audit plus Skill-validation duplicate dispatch, cancellation, retry/dead-letter and stale-delivery recovery; worker process tests prove strict boot/readiness and bounded idle SIGTERM. The exact-role `capture_retry` suite proves deadline-gated claims across workers, restart and a skewed worker clock, permanent closure, `Retry-After` capping, retry-age and attempt exhaustion, saturation rollback without spending an attempt, slot-expiry recovery, fence/reopen refusal for the runtime role and manual-retry authority, replay, bounds and staleness; a local three-process drill held a ceiling of two through owner SIGKILL, lease expiry, 429, 503 and a client timeout with one candidate per batch, and a source-image one-node Kind drill held it across one combined and two Capture-only pods through a force-deleted owner (slot refilled after one 60 s lease), 429 and 503 ([record](../demos/evidence/ops13-capture-backpressure-source-acceptance.json)). | Capture's schedule, quota and manual retry use provisional values pending owner adoption and lack multi-node and loaded queue-age evidence; there is no queue-age SLO or alert threshold. Knowledge indexing, directory pull and relaxation expiry keep their existing retry contracts. The Kubernetes release drill proves SIGTERM during claimed Capture and the gateway scale work proves policy-expiry cancellation during another claimed Capture; each recovered in two attempts with one fenced candidate. Two-worker Capture pod loss and a source-chart three-worker Capture pod loss have bounded one-node Kind proofs; the latter also passed one 503-provider retry. Other job families and live Apalis delivery remain unproved; Capture's provider-wide ceiling has one-node Kind evidence only. External provider effects are not exactly once. | Repeated provider failure creates bounded attempts with persisted next-attempt time, an inspectable retry/dead-letter state, queue-age metrics and no retry storm; restart, blocked-provider SIGTERM and two-worker tests prove one effect. | Capture retry and provider backpressure: retain claimed-work interruption coverage, then extend Capture's own retry schedule and bounded provider semaphore; do not generalise the Apalis experiment or migrate existing job families without separate evidence. | Define provider quotas, maximum retry age and manual-retry policy. |
| Provider degradation and cache correctness | Conditional | P1 | Context embedding has a timeout and lexical fallback (`crates/synveda-gateway/src/context_api.rs:1058-1091`); graph work has governed hop/fan-out/candidate/time/token ceilings (`crates/synveda-types/src/configuration.rs:211-275`). Scope ancestry, identity, grants, groups, assignments and Configuration are read in request transactions; cached Cedar fragments compare the exact supplied scope shape. Stored policy packs are compiled locally; ADR-0127/0128 now expire gateway admission and worker execution after 30 seconds without a complete successful bounded sweep (`crates/synveda-gateway/src/authz.rs`; `crates/synveda-policy/src/entity_store.rs`). | Context-run tests; planner-stage and degradation telemetry; configuration tests | Read-path degradation is explicit, but provider circuit breaking, restrictive decision-level policy latency under sustained traffic and multi-worker interruption remain absent; one-node three-pod probes saw 1.065- and 4.945-second compile maxima for two revisions, a 5.259-second maximum to a revised denial and policy-only failure closing all gateway leases by 28.996 seconds without losing database authority. One claimed-Capture worker lease closed after 28 seconds and cancelled the blocked provider request without an extra call while stale; a fenced retry produced one candidate after repair. There is no context-result cache, so no production cache hit-rate or invalidation evidence exists. | Dependency outage preserves authorised lexical results with a stable degradation code; a multi-replica mutation cannot serve stale authority; provider calls remain within configured concurrency and timeout bounds. | Keep lexical fallback; add dependency health/circuit metrics, measure the ADR-0127/0128 lease under loaded multi-pod mutations and claimed work before adding any result cache. | Choose acceptable provider-degradation window and whether semantic-only tenants may accept lexical fallback. |

## Authentication and tenancy

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Browser, CLI and service-token lifecycle | Conditional | P1 | Console sessions are sealed in Postgres with a 12-hour cap; CLI refresh exists; service tokens require a bounded `iat`/`exp` lifetime. ADR-0130 amendment 1 adds a forced-RLS self inventory (`/v1/me/console-sessions`), revoke-one/all and presented-credential revocation under tenant-only Cedar actions with content-free audit, and an opt-in per-issuer `bundled_keycloak` profile. Under `enforce` it refuses missing `jti`/`sid`, lifetimes over 300 s, revoked tokens or families and ledger failures (503) after tenant resolution. Refresh and console renewal verify the new bearer first; the worker purges expired ledger rows per tenant with lag and capacity gauges. | `session_revocation` database suite (12 cases), existing OIDC, console, CLI-login, service-identity and epoch suites; Cedar confinement test; the [isolated Keycloak probe](../demos/evidence/auth6-keycloak-revocation-probe.json) with two source gateways; hosted database acceptance (2,073 cases), PostgreSQL 14 to 18 and Helm operations on [PR #107](https://github.com/synveda/synveda/pull/107) | Source-only, in no published release. The live probe used Keycloak 26.7.2 in dev mode with the shipped Helm realm, not the production-mode bundled stack or published images. Denial was observed on the first request after commit on a loopback fixture, which does not qualify the 30-second bound under load. Ledger capacity and cleanup lag under representative load and multi-host replicas remain open. The lookup adds four statements per request (+2.4 ms p50, +2.8 ms p99 on a debug build over Docker Desktop). Bundled issuer documents do not yet enable the profile. No device binding or general API-key product. | For the qualified bundled-Keycloak profile, a committed revoke denies every request within 30 seconds under a healthy database, refresh-derived tokens cannot escape a revoked `sid`, self inventory/revoke is audited, and service identity disable remains immediate. | Run the probe against the production-mode bundled stack, then measure the bound and ledger capacity under load. | The owner decides the bundled default mode; external issuer profiles need separate live claim/refresh evidence; device binding remains outside the first slice. |
| Federated identity uniqueness | Conditional single-issuer; federation not ready | P1 | Persistent lookup still uses `(tenant_id, subject)`. ADR-0110 now rejects overlapping static issuer/tenant bindings and refuses a claim-bound issuer alongside another issuer (`crates/synveda-identity/src/oidc.rs`). | OIDC admission tests reject static/static and claim/static overlap before network or token use; single-issuer JIT and exact-role database suite | No durable issuer-qualified binding or governed provider replacement/linking. Replacing a tenant's issuer in place, directory email adoption and multi-issuer federation remain unsupported; configuration rejection alone does not migrate identities. | Canonical issuer/subject bindings, migration, relink, revoke and directory-projection tests prove no authority transfer across persisted identities. | Identity stitching: complete issuer-qualified binding history, proof/recovery and migration while retaining the narrower starter admission boundary. | Identity owner chooses link proof, recovery and treatment of existing identities. |
| Rate limits, quotas and abuse controls | Conditional single gateway; multi-gateway not ready | P1 | ADR-0159: every catalogued operation declares a cost class (`crates/synveda-gateway/src/routes.rs`); a pre-authentication source budget with private-network proxy trust and per-class principal/tenant/process budgets with bounded queues run before the tenant lookup (`crates/synveda-gateway/src/limits.rs`, `tenant.rs`); additive `0017` charges stored event bytes and created ContextRuns once in the accepting transaction (`crates/synveda-store/src/usage.rs`); `GET /v1/usage` and expiring narrowing overrides are Cedar-governed and audited. | `request_limits` exact-role suite; `crates/synveda-store/tests/usage.rs`; limiter unit tests; `admission_load` same-machine noisy-tenant harness; closed-label `synveda_admission_*` and `synveda_tenant_usage_*` metrics | Hot state is per process and resets on restart; no shared limiter store, so several gateways multiply budgets. Values are provisional; no declared load-envelope run, alerting or abuse alarms; SCIM is screened only before authentication. | One gateway: met in source (independent budgets, refusal before database work, stable 429 with bounded `Retry-After`, exactly-once usage, governed overrides; measured tenant isolation). Remaining: owner-adopted values, declared-envelope load and a qualified multi-gateway limit. | Owner adoption of ADR-0159 values; a distributed limiter decision with two- or three-gateway fault injection before lifting the one-gateway pin. | Product owner: budgets, raise authority and `UsageRead` audience; deployment owner: distributed limiter store and failure contract. |
| RLS, PDP and cross-tenant isolation | Conditional | P1 | Tenant tables enable and force RLS and requests set tenant context before Cedar decisions (`docs/SECURITY.md:11-31`). The adversarial inventory pins forced-RLS, identifier-oracle, principal privacy, context side-channel and VedaFlow evidence (`scripts/check-context-security.mjs:13-40`). | `make check-context-security`; `crates/synveda-store/tests/rls.rs`; `crates/synveda-gateway/tests/foundation_audit.rs`; deterministic and 10k security gates; the required CI `Database acceptance — workspace` job wires these and `authz_hierarchy.rs` through the exact-role gate in required-database mode (first hosted run pending) | Strong current evidence covers named boundaries, but cross-tenant isolation test harness's continuous API fuzzing remains open; DB superuser, host, compromised gateway and compromised worker are outside the boundary (`docs/SECURITY.md:247-248`). | Every tenant table is forced-RLS; direct-SQL and public-API generated probes cover all authenticated operations nightly with zero cross-tenant disclosures; changed routes enter the inventory automatically. | Extend the current route catalogue/security generator rather than creating a parallel harness; add restore-shaped and owner-role cases. | Security owner must define supported adversary and frequency/retention of nightly evidence. |
| Tenant provisioning, suspension, export and erasure | Not ready | P1 | Operator suspend/resume and a dry-run inventory run under the exact migrator principal and the exclusive tenant admission lock; every ordinary tenant transaction refuses a non-active tenant (`crates/synveda-store/src/rls.rs`, `crates/synveda-cli/src/tenant_lifecycle.rs`, ADR-0157). A sealed streaming tenant archive restores the same tenant ID into fresh storage at the same schema identity (`crates/synveda-cli/src/tenant_archive.rs`). Erasure under the interim fixture rules deletes a suspended tenant in a catalogue-derived order of leased, bounded steps, holds before deletion on revision holds, counts hidden rows and stores a content-free receipt (`crates/synveda-store/src/tenant_erasure.rs`, migration `0015`); `compose.sh tenant` and an opt-in Helm Job wrap the commands. | Store suspension-fencing, inventory-coverage, plan-versus-catalogue, guard and lease-reclaim tests; gateway existing/fresh-credential case; cross-process CLI lifecycle, populated erasure-with-canary and hold cases; fresh-storage archive round trip and damaged/oversized/wrong-key/wrong-schema refusals; Compose lifecycle and Helm contract checks; Knowledge-level forget tests | Suspension, restore and erasure are source-tested on small fixtures only. Erasure is gated behind an interim-rules acknowledgement until owner decisions exist; Skills, Tools, Configuration, capture and directory rows are not yet populated before erasure; no scale, cross-major or published-artifact restore evidence; wrappers are not run against a live deployment. Deployment reset is not tenant erasure. | A populated tenant can be suspended, exported, restored into a fresh instance, erased with zero tenant references, and given a verifiable content-free destruction certificate; interruption resumes safely. | Re-cut tenant lifecycle against epoch 3: inventory all tenant FKs, durable ordered lifecycle state machine, restore format/version check and erasure verification. | Legal/privacy owner defines retention, holds and certificate semantics. |
| Directory integrations and support access | Not ready | P1 | SCIM and bounded Entra/Okta pull implementations exist, but live Entra/Okta evidence is explicitly absent (`docs/SECURITY.md:263-264`). Bounded bootstrap/operator authority is documented as an exception (`docs/SECURITY.md:20-21`). | Directory fixtures and gateway/store tests; content-free audit chain | No live vendor tenant verification, provider-degradation SLO, audited time-bound support-access workflow or tested break-glass recovery/rotation ceremony. | Each claimed provider passes create/update/group/remove/disable/rate-limit recovery live; support access is requested, approved, expiring and chained; break-glass drill closes and rotates credentials. | Keep SCIM and pull on one projection; add provider-specific live suites and a narrowly scoped support grant workflow. | Requires real vendor tenants/credentials and an owner-approved support/break-glass policy. |

## Data durability

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Backups, PITR, restore drills, RPO and RTO | Not ready | P0 | ADR-0154 selects pgBackRest PITR for bundled Compose PostgreSQL 17 (one WAL stream for product and identity). The source lifecycle now seals a custody generation under a separate custodian key once per escrowed-entry change, binds scheduled base backups to it without that key, records restore marks, and restores only into a fresh project after proving custody/image/repository binding, a clean verify report and WAL contiguity, with archiving off and a source-repository archive guard. A recurring drill script records result, duration and age. Writer-paused logical archives remain the fallback. A 2026-10-22 local two-point rehearsal (real `pitr` image, local TLS S3, product schema, keys and audit, stand-in identity database) restored two marks and the archive end with an equal frozen audit prefix and refused eight faults before target change. A local application drill then ran the real Compose actions with the full graph: `point-1` and `latest` restored with the exact audit heads and browser login in 391 and 439 seconds, losing only unarchived writes. ADR-0122's CNPG seam is static only. | Deterministic custody, planner and Compose lifecycle tests; local two-point custody rehearsal; local application drill (partial pass); receipt-free restored-target check run live on a source, an empty state volume and a target restored by PITR from local S3; small-team Kubernetes release local Kubernetes joint logical restore; no off-host PITR drill | No off-host bucket, custodian or schedule exists; the owner-chosen RPO/RTO and window are unmeasured. A 2026-12-21 live `pitr-drill.sh` rerun failed because Keycloak realm convergence overran its health budget and the drill could not remove its target under a retained lock. With both fixed, a 2026-12-22 rerun on the same local store passed and removed its target ([Backup/restore & DR](backlog/OPS-5.md)). Index readiness has not been checked on a restored target. The published consumer bundle has no `pitr` image. The CNPG schedule has no live object-store, retention or PITR evidence. | Encrypted backups and WAL archive restore a production-shaped cluster to a chosen point; current schema, Knowledge heads/index rebuild and audit chain verify; measured RPO/RTO meet documented targets in a recurring drill. | Run `pitr-seal`, a scheduled `pitr-backup`, two `pitr-mark` points and `pitr-restore` against the owner's bucket and custodian on an isolated host with public-API acceptance, record RPO/RTO under the backup/restore & DR definitions, then schedule `pitr-drill.sh`; qualify CNPG separately. | On 2026-11-01 the owner chose the destination type, 14-day window, 15-minute RPO, 4-hour RTO, custody and drill cadence (backup/restore & DR brief); on 2026-12-20 and 2026-12-21 a daily base backup, a compliance lock of at least the window plus one interval (16 days while each backup completes within a day of its scheduled start), weekly drills before expiry and the custodian key on the restore host (ADR-0154 amendment 1). The concrete bucket/region, custodian and cost remain. |
| Schema migration, upgrade and rollback | Not ready | P1 | ADR-0121 keeps the published v0.4.3 baseline. ADR-0152 adds published convergence `0011` and the portable lineage. ADR-0156 sets the upgrade contract in the [upgrade guide](UPGRADING.md): a closed compatibility table, a planned interruption with no mixed-version serving, and a recovery direction for every phase. The migrator refuses installed-schema DDL while gateway or worker sessions are connected, waiting up to a bounded writer drain. Lock waits are bounded server-side (60 s boundary, 10 s per migration, `55P03`). Errors name their phase, and Helm sizes the drain from the shutdown grace. The [published v0.4.6 → v0.4.7 drill](../demos/evidence/ops6-published-upgrade-drill.json) used published bundles and images with the candidate launcher on one Linux Docker VM. All tenant digests and the frozen 313-event audit prefix were unchanged. An injected lock wait, killed and competing migrators, and a PostgreSQL restart each rolled back, then rolled forward. The previous binary refused the new schema before serving or writing, and the v0.4.6 bundle restored the pre-upgrade set exactly. A clean run took 384 s (377.9 s readiness gap, 353 s of it Keycloak's restart; DDL 10 ms). | `cargo test -p synveda-store --test epoch -- --test-threads=1` on an exact-role fixture (48 passed, five new: writer drain, bounded locks, interrupted stamp, stamp ahead); `scripts/evaluation-upgrade.test.mjs`; `scripts/check-helm-contract.mjs`; the upgrade drill records | The drain, bounds and upgrade command shipped in v0.4.8. The [published v0.4.7 → v0.4.8 drill](../demos/evidence/ops12-048-upgrade-drill.json) ran them with both releases' own launchers on one Linux arm64 Docker engine. The lock bound and the writer drain each refused without loss, and the run then resumed. v0.4.7 refused `0018`, the stamp repair touched only the marker, the v0.4.7 bundle restored the pre-upgrade set, and a clean run took 230 s (225 s readiness gap). Its v0.4.7 installation was fresh, so it drilled the portable lineage. The [published-lineage drill](../demos/evidence/ops6-published-lineage-drill.json) then took a fresh v0.4.6 through v0.4.7 (published commands only) to v0.4.8 with the same results, including the DBA's pgvector catalogue update and a restore that recreated the catalogue at 0.8.7. The [published v0.4.8 → v0.4.9 drill](../demos/evidence/ops12-049-upgrade-drill.json) repeated the lock-bound and writer-drain injections, the refusals and the restore from a fresh v0.4.8; a clean run took 303 s (300 s readiness gap). It found three gaps: the v0.4.8 gateway reported ready against an interrupted stamp of the constraint-only `0019` (its migrator and check refused, and its worker was not tried); a failed Keycloak realm convergence was not retried, so the upgrade needed `stop` before its rerun; and the launcher's message after a refusal ignores the ledger. v0.4.10 publishes the fixes for the first two. In the [published v0.4.9 → v0.4.10 drill](../demos/evidence/ops12-0410-upgrade-drill.json), a failed realm convergence was retried within one `upgrade`, and one held past the launcher's limit recovered by rerunning without `stop`. That pair runs no migration, and a clean run took 340 s (338 s readiness gap). After the held failure the launcher still said the schema change began. The [published v0.4.10 → v0.4.11 drill](../demos/evidence/ops12-0411-upgrade-drill.json) ran the open transition `0019..0021` from a fresh v0.4.10: writer-drain and lock-bound refusals each resumed with the same command, v0.4.10's worker, check, migrator and `up` refused the open states they were run against, four restores matched apart from the stamp's `updated_at` and the known flattened constraint text, and a clean run took 235 s (233 s readiness gap). It found that v0.4.11's read-only check passes (exit 0) an open transition over the `0019` ledger, and refuses it (exit 1) only once a migration inside the transition has committed. In v0.4.12, the check refuses every open transition, and after a failure in `migrating` the launcher runs it, so it no longer says the schema change began when no migration is open. The [published v0.4.11 → v0.4.12 drill](../demos/evidence/ops12-0412-upgrade-drill.json), a pair that runs no migration, drilled the passing branch: after a boundary-lock refusal (`55P03`, 60 s) the check passed and the launcher directed a rerun. It reached the refusing branch only over a transition set by hand. A clean run took 250 s (248 s readiness gap), and one restore matched apart from the stamp's `updated_at` and the known flattened constraint text. It found that v0.4.11's gateway and worker accepted the upgraded database and reported healthy, so the launcher's completion message is wrong for this pair, and by inference its `migrated` message, since no `migrated` failure was injected. v0.4.13 publishes ADR-0156 amendment 3, which makes both messages state only the direction. The [published v0.4.13 → v0.4.14 drill](../demos/evidence/ops12-0414-upgrade-drill.json), another pair that runs no migration, printed the completion message after a clean run and the `migrated` message after the new gateway was stopped; the same command later finished. A clean run took 283 s (281 s readiness gap), and one restore matched apart from the same two differences. The v0.4.12 → v0.4.13 pair has not been drilled. The [published v0.4.8 → v0.4.9 chart pair](../demos/evidence/ops6-published-chart-pair-drill.json) ran once on a disposable single-node Kind cluster with bundled PostgreSQL and Keycloak; its injected Job failures resumed, its restore matched, and a clean run of the restored external-database installation took 49 s from writer stop to `helm upgrade` return (52 s readiness gap). It [found](backlog/OPS-6.md#published-v048-to-v049-chart-pair-on-kubernetes-2026-11-19) no same-mode restore, `helm upgrade` restoring all replicas at once, and no rule for which image overlay an upgrade takes. Every recovery set was a same-host logical backup, not the off-host PITR set. The datasets were small, so no measured time is a size envelope. The support window and a planned maintenance outage were chosen on 2026-11-01, and the outage's 30-minute maximum on 2026-12-20. | N-1 production-shaped data upgrades to N on the installed-host and Helm routes. Every injected phase resumes or restores within the owner-approved window, and incompatible builds refuse before serving. | On a pair that runs a migration, drill the launcher's refusing branch, a refused writer drain and the check over a transition left open on the old ledger; let the launcher offer the installed release without a restore when nothing committed; give Kubernetes a same-mode restore, an upgrade overlay rule, a replica order and a rollout against an open transition; repeat against the off-host recovery set and an owner-sized dataset. | Support window (current and previous release) and a planned maintenance outage chosen 2026-11-01, with a 30-minute maximum set 2026-12-20; the minimum rehearsal dataset and pre-1.0 reset end date remain. |
| Index reconstruction, re-embedding and plan stability | Not ready | P1 | Embeddings retain model and dimension and graph/search can fall back. ADR-0160: the dense Knowledge statement plans with its arguments on every execution (transaction-local `force_custom_plan`, restored after the statement; `crates/synveda-store/src/knowledge_search.rs`), and additive `0018` caches the cleanup-authority routines' plans. On the base commit a 50,000-item broad search went generic at execution 6 on one pooled connection; the generic plan was 1.2–44 times slower; no plan used HNSW and recall was exact; withdrawn-source rows each cost about 35 ms ([evidence](../demos/evidence/ctx7-dense-plan-stability.json)). | `crates/synveda-gateway/tests/dense_plans.rs` (four default database tests, also in the PostgreSQL 14–18 compatibility list; operator benchmark `demos/ctx-7-dense-plans.sh`); `make eval-retrieval`; Knowledge index metrics including `synveda_knowledge_index_lag_seconds` | No production rebuild runbook/SLO or generation cutover evidence. The dense leg is an exact item-driven scan whose cost grows with the admissible scope set (planner chain 55 ms p50 at 10,000 items, 268 ms at 50,000; Knowledge search 0.40 s and 2.1 s) on one M5 Max host with PostgreSQL 17.11/pgvector 0.8.7 only; an ANN path for larger tenants is unbuilt; hosted 14–18 runs of the new suite are pending. | Rebuild from restored Postgres creates a named generation, serves old generation until atomic cutover, reports lag, and meets measured recall/latency at representative tenant sizes; execution 1 and 6 use the chosen plan (met in source tests and the benchmark). | Add resumable generation rebuild/cutover and restore drill coverage; reopen the vector index scale decision at the ADR-0160 reversal trigger. | Approve the 10,000-item tenant corpus and admissible-set bound; choose supported embedding models/dimensions. |
| Audit restoration, WORM, SIEM and legal hold | Not ready | P1 | The chain is tamper-evident and content-minimised, not WORM (`docs/SECURITY.md:18-19,249-250`). Immutable audit retention and SIEM streaming remain scheduled signed export and SIEM work (`docs/backlog/AUD-3.md:13-19`; `docs/backlog/AUD-4.md:13-19`). | Audit append/verify metrics; API/export verification tests; small-team Kubernetes release restored frozen-prefix hash equality | A DB superuser can delete the chain; no external anchor/object lock, continuous SIEM stream, recurring production restore drill or tenant/legal-hold extension. | Frozen-head export verifies offline from object-locked storage; restored DB verifies the same prefix; SIEM delivery is retryable/idempotent and monitored; holds prevent governed erasure where policy requires. | Build one durable audit export/outbox feeding object lock and OTLP/CEF, reusing canonical hash inputs. | Compliance owner chooses WORM target, retention, hold and SIEM schema. |
| Data export, retention and erasure coverage | Conditional | P1 | Knowledge forget removes authorised plaintext/embeddings/source payloads and retains content-free evidence (`docs/SECURITY.md:62-66`); the tenant archive streams every portable tenant table in bounded sealed frames and restores into fresh storage (`docs/TENANT_LIFECYCLE.md`). | Knowledge lifecycle/erasure tests; tenant archive round-trip and refusal tests | Tenant erasure exists only under interim fixture rules and honours revision holds alone; legal hold is otherwise incomplete, and neither the archive's declared bounds nor erasure are measured against a large tenant. | Property tests inventory every content-bearing table; erasure/hold outcomes are complete and retryable; export streams within byte/time bounds and imports into a clean tenant with identical canonical evidence. | Complete tenant lifecycle around a versioned streaming archive; keep Knowledge forget as the lower-level primitive. | Privacy owner defines subject/tenant scope and required evidence retention. |

## Security and supply chain

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Dependency, npm, container and CI supply chain | Conditional | P1 | `cargo-deny` enforces sources, advisories and licence policy (`deny.toml`); CI also checks npm/corpus/container inventories (`.github/workflows/ci.yml:45-111`). Every external deployment Dockerfile base is now required to use a readable tag plus full SHA-256 digest. CI actions are pinned to immutable commits in `.github/action-pins.json`. PR jobs use hosted runners and read-only repository permissions; checkouts retain no token, and reusable Rust/Kind cache publication is limited to main pushes. Chart/runtime support remains subject to its image inventory. | `cargo deny check`; `make check-npm-licences`; `make check-chart-images` | Pinning is not vulnerability scanning or provenance. Bundled and fixture images now use the patched pgvector 0.8.7 (ADR-0153). The legacy 0.8.2–0.8.6 profiles, which the [upstream IVFFlat report](https://github.com/pgvector/pgvector/issues/1036) affects, are a dated exception until 2027-01-31; hosted, published-artifact and provider qualification is open under [Small-team Kubernetes release](backlog/OPS-11.md#patched-pgvector-087-checkpoint-2026-10-21). No container/npm advisory gate, complete runtime image lock or documented remediation SLA. Fork workflow execution for the contributor-hardening increment still requires hosted evidence. | Every released dependency/image/action has an immutable identity, vulnerability result and approved exception with expiry; release blocks critical findings and emits the inventory used. | Add lockfile/container scanners and action/runtime-image pin checks to release CI; keep current licence and Dockerfile-base gates. | Security owner defines severity SLA and exception authority. |
| Inbound transport and Kubernetes workload isolation | Not ready | P1 | Helm requires HTTPS except for its explicit development relaxation. Enabled HTTPS ingress requires a host-matching TLS Secret or an explicit upstream terminator and forwards only application paths. Gateway, worker, install and optional TEI pods disable ServiceAccount-token automount. The chart renders opt-in NetworkPolicies; they are disabled by default. | Helm render/lint and static workload-contract checks; current live Kind acceptance completed Keycloak login/context with token automount disabled | No production profile proves encrypted external transport or enforcing CNI ingress/egress boundaries, and workload-token/undeclared-egress refusal lacks live negative evidence. | A production render requires HTTPS or an explicitly tested trusted TLS terminator, disables unused token automount, applies default-deny NetworkPolicies with named dependencies, and passes login/context while plaintext ingress, Kubernetes credential access and undeclared egress fail. | Qualify the existing opt-in policies with declared endpoints and enforcing CNI negative probes before selecting production values. | Operator chooses ingress/TLS/DNS/egress endpoints, certificate ownership and any genuine Kubernetes API need. |
| Release signing, SBOM and provenance | Not ready | P1 | v0.4.5 passed exact-source full main CI, native Compose/four-mode Helm qualification and anonymous verification in both public registries. All 55 public files matched their server digests; the checksum inventory has an independently verified GitHub workflow attestation. The tagged draft-by-ID publisher completed successfully. The [release record](../demos/evidence/ops12-045-controlled-release.json) retains the actual source, runs and hashes. | `make check-release-parity`; signed 53-payload inventory and all 55 server asset digests; tagged native/public reports; independent publisher verification | Published installers enforce publisher verification under ADR-0132. Complete archive/chart SBOM coverage, third-party notice provenance, OS code signing/notarisation and publisher revocation remain open. | Each archive/image/chart has an SBOM, identity-bound signature and verifiable build attestation; installer verifies before replacing files; compromised-key revocation is documented and tested. | Complete broader SBOM/notice coverage, native signing/notarisation and publisher revocation evidence. | CI Result, registry access and the release environment are configured; separate `v*` creation and immutability rulesets are configured; native signing/notarisation accounts remain separate. |
| Key plane, rotation and secret custody | Not ready | P0 | Gateway and worker build the same fail-closed KMS contract through the shared bounded direct/file configuration loader (`crates/synveda-gateway/src/runtime_config.rs`). Helm mounts distinct migrator, gateway and worker database credentials plus issuer/KMS files; tenant convergence alone receives the install Job's KMS projection for key admission. Its executable contract check rejects missing wiring without rendering plaintext. Local tenant-key rotation/re-encryption exists under the install guide's key-management section. | Store/CLI/config tests; `make chart-lint`; current Kind acceptance; key-open/rotation metrics | The local joint database/KEK restore opens a pre-backup sealed console session, but live secret-value rotation and production custody remain unproved. There is no cloud KMS/HSM/customer-managed provider or automated KEK rotation. | A fresh Helm install signs in, stores/rotates/opens a tenant secret, restarts and restores from backup without plaintext key in values/rendered output; KEK loss and wrong-key cases fail visibly. | Local custody now has a sealed per-generation recovery bundle and a compare-and-set `kek-rewrap` ceremony (ADR-0154, locally rehearsed on a restored copy). Next exercise both against a live deployment and implement a separately reviewed custody provider only when the owner selects one. | First offer chosen 2026-11-01: local file-backed KEK, sealed recovery bundle held offline by a customer-named custodian, yearly replacement. Helm Secret delivery and any cloud custody provider remain. |
| SSRF, archive traversal and bounded external input | Conditional | P2 | Request bodies inherit a 2 MiB ceiling and riskier DTO/import readers add tighter bounds (`docs/SECURITY.md:51-54`). OKF remote import rejects private addresses and redirects (`docs/SECURITY.md:261-262`); directory clients have 5s connect/30s request timeouts (`crates/synveda-identity/src/directory/mod.rs:385-400`). | `make check-context-security`; OKF, directory and archive tests; [Rust architecture review](RUST_ARCHITECTURE_REVIEW_2026-09-29.md) | The local OKF directory reader now caps traversed entries and actual bytes, but concurrent filesystem replacement is not descriptor-pinned. Tenant export/open still assembles or reads whole archives in memory; egress allowlists/network policy and decompression/streaming resource telemetry are not production-proven. | Boundary tests cover redirects, DNS rebinding, symlinks, file count, expanded bytes, slow bodies and cancellation; archive/export memory stays bounded under the maximum supported tenant. | Stream the local archive format with a hard byte limit; deploy egress NetworkPolicies and retain the existing URL validation. | Deployment owner defines allowed egress and maximum archive/tenant size. |
| MCP, Tool, Skill and prompt-poisoning boundary | Conditional | P1 | Gateway Tool tests are discovery-only; it never launches imported stdio commands or proxies arbitrary tool calls (`docs/SECURITY.md:25-27,259-262`). Skill validation executes no bundle code; Configuration narrows external providers (`crates/synveda-types/src/configuration.rs:410-426`). | Tool/Skill/OKF tests; `make check-context-security`; security evaluation | No MCP OAuth execution proxy, enterprise egress policy, artifact signature/revocation feed or live poisoning red-team evidence. Local client stdio runs in the user's trust domain. | Revoked Skill/Tool versions disappear at the next resolution; signed provenance and exact version are visible; remote discovery/OAuth obeys scope/egress/timeout budgets; poisoning corpus stays at zero leakage/unauthorised invocation. | Keep discovery and invocation separate; add signature/revocation metadata first, then design OAuth execution only with a concrete client need. | Security/product owner decides whether Synveda ever proxies execution and which signature authorities are trusted. |
| Vulnerability and incident response | Not ready | P1 | `docs/SECURITY.md` is an implementation boundary and adversarial inventory, not a vulnerability-reporting policy or incident runbook (`docs/SECURITY.md:1-6`). | Security gates and audit chain | GitHub private vulnerability reporting is enabled and root `SECURITY.md` documents intake and disclosure. No response SLA, severity/triage process, credential-compromise playbook, customer notification process or practiced incident exercise is established. | A report has a private intake, owner, SLA and disclosure policy; a tabletop rotates signing/KEK/provider credentials, preserves evidence and produces customer-safe communication. | Assign private-intake ownership and define incident/credential-compromise runbooks linked to release and operations evidence. | Legal/security owner supplies contact, disclosure SLA and notification obligations. |

## Observability and supportability

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Traces, metrics, logs and sensitive-content defaults | Conditional | P1 | The telemetry module installs OTLP tracing and Prometheus (`crates/synveda-gateway/src/telemetry.rs:212-280,292-336`) and describes PDP, Capture, audit and key signals (`crates/synveda-gateway/src/telemetry.rs:363-382,412-452,485-506`); planner metrics are emitted by the context API (`crates/synveda-gateway/src/context_api.rs:74-81,1897-2019`). Security tests pin content-minimised audit and adapter redaction (`docs/SECURITY.md:218-243`). Canonical Compose optionally uses a closed private Collector scrape/fan-in and digest-pinned Prometheus with loopback-only access and bounded retention; the same Collector can export traces over public-PKI TLS to one external OTLP/gRPC authority. | `/metrics`; OTel exporter; Compose contract/runtime/lifecycle mutation tests; observability and redaction tests | Live Collector-to-Prometheus and external-OTLP visibility are unproved on a supported Docker host. External export has no private-CA, authentication-header or mTLS path, and readiness does not prove remote receipt. The unauthenticated gateway `/metrics` route shares its main listener; canonical Caddy returns 404 for it, and Helm ingress now omits it. Direct ClusterIP access still reaches that listener. There is no production alerting, log schema/version contract, end-to-end dropped-telemetry alarm or documented sensitive-field allowlist for support export. | A production-shaped outage/error can be traced gateway-to-store/provider without payloads; application metrics leave only through a private Collector; telemetry loss is alerted; a fixture scan proves secrets/session/Knowledge bodies absent from default exports. | Prove both Compose telemetry modes live, test ingress route refusal and add a machine-checked telemetry field policy/release marker. | Owner chooses telemetry backend, region and retention. |
| SLOs, alerts, usage, quota and cost | Not ready | P1 | Request latency and context-token histograms exist (`crates/synveda-gateway/src/telemetry.rs:18-32,292-327`); eval reports p50/p95 and tokens (`crates/synveda-eval/src/report.rs:590-610`). | Eval baselines; raw Prometheus metrics | No availability/error-budget SLOs, alert thresholds, queue-age/index-lag/provider-health alerts, per-tenant usage/quota model or cardinality-reviewed cost dashboard. | Published SLOs have recording/alert rules and synthetic checks; per-tenant usage is aggregatable without tenant/principal labels on hot metrics; alerts link to runbooks and release markers. | Operational signals and recovery runbooks: define a small SLI set for availability, context latency/error, ingest lag, Capture retry age, index lag and restore age; request limits and tenant usage budgets owns tenant usage accounting. | Product/operations owners set SLOs, budget semantics and on-call. |
| Customer and internal operations UX | Not ready | P1 | The console Operations route composes bounded durable-operation, Sessions, context-runs and Capture list APIs for the selected project. It shows independent loading/empty/partial/failure states, explicit staleness and safe progress/degradation/failure vocabulary without rendering content, private identifiers, queue-provider identifiers, separately protected candidate counts or zero-filled context-list aggregates. Existing `/metrics` remains a separate infrastructure endpoint. | Operations console tests; generated public API; Prometheus | The public API does not yet expose dependency/worker heartbeat, context latency/token, Knowledge/index, Skill/MCP, backup or provider-health aggregates. There is no internal SaaS operator plane. | Customer views disclose only authorised aggregates and show loading/partial/stale/degraded states; internal views show regional/version/queue/DB/provider/backup health with audited support access. | Add only the missing bounded aggregate APIs justified by customer decisions; do not infer them from infrastructure probes or policy-filtered empty pages. Build any internal support console separately. | Decide SaaS region model, cost source and support-access authority. |
| Runbooks, release markers and support workflow | Not ready | P1 | The Compose guide now documents logical backup, fresh isolated restore, cleanup and interrupted-lock/writer recovery; install and security limits are current. | Deterministic Compose recovery/lifecycle tests plus the small-team Kubernetes release native Kubernetes recovery drill and consolidated installation/configuration/operations guide | The Kubernetes runbook covers health, quiescence, native recovery, upgrade refusal and safe uninstall. Owned production alert/runbook coverage, recurring drill cadence, telemetry release markers and audited support escalation remain absent. | Every P0/P1 alert links to a tested runbook; deploy emits version/schema/config markers; quarterly exercises record restore, provider outage, key loss and rollback evidence. | Operational signals and recovery runbooks: run the reference recovery guide on disposable hosts, then add production runbooks only as their mechanisms land. | Drill cadence set 2026-11-01 and changed 2026-12-21 (weekly automated with expiry after each pass, quarterly manual); assign service owner, on-call and support tiers. |

## Performance and cost

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Load, soak and concurrency | Not ready | P1 | `synveda-eval load` and `evals/load.sh` run a mixed public-API workload with reviewed governance, Capture, stale reviewed edits and cross-tenant refusal probes through baseline, burst, noisy-tenant, provider and database fault, recovery and sustained phases, with latency measured from scheduled time and resumable content-free reports ([capacity](CAPACITY.md)). On one M5 Max host at the proposed 1x (24 agents, release builds, 8-connection pools): appends p95 25–28 ms; ContextRun p95 86 ms early, 196 ms after an hour as data accumulated; isolation held in every phase; gateway and worker memory flat; storage about 3.9 GB/day with no purge. A 20-fold second tenant raised the measured tenant's ContextRun p99 to 0.95 s in one run and 7.4 s in another (pool acquire p99 16 ms against 1.7 s); tails under contention did not reproduce on this host. A shared 1,000–10,000-item corpus costs 0.7–1.3 s per ContextRun. At 10x (240 agents) the pool saturated: append p99 5.2 s, ContextRun p99 7.1 s, 9% of appends refused with 429, gateway CPU about 0.18 cores. | `make eval-load-smoke` (nightly Extended Tests); `make eval-load LOAD_PROFILE=<profile>` with `first-offer-1x`, `first-offer-10x` or `soak-24h`; `synveda-eval load-check`; `crates/synveda-gateway/tests/session_ingest_load.rs`; `crates/synveda-gateway/tests/admission_load.rs` | The 24-hour soak has not run; no reviewed baseline exists; one macOS host, host-process binaries and a stub provider only; default admission limits do not isolate latency from a 20-fold noisy tenant; contention tails varied several-fold between two identical runs; ContextRun latency grows with accumulated data and the dominant term is not isolated; no retention purge bounds storage. | A declared concurrent workload runs for 24 hours with bounded memory/disk/queue age, no cross-tenant fairness failure, stable p95/p99 and recovery after DB/provider faults. | Run the soak; isolate the ContextRun growth term; decide cross-class or per-tenant process concurrency below the pool; promote a reviewed baseline from Linux production-shaped hardware. | The proposed envelope is the first offer's candidate, approved only after the 24-hour soak (2026-11-01); decide retention, noisy-tenant fairness and test hardware. |
| Context/ingest/extraction latency, query plans and growth | Not ready | P1 | Planner-stage and extractor histograms exist (`crates/synveda-gateway/src/context_api.rs`; `crates/synveda-ingest/src/capture_worker.rs`); pool acquire, pool connections and Knowledge indexing lag are now exported. ADR-0160 settles dense plan stability. The 1x run attributes ContextRun time to the `retrieve` stage (about 15 ms rising to 95 ms mean as data accumulated), with Cedar `authorize` flat at about 8 ms; Capture queue wait p95 about 1 s; indexing lag about 1 s, 277 s while draining after a provider outage ([capacity](CAPACITY.md)). | Deterministic/retrieval evals; `crates/synveda-gateway/tests/dense_plans.rs`; load profiles and `demos/ctx-7-dense-plans.sh` | No production p99 context target by corpus size; ContextRun p99 exceeded the 150 ms engineering budget in every assessed phase of the clean 1x run (met only in an earlier run's baseline) and a shared 1,000–10,000-item corpus costs 0.7–1.3 s per ContextRun; the dense and lexical legs scale with rows in scope under per-row restrictive policies; no storage-growth model beyond the measured rate. | Representative 1x/10x corpora publish p50/p95/p99, throughput, pool wait, plans, index lag and byte growth; regression thresholds fail without baseline rewriting. | Isolate the retrieval growth term, then size the corpus bound and budgets from the ContextRun-at-scale measurement; add a reviewed baseline. | Set supported corpus/event retention and latency/cost budget. |
| Token budgets, disclosure and measured value | Conditional | P1 | Governed context limits requests to 100,000 tokens and graph work to smaller explicit ceilings (`crates/synveda-types/src/configuration.rs:21-36,173-200`). The default profiles use 1,500 context tokens and bounded graph budgets (`crates/synveda-types/src/configuration.rs:511-547`). Deterministic and BGE-M3 baselines gate token/quality metrics (`evals/baseline.json:3-27`; `evals/baseline-retrieval.json:3-36`). | `make eval`; `make eval-retrieval`; tokens-per-context histogram | Budgets are Configuration/profile values, not an evidenced harness/model matrix. There is no billing-grade provider cost, cost per useful context run, prompt-cache hit evidence or workload-level outcome/latency/cost trade study. Subscription harness token cost cannot be inferred as billed spend. | Reports join exact delivered tokens, latency, helpfulness/correction and provider-reported usage when available; every supported harness/model has a measured bounded budget; estimates are labelled; quality cannot regress to meet a token target. | Add a versioned outcome/cost report around existing context feedback and eval signals before changing selection. | Harness/provider must expose reliable token/cache/billing data; owner defines “useful.” |

## Release and platform

The 2026-09-30 consumer installation and harness setup / ADR-0132 source increment requires installer verification
of the signed checksum inventory before fetching or executing remote release
code. It fixes publisher/workflow/tag/runner policy and requires an expected
source commit plus trusted GitHub CLI. Forty focused tests pass. A real GitHub
CLI 2.100.0 macOS arm64 check verified v0.4.3, rejected wrong tag/source and
corrupted inventory, and the source bootstrap installed the published native
client through HTTPS and a signed local mirror; wrong-source reinstall retained
its manifest. Native Windows policy/refusal fixtures and all six archive jobs
passed in the exact-source hosted drill above. These fixtures do not qualify
real Windows issuer login or signed future publication. Published installers,
complete artifact SBOMs, vulnerability policy and OS signing remain separate
gates. This does not change the readiness verdict.

The following consumer installation and harness setup / PR-13 source increment retains exact first-party
`LICENSE`/`NOTICE` bytes in release archives, independently copied plugin
packages, the chart and all six Synveda image targets. Release assembly now
requires native client notice checks, regular exact-byte archive notices and
source-matching image notice hashes. Local macOS arm64 installation/reinstall,
installed-CLI tests, extracted plugin replay and real chart-package checks pass.
All six native client targets and both image architectures now pass carriage
qualification in the hosted source drill. Complete third-party notice/SBOM
review and the supported platform/version window remain open. Earlier
published artifacts are unchanged.

The [published product SBOM inspection](../demos/evidence/ops12-published-sbom.json)
verified v0.4.3's signed registry inventory, then inspected both immutable
product-image SPDX documents. Each lists 108 packages, no Cargo package URLs
and no Cedar or SQLx packages. Image attestation presence therefore does not
establish Rust dependency coverage; archive/chart and bundled JavaScript
coverage also remain open. The consumer installation work must require expected dependency content,
not just a valid SBOM envelope, before production promotion.

[ADR-0133](adr/adr-0133-embed-rust-dependency-inventory-in-release-binaries.md)
now embeds pinned Rust metadata in product/browser images and requires actual
OCI subject/hash and Cargo-content checks during candidate creation and assembly.
[Local native ARM evidence](../demos/evidence/ops12-oci-rust-sbom.json)
contains 351/295 distinct Cargo identities and an ordinary-binary refusal.
The [clean OCI source qualification](../demos/evidence/ops12-oci-source-qualification.json)
binds source `3beeb1cb` to all 23 successful CI jobs, 15 successful nonpublishing
Release jobs, the original 31-payload inventory and both native image/deployment
report sets. It qualifies required Rust image coverage on that source only;
native archive SBOM qualification and broader dependency coverage remain open
under consumer installation and harness setup. No public distribution or production-readiness claim follows.

The subsequent native archive source slice requires separate per-binary Rust
SPDX documents and hash-bound reports across all six client and both historical
server archives. Twenty sidecars join the closed release/publisher inventory.
Local macOS ARM packaging, successful server stripping and private client
execution pass; the clean-source gate correctly refuses the local dirty probe.
Windows x64 passed packaged execution before the new validator refused pinned
Syft's root-relative filename; a failing-then-passing regression now pins the
exact Windows spelling and retains file/hash/content refusals. The v0.4.4
release now passes clean hosted qualification on all six client targets and
both historical server archives. It does not
establish non-Rust inventory, complete notices, vulnerability policy or readiness.

| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Release/Helm artifact parity and reproducibility | Not ready | P0 | v0.4.5 is the latest complete public release for controlled evaluation. It passed full native candidate Compose/four-mode Helm deployment, anonymous Docker Hub/GHCR execution and OCI chart byte parity, with no tagged job skipped or failed. A [published v0.4.5 install probe](../demos/evidence/ops12-045-clean-install.json) adds a fresh isolated macOS ARM64/OrbStack deployment, console/native CLI login, retained restart, audit and logout/401. v0.4.3 needed verified draft recovery; v0.4.1 and v0.4.2 retain incomplete public release states. | `make check-release-parity`; `make chart-lint`; `make check-chart-images`; v0.4.5 tagged native/public reports and attested inventory in consumer installation and harness setup | The published install probe covers one existing macOS ARM64/OrbStack host with cached layers. Its post-onboarding sample stopped at Configuration review; an agent-run [published v0.4.8 sample rerun](../demos/evidence/ops12-048-sample-rerun.json) on the same kind of host completed the learning, context and Skill path; the full native deployment/recovery battery was not repeated with published bytes. Optional CNPG controller-backed use of published bytes, independent image-build reproducibility and per-artifact signature verification remain unproved. | A tagged release publishes the exact chart/reference/six-image set; empty hosts complete login/context and empty clusters boot every accepted chart mode with matching digests. | Qualify optional CNPG, then test independent image reproducibility and per-artifact signatures. | Operator/cluster authorisation and registry retention. |
| Installer, upgrade, rollback and deployment parity | Not ready | P1 | Deterministic installer evidence proves required checksums, canonical reference archive identity, a two-version `reference/current` update, idempotent reinstall with mutable state preserved and pre-mutation refusal of the retired profile footprint. Automatic artifact removal is deliberately fail-closed pending an uninstall & cleanup ownership receipt. Canonical Compose has a deterministic same-schema product-image lifecycle: the candidate checks exact epoch/ledger/authority read-only, then gateway and worker alone traverse candidate, starting rollback and final candidate while browser/product evidence is repeated. Helm remains restart-shaped and the database hard cut has no translator. `./synveda-compose upgrade <backup-id>`, published from v0.4.8, stops writers, backs up with the installed release's own tooling and runs the read-only check before one `migrate`. It resumes from a private receipt; the published v0.4.6 → v0.4.7 drill used a candidate of it with published images. | Release-install demo and installer tests; `make check-deploy`; deterministic `compose-upgrade-smoke` lifecycle tests; chart lint; `scripts/evaluation-upgrade.test.mjs` | The published launchers' `upgrade` has run every pair from v0.4.7 → v0.4.8 to v0.4.13 → v0.4.14 except v0.4.12 → v0.4.13, each on one Linux arm64 Docker engine: the first on both lineages, the others from a fresh installation; the v0.4.6 → v0.4.7 pair ran through a candidate launcher. There is no receipt-bound artifact uninstall, supported general N-1 window, schema/provider upgrade or downgrade, zero-downtime upgrade, server install through a package manager or production Compose/Helm parity. | N-1 to N and failed-N rollback run in installed-host and Helm shapes with preserved data/key; versions/schema/contract are checked before traffic; previous artifact remains recoverable; default uninstall removes only receipt-owned artifacts and preserves recovery state. | Run the bounded installed Compose image smoke from a published manifest, then add the strict uninstall & cleanup ownership receipt and widen the compatibility matrix only after artifact parity and DR. | Support window and planned-maintenance outage chosen 2026-11-01, with a 30-minute maximum set 2026-12-20. |
| Platforms, version support and project licence | Not ready | P1 | v0.4.5 publishes six qualified native client archives and installed-binary reports for Linux, macOS and Windows x64/ARM64. Public v0.4.0 had only macOS ARM64 and Linux x64 server/CLI archives. Apache-2.0 is in root `LICENSE`, with attribution in `NOTICE`; package metadata agrees under ADR-0106. The consumer installation and harness setup gates retain first-party notices in all release artifacts and require byte/hash evidence. All six native clients and both image architectures pass notice carriage; plugin replay and packaged-chart checks also pass. | Native source/authentication tests and installed-archive checks; notice-carriage release gates; six-target attested release inventory; evidence and gaps in consumer installation and harness setup | Complete third-party notice/SBOM review, OS signing/notarization, broader OS/version support windows and real issuer/vendor loading from published client packages remain open. Customer-operated PostgreSQL 14–18 pass the source compatibility matrix (PostgreSQL 14 is upstream end of life on 12 November 2026). Managed PostgreSQL support requires the [exact extension/authority contract and live provider evidence](DEPLOYMENT_CONTRACT.md#postgresql-compatibility); Azure Flexible Server PostgreSQL 17/pgvector 0.8.2 fits v0.4.5 version admission but remains unqualified; live provider catalogue/authority, TLS and recovery evidence are still required. | A support matrix names tested OS/arch/Postgres/Kubernetes versions and lifecycle; CI exercises each claimed target; root `LICENSE`/`NOTICE` ship in every first-party artifact and generated metadata agrees. | Retain third-party terms, qualify published archives with real issuer/harness use and define a support policy; rerun native gates after release source changes. | First-party licence is decided; support policy and broader platform qualification remain open. |
| SaaS deployment and residency | Not ready | P1 | Current Helm is one regional installation and residency routing remains open (`docs/backlog/OPS-3.md:13-19`). No control-plane/data-plane regional routing or SaaS tenant operations are present. | Single-cluster deployment checks | No regional isolation, tenant placement/move, multi-region failover, billing, regional support boundary or SaaS provisioning/suspension/erasure control plane. | A tenant pinned to a region keeps data/embeddings within it under network-policy tests; failover and support access preserve that boundary; lifecycle and DR meet regional RPO/RTO. | Treat as a later control-plane feature; do not add speculative abstractions to the single-region core. | Hosting topology, jurisdictions, subprocessors and billing are owner decisions. |

## Harness support

`adapters/registry.json` is the executable support authority. It distinguishes a
configuration recipe, captured frames, deterministic replay and a live verified
lifecycle (`adapters/registry.json:2-20`). Claude Code 2.1.241, Codex CLI 0.152.0
and Copilot CLI 1.0.83 have verified lifecycle evidence for their named setups.
A Skill output directory does not establish lifecycle support
(`crates/synveda-cli/src/skill.rs:20-23`).

| Harness | Configured | Authentic frames captured | Deterministic replay | Live verified | Lifecycle events | Durable spool | Context delivery | Skill support | MCP support | Compaction/checkpoint support | Current tested version | Limitations |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Claude Code | Yes, plugin | Yes, digest-pinned manifest | Yes | Yes, recorded 2026-08-24 | SessionStart, UserPromptSubmit, Pre/PostToolUse, PreCompact, Stop, SessionEnd | Yes, atomic local event spool | Yes, at SessionStart/resume | Sync/advertise; activation is not observable | Yes, plugin-owned launch | PreCompact durably records before rewrite; reinjection only when SessionStart fires with compact source | 2.1.241 live; 2.1.220 also tested | Host death before a hook is invisible; Stop/PreCompact cross only local durability; same-account attacker can rewrite/re-hash spool; skill activation is not claimed (`adapters/registry.json:24-65`). |
| Codex CLI | Native MCP and manual trusted-hook setup; no Synveda TOML writer | Yes, digest-pinned MCP/lifecycle/manual/automatic compaction | Yes, protocol and hook/spool replay | Yes, recorded 2026-09-12 | Eight native event types; explicit task-owner Capture/end | Existing spool; four pending outage events delivered once in the final run | Keycloak context, resumed-task recall and compact reinjection pass | Both Skill roots load; no activation claim | MCP 2025-06-18 and text-result persistence pass | Manual/automatic PreCompact and reinjection pass; no structured checkpoint claim | 0.152.0 / GPT-5.5 low on macOS arm64 | Shared SDK task: 19 unique events, 17 Capture candidates, explicit end, reuse and audit verification through sequence 858. Live public-API revoke/re-authorisation passes. Local archive replay passes on Node 22/Linux arm64 and Node 24/macOS arm64. Native execution from a published installation, non-text results and other client versions/platforms remain unqualified. See `docs/integrations/codex.md`. |
| GitHub Copilot CLI | Native MCP command and manual hooks at the Git root | Clean start/resume hooks, shared-workflow transcript and outcome, digest-pinned; prior failures retained | 31 Copilot tests; all 144 adapter tests pass on host/Docker, zero skips | Yes, source build, recorded 2026-09-19 | Start/resume context, agentStop local recording, sessionEnd bounded flush | 16 native observations delivered with stable IDs; last assistant event required a later no-user-prompt reopen/exit; task remains active until explicit end | Clean authenticated native start and resume pass on the same task, with both SDKs between prompts | Exact approved binding/bytes and native activation path observed; two SDK Skill events, none inferred from native activation | Both native prompts pass allowed recall and foreign-Session denial | No reinjection claim | 1.0.83 / gpt-5.6-luna on macOS arm64 | At `c86d5c6`: 18 unique events, zero duplicates on public-API replay, 16 Capture candidates, explicit end, reuse and valid audit through sequence 1179. Docker/Keycloak smoke passes. Local archive replay passes on Node 24/macOS arm64 and Docker Node 22/Linux arm64 and emulated x86_64. Native outage/compaction, other result shapes/platforms and execution from a published installation remain unqualified. See `docs/integrations/copilot-cli.md`. |
| Pi | No | No | No | No | None established | No | No | No conformance evidence | No registered conformance | None established | None | Absent from the authoritative registry; no contract, fixture, replay or live run is committed. |

**Harness status: Conditional for the three named verified setups; other clients
remain unqualified.** Promoting a row to verified requires a named client version, authentic frames,
deterministic replay and live public-API evidence for every applicable criterion
in `adapters/registry.json:10-20`; generated MCP configuration alone is not
verification.

## Context optimisation

The 2026-10-14 source increment adds saved ContextRun reauthorization
(ADR-0141), explicit typed revision claims (ADR-0142), exact
applicability/exception passage groups (ADR-0118 amendment), and six authorized
Inspector health dimensions with five stage observations (ADR-0143). Fresh
ordinary-role PostgreSQL acceptance passes all 31 product scenarios and the
unchanged six zero-tolerance trust gates. ADR-0144 adds private all-mode
delivery proof, authored/Skill replay and addressed item-erasure copies at
additive head `0004`; prior-head, authority/RLS and supported pgvector profile
checks pass. ADR-0145 adds exact immutable stored-policy replay before process
refresh. ADR-0146 adds Session withdrawal/Forget, permanent suppression and
a tenant admission boundary at additive head `0005`; fourteen source-control
cases, current RLS, prior-head migration and bounded cleanup acceptance pass.
ADR-0147 extends this boundary to actual ImportArtifacts at additive `0006`:
nine artifact controls, 32 real epoch cases, the 31 product scenarios, current
RLS/lifecycle and genuine supported vector profiles pass. The earlier paired fixture measured 716/487
off/conservative rendered-text tokens in one existing optional-content fixture
and 12/12 declared restart facts at four-sample local p95 32.929792 ms. Absolute
token counts include generated wrapper identifiers. Source health is limited
to visible trace observations: synchronized source coverage, physical cleanup,
acknowledged delivery and model use/outcome remain unknown. ADR-0148 qualifies bounded local Git reconciliation at additive `0007` through
six real-Git cases, 33 actual epoch cases, ordinary RLS/source regression and
current product/client gates. ADR-0149 at additive `0008` qualifies private GitHub
reads through controlled HTTPS, stable provider roots across rename, incomplete
read refusal, paused-fetch credential changes and exact prior-head retention.
All 12 source cases, 33 actual epoch cases, ordinary RLS regression, genuine
vector profiles and 31 product scenarios pass. ADR-0150 at `0009` separately
qualifies grounded TaskState, v2 checkpoints, explicit second-Session handoff,
classification narrowing and cleanup through ten public-API cases, 34 epoch
cases and the existing lifecycle/source suites. Captured Claude/Codex protocol
replay passes. ADR-0151 at `0010` adds authenticated scoped outcomes, small
exact Procedure edits, frozen independent cases, normal separate review and
historical-source holds/erasure. Nine controlled Procedure cases, 35 serial epoch
cases and the 40-scenario product/trust inventory qualify this deterministic
source slice. Six owned Git domain records, a real CLI handoff preview, two fixed
retry variants and bounded source cleanup compose the Iris demonstration.
Health findings inspect currently authorized source/conflict/proposal/outcome
and evaluation evidence; private offline oracle diagnosis does not measure
production recall or causality. Complete optional host accounting only narrows
Synveda's local encoding allowance and remains caller reported. See the
[current contract and matrix](integrations/context-memory.md) and
[Iris walkthrough](integrations/iris-domain.md).

Live private-source reads, proprietary-client execution and model task quality
remain open under inbound Git source reconciliation and the session-checkpoint and context-optimisation work. Existing secret reuse is authorized, but the
retained credential reference has not been located; expired profiles are not
live access evidence. This changes no production, native-client, provider-usage
or certification claim. The source code is not a new published release.

OKF v0.2 knowledge exchange adapter removes the RUSTSEC-2024-0449 dependency chain: the bounded OKF adapter
uses `noyalib` 0.0.57, and `serde_yaml`/`unsafe-libyaml` leave the selected graph.
The unchanged advisory, licence, ban and source gates pass. Scalar/hash,
hostile-input and deterministic export/reimport fixtures qualify the source
replacement under [ADR-0087](adr/adr-0087-okf-v0-2-exchange-boundary.md#yaml-dependency-remediation-2026-10-14).
No new exception was added. This is source acceptance, not publication or new
production qualification.


| Area | Status | Severity | Evidence | Current test/monitor | Gap | Acceptance criteria | Suggested implementation slice | External dependency/owner decision |
|---|---|---|---|---|---|---|---|---|
| Current retrieval, provenance, freshness and graph bounds | Conditional | P1 | The bounded, PDP-filtered Knowledge planner remains the delivery path. Governed context optimisation adds an opt-in conservative mode with exact local `o200k_base` rendered-text counts when declared, labelled estimates otherwise, immutable source spans, explicit required revisions, shared Synveda allowance, preview and source/line hashes (`crates/synveda-gateway/src/context_api.rs`; `crates/synveda-retrieval/src/counting.rs`; `crates/synveda-retrieval/src/passage.rs`). The isolated 23-scenario product suite and governed context optimisation demo pass in this source checkout; a combined gate tests checkpoint restart with required Knowledge in both governed optimisation modes. | `make eval-product`; `demos/ctx-8-context-optimisation.sh`; context-run/pack tests; planner-stage metrics | One fresh paired fixture measured 710 off versus 481 conservative local text tokens, 229 fewer; generated wrapper identifiers change absolute counts across runs. Provider request usage, host history, cache effects, cost and task success are unavailable. The four required-body tasks establish exact retention only. The combined gate retains an attributed checkpoint with room and omits it without losing required Knowledge under a tight exact budget. An isolated hostname handoff passed and was restored; the pinned source product image built on 2026-09-29 after official Cargo endpoints recovered, but governed context optimisation Compose/browser acceptance and held-out task quality remain open. Session checkpoint/restart is separate. | Representative tasks retain critical facts and permissions under lower delivered text; source edits, revocation and conflicts fail closed; measured host usage and latency stay within an explicitly reviewed boundary before broader rollout. | Finish fresh source deployment acceptance and held-out quality/security cases, then run session compression assist live compact/restart probes. | A supported client hook, model usage/quality evidence and checkpoint retention policy remain external decisions. |
| Stable prefix and provider prompt-cache alignment | Not ready | P1 | No context-result or provider prompt-cache implementation appears in the runtime. Context blocks are freshly composed and content-hashed per run (`crates/synveda-gateway/src/context_api.rs:2010-2023`). | Tokens-per-context and eval token metrics only | No deterministic prefix contract, cache-control integration, cache hit/eviction telemetry or measured provider savings. Caching before authorisation would be unsafe. | A byte-stable authorised prefix is separated from volatile task/recent content; provider cache evidence is measured; any local cache key includes tenant, principal-permission digest, project, Configuration version, Knowledge head, index generation, model and harness; PDP filtering precedes insertion. | Specify/render the stable prefix as a pure tested function, then trial provider cache controls behind one measured adapter. Do not add a shared result cache first. | Provider/harness must expose cache semantics and trustworthy usage data. |
| Task state, recent window, checkpoints and context offload | Conditional | P1 | The session checkpoint now derives a typed, immutable checkpoint from admitted redacted Session events after Claude `PreCompact` spools a local boundary. Compact `SessionStart` requests bounded source-labelled checkpoint/recent-event context beside current Knowledge (`crates/synveda-gateway/src/sessions/checkpoint.rs`; `adapters/claude-code/src/turn.mts`; ADR-0119). Exact-role replay covers two boundaries, concurrent duplicate delivery, a missing source and a late tail; direct capture-candidate, scoped retention-disposal and required-Knowledge budget probes pass. The create/read/use/capture Session policy matrix passes under allow, revocation and foreign-tenant comparisons. An exact-role combined gate checks required Knowledge priority and checkpoint source attribution in both off and conservative modes. Four separate synthetic restart task pairs retain 12/12 declared Session facts with checkpoint/tail attribution and four exact required Knowledge bodies under a 1,400-token local budget; a warmed four-sample assisted preview p95 passed the predeclared 500 ms guard. The Claude mock-hook suite passes. | `demos/ctx-6-checkpoint-restart.sh`; Session gateway tests; Claude hook replay | The method retains labelled user excerpts, not a semantic task summary. Live proprietary-client compact/resume, model-observed task outcomes and provider usage remain open. The four local latency samples are a regression guard, not a production distribution. No fetch/pin/offload tool contract is claimed. | Restart preserves independently checked critical facts under a bounded shared budget with exact provenance, policy and source-removal behavior; live task probes quantify omissions and latency. | Keep the deterministic method opt-in at the supported Claude hook, complete a bounded live task probe, then decide whether any richer summary or offload protocol is warranted. | Approved synthetic live-client fixture, bounded provider spend and an isolated Compose handoff are needed for the remaining acceptance. |
| Progressive Skill/Tool disclosure | Conditional | P1 | Configuration independently narrows Skill/Tool advertisement (`crates/synveda-types/src/configuration.rs:342-350`); exact Skill versions and Tool bindings are separately governed. Claude syncs Skills on SessionStart (`adapters/claude-code/hooks/hooks.json:3-20`). | Skill/Tool gateway tests; Claude skill tests; context tests | No cross-harness measured metadata/body/on-demand disclosure policy, Tool body fetch protocol or activation outcome. Advertising every visible item has no production token/cost study. | Metadata tier is bounded and exact-versioned; bodies/files/tools are fetched only on demand with fresh PDP; disclosure reduces tokens without reducing task success; unsupported clients make no claim. | Add disclosure metrics and one Claude experiment using current exact version APIs before changing shared contracts. | Harness capabilities and activation callbacks are external constraints. |
| Model routing, passage selection and outcome/cost measurement | Not ready | P1 | Capture supports deterministic, Claude and vLLM extractors through the shared worker configuration boundary (`crates/synveda-gateway/src/runtime_config.rs`; `crates/synveda-ingest/src/extraction/`), and Configuration allowlists provider families (`crates/synveda-types/src/configuration.rs:410-426`). Eval distinguishes deterministic, BGE-M3 and credentialed model tiers. | `make eval`; `make eval-retrieval`; optional live extraction/LongMemEval targets | No production routing policy by task/risk/cost, extractive-before-summary pipeline, billing-grade prompt-cache savings or cost-per-useful-run dashboard. Model extraction remains credential-dependent, and subscription-client spend is not observable. | Routing decisions name exact model/configuration and stay within provider allowlist; passage-before-summary preserves provenance; labelled evaluations report helpfulness, correction, latency and actual provider usage where available; estimates are explicit. | Add offline routing experiments to the evaluation harness first; promote only a measured closed vocabulary through governed Configuration. | Requires model credentials/endpoints, provider usage fields and product-defined quality/cost thresholds. |

## P0/P1 gap register

These entries are implementation slices, not substitute feature IDs. Before
work begins, each maps to the named existing feature or one new catalogue/
backlog/STATUS entry. The evidence and current gap are the corresponding area
rows above.

| ID / feature | Severity | Exact scope and architecture seam | Non-goals | Acceptance tests | Rollout and rollback | Dependencies / owner decision |
|---|---|---|---|---|---|---|
| PR-01 / release artifact parity | P0 | Resume the published v0.4.5 sample through normal Configuration review and verify exact revision/source Context; qualify optional CNPG against published digests and test independent reproducibility. | No product-profile branch or chart redesign. | Pull the attested v0.4.5 inventory, images and chart anonymously, complete login/context on an empty host, boot the optional CNPG mode in a disposable cluster, and verify source/digest parity. | Keep v0.4.0-v0.4.5 tag/image/chart coordinates immutable; retain prior atomic manifests/charts for rollback. | Disposable cluster with the declared CNPG operator, fresh reference host and registry retention. |
| PR-02 / key custody acceptance | P0 | Exercise the existing Helm Secret/local-KMS seam through key use, rotation, restart and joint DB/key restore. | No cloud KMS/HSM implementation until its provider/custody decision is accepted. | Correct key restores and opens data; missing, stale and wrong keys fail closed; rendered artifacts/logs contain no plaintext. | Rehearse on isolated restored data; keep the prior KEK/envelopes until verification completes and document reversal. | First-offer custody, offline recovery bundle and yearly rotation chosen 2026-11-01; Helm Secret delivery remains. |
| PR-03 | P0 | ADR-0154 selects Compose pgBackRest PITR with sealed custody, pre-mutation coverage proof, fresh-target restore, KEK rewrap and a drill script (locally rehearsed); ADR-0122 keeps a source-only CNPG/Barman seam. Qualify encrypted off-host storage, isolated selected-point application restore and matching identity/key/schema/Knowledge/audit/index verification. | No multi-region failover or invented RPO/RTO. | Restore to chosen points before/after writes, verify frozen audit prefix and rebuilt indexes, and measure recurring RPO/RTO. | Enable on a non-production deployment, validate restore, then stage retention; rollback disables new scheduling without deleting valid backups. | Values chosen 2026-11-01; concrete bucket/region, custodian and drill owner remain. |
| PR-04 | P1 | Qualify durable login handoff under three pods, prove fresh request-time mutation reads and bound compiled-policy refresh across processes, withdraw readiness on termination and join/release workers within a bound. | No distributed cache product, second queue plane or multi-worker scale claim without evidence. | Three replicas finish cross-pod login, see an authority mutation within the bound, survive pod loss, and drain in-flight requests/leases on SIGTERM. | Shadow policy-pack refresh lag first; retain one-replica/Recreate settings until the complete test passes, with rollback to that shape. | Availability/policy-staleness/drain SLO and worker-ownership choice. |
| PR-05 | P1 | Source-implemented under ADR-0158: persisted next-attempt/terminal state, closed classification, jittered bounded retry, installation-wide provider slots and bounded manual retry on the existing Capture lease. A one-node source-image Kind drill passed. Remaining: a loaded, alerted queue-age objective. | No Temporal or second queue plane; no cross-installation capacity coordination. | Repeated failures do not storm; two workers/restarts produce one effect; terminal work is inspectable/retryable; queue age is bounded and alerted. | `0016` is forward-only; rollback is ADR-0156's restore path and an older binary refuses the head. Keep the one-combined/two-Capture-only ceiling until load acceptance passes. | Owner adoption of the provisional retry age/count, provider capacity and manual-retry authority/window values, and a queue-age SLO. |
| PR-06 | P1 | ADR-0130 amendment 1 implements self inventory/revoke and distinct token/family revocation at the credential verification seam behind an opt-in per-issuer profile; promote the bundled-Keycloak profile from candidate. | No proprietary IdP or device-binding design without owner requirements. | Revocation takes effect within the declared bound, refresh replay fails, disable remains immediate and every action is audited. | Ship with the profile in `observe`, then `enforce` per issuer; moving back to `observe` keeps the ledger readable, and a 0012 binary refuses a 0013 database. | Production-mode bundled stack and load evidence are still required; external issuers need separate profiles. |
| PR-07 | P1 | Single-gateway slice implemented under ADR-0159: catalogue-declared classes, pre-authentication source budget, verified principal/tenant/process admission before database work, uniform 429, additive `0017` durable usage charged in the accepting transaction, expiring narrowing overrides under `UsageBudgetManage`. Remaining: owner values, multi-gateway limit, and per-tenant concurrency below the pool: at the declared-envelope load a 20-fold second tenant raised the measured tenant's ContextRun p99 to 0.95–7.4 s across two runs ([capacity](CAPACITY.md)). | No billing/plans product or denied-resource counts; no cluster-wide claim from one process. | Fair tenant/principal isolation under adversarial load, stable 429 envelopes, bounded DB/provider work and audited quota mutation; multi-gateway fault injection once a shared store is chosen. | `SYNVEDA_ADMISSION_MODE=observe` disables refusal without losing usage or audit; `0017` is forward-only (ADR-0156 restore path); Helm keeps one gateway. | Product quota semantics and distributed limiter storage. |
| PR-08 | P1 | Build a restart-safe tenant lifecycle over the epoch-3 FK/table inventory: suspend/resume, streaming export/import and verified erasure. | Deployment reset is not tenant erasure; no legal-hold semantics without policy. | A populated tenant suspends, restores into clean storage and erases to zero tenant references with content-free certificate; interruption resumes. | Dry-run inventory first; hold source data until restore verification, and make destructive execution force-explicit/non-reversible. | Privacy/legal retention, hold and certificate decisions. |
| PR-09 | P1 | Feed canonical frozen-head audit export through a durable idempotent outbox to object lock and a documented SIEM schema. | No historical Cedar replay or content-bearing audit payload. | Object-locked prefix verifies offline and after DB restore; duplicate/retry delivery is harmless; lag/failure alerts fire. | Dual-write to non-authoritative sink first; rollback stops delivery without mutating the canonical chain. | WORM/SIEM targets, retention and compliance owner. |
| PR-10 | P1 | Define bounded SLIs/alerts/runbooks and tenant-safe aggregate health APIs for session, context, Knowledge, registry, provider, backup and release state. | No full internal SaaS console or high-cardinality tenant labels on hot metrics. | Synthetic failures page with runbook/release marker; customer views distinguish loading/partial/stale/degraded without denied counts. | Ship recording rules/dashboards dark, tune from evidence, then alert; rollback alerts without removing raw signals. | Telemetry backend, on-call, regions, retention and SLOs. |
| PR-11 | P1 | ADR-0132 publisher verification is enforced by the published v0.4.5 installers; all six native archives and the exact-source attested inventory pass qualification. Complete SBOM coverage, vulnerability policy and publisher revocation evidence are still required. | No hand-rolled crypto or silent baseline acceptance. | Installer verifies artifacts; every chart/image/archive has matching SBOM/attestation; critical findings and expired exceptions fail release. | Retain the last trusted inventory, qualify real issuer/vendor use from published clients and document the incident/revocation procedure. | Native runners, authorized release, signing custody/notarisation and vulnerability SLA. |
| PR-12 | P1 | ADR-0121 keeps the v0.4.3 baseline and ADR-0152 the two lineages. ADR-0156 adds the migrator writer drain, server-side lock bounds, phase-named errors, Helm drain sizing and the resumable installed-host `upgrade` command. The published v0.4.6 → v0.4.7 Docker pair passed upgrade, injected failures, previous-binary refusal and restore-based rollback on one host. Qualify the Kubernetes pair and the off-host recovery set with an owner-sized dataset. | No compatibility shim for deleted pre-1.0 epochs. | N-1 upgrades to N, failed N restores/rolls back within the window, and incompatible binaries refuse before traffic. | Canary restored data first; keep previous application artifact and measured restore path until the window closes. | Release window and outage form chosen 2026-11-01; maximum outage and verified joint recovery owner remain. |
| PR-13 / licence and platform policy | P1 | Apache-2.0 and package metadata agree. Source packagers retain first-party notices in all release artifacts and qualification checks their bytes/hashes; all six native clients and both image architectures pass source carriage. Complete third-party notice review and the OS/arch/Postgres/Kubernetes support window remain open. | Preserve third-party terms and claim only tested platforms. | Release contents/metadata agree; every claimed platform has native build/install evidence and lifecycle dates. | Keep source evidence separate from earlier released artifacts, rerun qualification after source changes and expand support only after measured acceptance. | Support owner, registry access and CI platforms. |
| PR-14 | P1 | Dense planning is stabilised under ADR-0160 and a proposed corpus/concurrency envelope with measured 1x/10x, fault and noisy-tenant results is published in [the capacity page](CAPACITY.md). Remaining: the unrun 24-hour soak, isolating the ContextRun growth term, a reviewed baseline on Linux production-shaped hardware and owner approval of the envelope. | No benchmark-baseline rewrite to accept regressions. | Representative mixed tenants report p50/p95/p99, throughput, pool wait, plans, lag, growth and soak failures against reviewed thresholds. | Run as non-gating evidence, set thresholds from reviewed runs, then gate; rollback the code regression rather than the floor. | Candidate envelope set 2026-11-01 and approved only after the 24-hour soak; soak hardware remains. |
| PR-15 / outcome and cost evidence | P1 | Join exact context feedback, delivered tokens/latency and provider-reported usage where available into the evaluation report. | Subscription estimates are not billing; quality may not be traded away silently. | Workloads report helpfulness/correction and actual or explicitly estimated cost per useful run; provenance and PDP filtering remain exact. | Evaluate offline first; change governed selection only after a measured result and revert by binding the prior Configuration version. | Provider usage fields and product definition of useful outcome. |
| PR-17 | P1 | Add a versioned provenance-bound checkpoint and measured stable-prefix experiment at one real harness boundary. | No shared result cache, summary without evidence, or cache before PDP. | Compaction/restart preserves facts/corrections under a bounded window; any cache key includes all authority/version dimensions named above and measured quality does not regress. | Trial behind one governed Configuration version; rollback binds the prior version and retains checkpoint evidence. | Harness compact/restart hook, provider cache semantics and retention/sensitivity decision. |
| PR-18 | P1 | Make federated identity uniqueness issuer-qualified through login, directory projection, principal scope and grant resolution, or enforce one issuer per tenant at admission. | No heuristic email linking or silent merge of existing principals. | Two issuers with the same `sub` cannot share scope/grants/Knowledge; link/unlink, revoke, relogin and directory tests retain exact authority and audit evidence. | Hard-cut before external production data, or deploy the one-issuer admission refusal first; rollback must never merge principals. | Multi-issuer product decision, issuer canonicalisation and owner-approved recovery/link proof. |
| PR-19 / Kubernetes boundary | P1 | Qualify the existing opt-in default-deny NetworkPolicies and production TLS termination contract around the Helm workload; unused ServiceAccount token automount is already disabled. | No service mesh mandate or invented Kubernetes API dependency. | Production render and Kind probes complete login/context through declared dependencies while HTTP/plaintext, Kubernetes credential access and undeclared egress are refused. | Verify dependency allowlists on an enforcing CNI, then make the qualified settings the supported production shape; rollback restores the prior chart without claiming production readiness. | Ingress/certificate owner, DNS/IdP/TEI/OTLP/directory endpoint inventory and cluster CNI support. |

P0 closure is necessary but not sufficient for a changed verdict. Reassess the
P1 register after the release, restore and key-plane acceptance suites run
together against the same production-shaped artifact set.
