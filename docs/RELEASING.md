# Publishing a consumer release

[ADR-0115](adr/adr-0115-prebuilt-container-release-verification.md).
The [CI/release guide](CI.md) owns the workflow map, source gate, local checks
and current manual repository settings.
The [v0.4.1 tagged run](https://github.com/synveda/synveda/actions/runs/35900269117)
failed at Docker Hub RepoDigest verification. The
[v0.4.2 tagged run](https://github.com/synveda/synveda/actions/runs/35987467297)
passed anonymous digest pulls on both architectures, then timed out while
repeating the complete deployment drills. Neither run reached final attestation
or GitHub Release publication. Their versioned images, charts and tags remain
immutable. The [v0.4.3 release](https://github.com/synveda/synveda/releases/tag/v0.4.3)
passed exact-source CI, the nonpublishing drill, native candidate qualification
and short anonymous public verification. Its tagged job uploaded the complete
attested draft, then failed while looking up that draft by tag. The exact draft
was verified and promoted by ID; [CI](CI.md) records the recovery evidence.
Published v0.4.0 remains unchanged and uses GHCR, its original
installer and its original checksum-only trust boundary. Never rerun publication
against that version. The [installation guide](../deploy/compose/PREBUILT.md)
keeps its earlier download procedure for existing v0.4.0 installations.

Published v0.4.0 uses `e59284619567d6a13b70ce3f3b3e81121b7621e6`.
Its original 15 public assets and OCI chart matched the qualified bytes on
anonymous download. Its upload-only failure was recovered from the original
workflow artifacts; that workflow remains failed while its installation jobs
and recovered release are verified. v0.3.0 also remains immutable.

## Controlled evaluation v0.4.14

The [controlled evaluation v0.4.14 release](https://github.com/synveda/synveda/releases/tag/v0.4.14)
uses exact source `cfe16b420b63e93db12173b4cad815d96c79a950`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/52989578966),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/52997996134) and owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/53015948521)
each passed on their first attempt, and no recovery was needed.

On 2027-01-01 all 55 public files were downloaded anonymously. They matched
GitHub's asset digests and the run's `verified-release-assets` artifact, and
all 53 payloads matched the signed inventory. The inventory's attestation
verified for the exact tag and source and the release workflow on a
GitHub-hosted runner. The tag's own `scripts/check-release-assets.mjs` passed
the assets as qualified without changing the signed checksum bytes. The chart
is byte-identical to the drill's. As before, the console and plugin archives
differ from the drill's only by entry timestamps, and the reference bundle only
in its image digest pins.

This is the first release with the CLI on npm. The
[npm workflow](https://github.com/synveda/synveda/actions/runs/53080040041) ran at the tag and
published `@synveda/cli` 0.4.14. The published archive is the one that the run
tested on four native runners.

A scheduled
[Extended Tests run](https://github.com/synveda/synveda/actions/runs/53127866371)
on this commit passed all four jobs on 2027-01-01. The
[retained record](../demos/evidence/ops12-0414-controlled-release.json) binds
source, run IDs and attempts, inventory and report hashes, published chart
bytes and the npm package, and lists the release's limits. The three guide-only
trials remain pending. The v0.4.13 → v0.4.14 upgrade, which runs no migration,
was not drilled before publication. The
[published-pair drill](../demos/evidence/ops12-0414-upgrade-drill.json) later
ran it from a fresh v0.4.13 installation.

## Controlled evaluation v0.4.13

The [controlled evaluation v0.4.13 release](https://github.com/synveda/synveda/releases/tag/v0.4.13)
uses exact source `1d21225ba8d3a287b2a4730b56a55566c5fbb024`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/47694248646) and
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/47694269341)
each passed on their first attempt. The owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/47711026777)
passed all 16 jobs on its first attempt. Its publish job attested `SHA256SUMS`,
uploaded all 55 assets to the draft, found it with the bounded lookup and
published it; no recovery was needed.

The release contains 55 public files: 53 payloads, the signed checksum
inventory that covers them and its Sigstore bundle. On 2026-12-07 all 55 files
were downloaded anonymously. They matched GitHub's asset digests and the run's
`verified-release-assets` artifact, and all 53 payloads matched the inventory.
The inventory's attestation verified for the exact tag and source and the
release workflow on a GitHub-hosted runner. The tag's own
`scripts/check-release-assets.mjs` passed the assets as qualified without
changing the signed checksum bytes. The chart is byte-identical to the drill's.
As before, the console and plugin archives have identical file contents but
their bytes differ by entry timestamps; the reference bundle differs only in
its image digest pins.

No Extended Tests run used this commit. The
[retained record](../demos/evidence/ops12-0413-controlled-release.json) binds
source, run IDs and attempts, inventory and report hashes, and published chart
bytes. The same limits as v0.4.12 apply, and the three guide-only trials remain
pending. The v0.4.12 → v0.4.13 upgrade, which runs no migration, was not
drilled before publication.

## Controlled evaluation v0.4.12

The [controlled evaluation v0.4.12 release](https://github.com/synveda/synveda/releases/tag/v0.4.12)
uses exact source `9223f597e08f2bd82a51dea575d5f88854cfc560`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/45802976818) and
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/45803007954)
each passed on their first attempt. The owner-approved
[tagged publication](https://github.com/synveda/synveda/actions/runs/45821967893)
passed every candidate, registry, assembly and public verification job on its
first attempt. Its publish job attested `SHA256SUMS` and uploaded all 55
assets to the draft, then failed while listing releases to find that draft:
the unfiltered list was larger than the default 1 MiB output buffer
(`spawnSync gh ENOBUFS`). That run remains failed.

As for v0.4.3, the owner reviewed the recovery: the draft passed the
[upload-only recovery checks](#owner-setup), and draft `459606032` was promoted
by ID. No image, chart or tag was rebuilt or moved.

The release contains 55 public files: 53 payloads, the signed checksum
inventory that covers them and its Sigstore bundle. On 2026-11-26 all 55 files
were downloaded anonymously. They matched GitHub's asset digests and the run's
`verified-release-assets` artifact, and all 53 payloads matched the inventory.
The inventory's attestation verified for the exact tag and source and the
release workflow on a GitHub-hosted runner. The tag's own
`scripts/check-release-assets.mjs` passed the assets as qualified without
changing the signed checksum bytes. The chart is byte-identical to the drill's.
As before, the console and plugin archives have identical file contents but
their bytes differ by entry timestamps.

A scheduled Extended Tests run on the same commit passed, including its
semantic retrieval gate. The
[retained record](../demos/evidence/ops12-0412-controlled-release.json) binds
source, run IDs and attempts, the recovery, inventory and report hashes, and
published chart bytes. The same limits as v0.4.11 apply, and the three
guide-only trials remain pending. The v0.4.11 → v0.4.12 upgrade, which runs no
migration, was not drilled before publication. The
[published-pair drill](../demos/evidence/ops12-0412-upgrade-drill.json) later
ran it from a fresh v0.4.11 installation.

## Controlled evaluation v0.4.11

The [controlled evaluation v0.4.11 release](https://github.com/synveda/synveda/releases/tag/v0.4.11)
uses exact source `90e89eb61771ca2c916c657691d6aee141f44158`, the merge of the
[GHSA-vw7m-hcfr-4g9v](https://github.com/synveda/synveda/security/advisories/GHSA-vw7m-hcfr-4g9v) fix. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/45275077901),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/45275144293) and
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/45299282714)
each passed on their first attempt. The release contains 55 public files: 53
payloads, the signed checksum inventory that covers them and its Sigstore
bundle. On 2026-11-24 all 55 files were downloaded and matched GitHub's asset
digests, and all 53 payloads matched the inventory. The inventory's
attestation verified for the exact tag and source and the release workflow on
a GitHub-hosted runner. The tag's own `scripts/check-release-assets.mjs`
passed the assets as qualified without changing the signed checksum bytes.
The chart is byte-identical to the drill's. As before, the console and plugin
archives have identical file contents but their bytes differ by entry
timestamps.

No Extended Tests run has used this commit yet. The
[retained record](../demos/evidence/ops12-0411-controlled-release.json) binds
source, run IDs and attempts, inventory and report hashes, and published chart
bytes. The same limits as v0.4.10 apply, and the three guide-only trials remain
pending. The v0.4.10 → v0.4.11 upgrade was not drilled before publication. The
[published-pair drill](../demos/evidence/ops12-0411-upgrade-drill.json) later
ran it from a fresh v0.4.10 installation.

## Controlled evaluation v0.4.10

The [controlled evaluation v0.4.10 release](https://github.com/synveda/synveda/releases/tag/v0.4.10)
uses exact source `1887deb687e919c0d938e2a9d27d319c10ae174a`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/44506455790),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/44506546568) and
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/44527093105)
each passed on their first attempt. The release contains 55 public files: 53
payloads, the signed checksum inventory that covers them and its Sigstore
bundle. On 2026-11-19 all 55 files were downloaded and matched GitHub's asset
digests, and all 53 payloads matched the inventory. The inventory's
attestation verified for the exact tag and source and the release workflow on
a GitHub-hosted runner. The tag's own `scripts/check-release-assets.mjs`
passed the assets as qualified without changing the signed checksum bytes.
The chart is byte-identical to the drill's. As before, the console and plugin
archives have identical file contents but their bytes differ by entry
timestamps.

A scheduled Extended Tests run on the same commit passed, including its
semantic retrieval gate. The
[retained record](../demos/evidence/ops12-0410-controlled-release.json) binds
source, run IDs and attempts, inventory and report hashes, and published chart
bytes. The same limits as v0.4.9 apply, and the three guide-only trials remain
pending. The v0.4.9 → v0.4.10 upgrade was not drilled before publication. The
[published-pair drill](../demos/evidence/ops12-0410-upgrade-drill.json) later
ran it from a fresh v0.4.9 installation.

## Controlled evaluation v0.4.9

The [controlled evaluation v0.4.9 release](https://github.com/synveda/synveda/releases/tag/v0.4.9)
uses exact source `4f692bda0e9f4a347ee05ba812b8a9c8d60aeeaa`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/43460987560),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/43461003766) and
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/43490037334)
passed. The release contains 55 public files: 53 payloads, the signed checksum
inventory that covers them and its Sigstore bundle. On 2026-11-14 all 55 files
were downloaded and matched GitHub's asset digests, and all 53 payloads matched
the inventory. The inventory's attestation verified for the exact tag and
source and the release workflow on a GitHub-hosted runner. The tag's own
`scripts/check-release-assets.mjs` passed the assets as qualified without
changing the signed checksum bytes. The chart is byte-identical to the drill's.
As before, the console and plugin archives have identical file contents but
their bytes differ by entry timestamps.

The tag is on `4f692bda`, not the prepared `de44be8f`: the first drill found
that the Docker launcher's operation lock fails on Ubuntu 26.04 runners, and
the fix merged first. Main CI and the drill each passed on their third
attempt, because GitHub had no macOS arm64 runner for their `darwin-arm64`
jobs; each rerun repeated only the cancelled job and its dependants on the
same commit. The tagged run passed on its first attempt. A scheduled Extended
Tests run on the same commit failed its semantic retrieval quality gate with
the same three values as on 2026-11-11. That workflow is not a release gate,
and the failure is not yet explained. The
[retained record](../demos/evidence/ops12-049-controlled-release.json) binds
source, run IDs and attempts, inventory and report hashes, and published chart
bytes. The same limits as v0.4.8 apply, and the three guide-only trials remain
pending. The v0.4.8 → v0.4.9 upgrade was not drilled before publication. The
[published-pair drill](../demos/evidence/ops12-049-upgrade-drill.json) later
ran it from a fresh v0.4.8 installation.

## Controlled evaluation v0.4.8

The [controlled evaluation v0.4.8 release](https://github.com/synveda/synveda/releases/tag/v0.4.8)
uses exact source `5715df5f65789f66ba8010ad7a8b549673542e24`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/41712273987),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/41712409910) and
owner-approved [tagged publication](https://github.com/synveda/synveda/actions/runs/41733794308)
passed. The release contains 55 public files: 53 payloads, the signed checksum
inventory that covers them and its Sigstore bundle. On 2026-11-04 all 55 files
were downloaded and matched GitHub's asset digests, and all 53 payloads matched
the inventory. The inventory's attestation verified for the exact tag and
source and the release workflow on a GitHub-hosted runner. The tag's own
`scripts/check-release-assets.mjs` passed the assets as qualified without
changing the signed checksum bytes. The chart is byte-identical to the drill's.
As before, the console and plugin archives have identical file contents but
their bytes differ by entry timestamps.

Main CI's first attempt failed one test in the PostgreSQL 16 job,
`conservative_required_fact_matrix_preserves_exact_task_evidence`. Rerunning
the failed jobs on the same commit passed. The suspected cause, not confirmed,
is that the test compares two previews whose headers carry different
timestamps, and a timestamp can count one token fewer. The drill and the tagged
run passed on their first attempts. The
[retained record](../demos/evidence/ops12-048-controlled-release.json) binds
source, run IDs and attempts, inventory and report hashes, and published chart
bytes. The same limits as v0.4.7 apply, and the three guide-only trials remain
pending. The v0.4.7 → v0.4.8 upgrade was not drilled before publication. The
[published-pair drill](../demos/evidence/ops12-048-upgrade-drill.json) later
ran it from a fresh v0.4.7 installation, and the
[published-lineage drill](../demos/evidence/ops6-published-lineage-drill.json)
from a v0.4.7 upgraded from v0.4.6.

## Controlled evaluation v0.4.7

The [controlled evaluation v0.4.7 release](https://github.com/synveda/synveda/releases/tag/v0.4.7)
uses exact source `42308fd6ccefed16b7fdab7147bb698d0bf4e0c4`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/39930890919),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/39931020750) and
[tagged publication](https://github.com/synveda/synveda/actions/runs/39949874241)
passed. The release contains 55 public files: 53 payloads, the signed checksum
inventory that covers them and its Sigstore bundle. On 2026-10-24 all 55 files
were downloaded and matched GitHub's asset digests, all 53 payloads matched the
inventory, and the inventory's workflow attestation was verified for the exact
tag and source.
The [retained record](../demos/evidence/ops12-047-controlled-release.json)
binds source, run IDs and attempts, inventory and report hashes, and published
chart bytes. The same limits as v0.4.5 apply, and the three guide-only trials
remain pending.

[v0.4.6](https://github.com/synveda/synveda/releases/tag/v0.4.6) uses exact
source `58009f38ef801bc61e417233339960303a7f1dbb`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/39045888337),
[nonpublishing drill](https://github.com/synveda/synveda/actions/runs/39045907161)
and [tagged publication](https://github.com/synveda/synveda/actions/runs/39061240088)
passed, and it has 55 public files. Its
[retained record](../demos/evidence/ops12-046-controlled-release.json) has the
same shape.

On 2026-11-03 both releases were downloaded again. All 55 files of each
matched GitHub's asset digests, and all 53 payloads matched the signed
inventory. Each inventory's attestation verified for its tag, source and
release workflow on a GitHub-hosted runner. Each tag's own
`scripts/check-release-assets.mjs` passed its assets as qualified without
changing the signed checksum bytes. Both charts are byte-identical to their
same-source drill. The console and plugin archives have identical file
contents, but their bytes differ by entry timestamps. Two runs needed a rerun:
- v0.4.6's drill: the first attempt failed at Node setup in the darwin-x86_64
  CLI job;
- v0.4.7's tagged run: the first attempt failed while copying the arm64 images.

The records list both. A scheduled Extended Tests run on the v0.4.6 source
failed its real-embedding retrieval job; it is not a release gate.

## Controlled evaluation v0.4.5

The [controlled evaluation v0.4.5 release](https://github.com/synveda/synveda/releases/tag/v0.4.5)
uses exact source `5c450bffdb7b61ff5a76eb3f18a213b4253fa7ed`. Its
[full main-push CI](https://github.com/synveda/synveda/actions/runs/38138717332),
[nonpublishing Release drill](https://github.com/synveda/synveda/actions/runs/38138846401) and
[tagged publication](https://github.com/synveda/synveda/actions/runs/38148387737) passed. The release contains 55 public files and a
signed checksum inventory covering 53 payloads. Qualification covers all six
native client reports and Rust sidecars, both native OCI/Compose/consumer
recovery sets, all four Helm ownership modes per architecture and anonymous
two-registry/image/chart verification. The [retained record](../demos/evidence/ops12-045-controlled-release.json)
binds source, run IDs, inventory/report hashes and published chart bytes.
All 55 public files were independently downloaded and checked against GitHub's
asset digests; the checksum inventory's workflow attestation was verified for
the exact tag and source. Published chart bytes match the same-source dry run.
These gates do not establish production readiness, OS signing, complete
third-party coverage, a published N-1 upgrade or native vendor/model use.
Three unfamiliar engineers' guide-only trials remain pending.
The [v0.4.4 record](../demos/evidence/ops12-044-controlled-release.json) retains
the previous immutable release's evidence.

## Native CLI release artifacts

The Release workflow requires every archive below and its native execution
report before it can publish a stable release. `VERSION` is the workspace
version without the `v` prefix. All six v0.4.1 client-only archives and their
reports passed their native build jobs but remain Actions artifacts, not public
release assets. The six v0.4.3 client archives and reports are public; none is
present in v0.4.0.

| Operating system | CPU | Required GitHub Release asset |
|---|---|---|
| Linux (glibc) | x64 | `synveda-client-VERSION-linux-x86_64.tar.gz` |
| Linux (glibc) | ARM64 | `synveda-client-VERSION-linux-arm64.tar.gz` |
| macOS | x64 | `synveda-client-VERSION-darwin-x86_64.tar.gz` |
| macOS | ARM64 | `synveda-client-VERSION-darwin-arm64.tar.gz` |
| Windows | x64 | `synveda-client-VERSION-windows-x86_64.zip` |
| Windows | ARM64 | `synveda-client-VERSION-windows-arm64.zip` |

CI and Release dry runs also retain these packages as Actions artifacts named
`binaries-TARGET`; those are validation outputs, not public releases. A missing
runner, archive or successful report blocks publication; no target is optional.

The published v0.4.3 release includes `synveda-client-VERSION-TARGET.tar.gz`
for native macOS/Linux x86_64 and arm64, plus `.zip` for Windows
x86_64/arm64. Each contains the existing CLI and adapters plus private Node pinned
by upstream SHA-256 in [the runtime inventory](../scripts/node-runtimes.json),
with Synveda and complete Node licence notices. It contains no server binaries
or deployment bundle. The [candidate guide](CONSUMER_CLI.md#client-archive-candidate)
owns the shell and PowerShell instructions for locally built candidates.

`install.ps1` also pins one GitHub CLI release (`$ghVersion` and `$ghPins`),
which it downloads when no current `gh` is available. To move that pin:
1. Choose a GitHub CLI release at least two weeks old.
2. Download its `gh_VERSION_checksums.txt` and both Windows ZIPs. The ZIP
   hashes must match that file.
3. Run `gh attestation verify ZIP --repo cli/cli --signer-workflow
   cli/cli/.github/workflows/deployment.yml --source-digest TAG_COMMIT
   --deny-self-hosted-runners` for each ZIP. GitHub CLI builds releases from
   its default branch, so bind the tag's commit rather than `--source-ref`.
4. With that version's `gh` (any platform), an empty `GH_CONFIG_DIR` and no
   token, run the installer's verification arguments against a published
   Synveda release. It must succeed, and fail with a wrong `--source-digest`.
5. Update both pins together; the version is also the minimum accepted for a
   `gh` found on PATH.

Each native job executes its extracted archive with no Node/Docker on the
installer PATH. Unix jobs replay existing Codex/Copilot fixtures using private
Node. Windows jobs require native Rust/Node storage interoperability, PowerShell
install/reinstall, hook entry-point smoke and unsafe ZIP/installer refusals.
Every platform also reruns the credential-refresh and platform process tests
against the installed executable, using the same tests as source validation.
Assembly requires all six `synveda-client-report-TARGET.json` reports
to match archive digests, source, target and runtime pin. Tagged builds also
require a clean source tree and matching CLI version. Reports enter SHA256SUMS
before attestation and accompany the release assets. A configured job is not
hosted execution evidence. The [consumer installation record](backlog/OPS-12.md) records local macOS arm64
archive evidence and the exact hosted Windows qualification results. Real
issuer/harness use of these archives and cold network download measurements
remain open. The two historical server binary archives
and system-Node plugin archive retain their existing contract.

The v0.4.4 packaging contract in ADR-0135 pins each private Node executable and its
complete upstream licence bytes, preserving Windows CRLF. Its existing manifest
and native report carry the reported dependency versions and notice hashes;
assembly rechecks the actual archive members. Supplementary nbytes, SQLite,
Abseil, FP16, rapidhash and V8-zlib notices stay beside the full upstream licence;
Node 24 clients also carry Highway's notice. The product image carries its
reviewed Node 22 notice set. The native image verifier reads the actual executable
and notices
before isolated metadata execution; local and both-registry assembly require
the pinned inventory in existing reports. Local macOS ARM client and Linux ARM
product probes pass separately from the complete v0.4.4 native hosted
qualification. Published v0.4.3 remains unchanged. Reported versions do not establish complete transitive
native-library coverage. The [source review](../demos/evidence/ops12-node-source-notice-review.json)
retains exact source/archive hashes and Windows static imports; ncrypto and
fast_float provenance and conditional V8 coverage remain open.

Source release packaging retains the exact root `LICENSE` and `NOTICE` in
native server archives, the console, reference bundle, chart and plugin archive.
Each independently copied adapter package and private shared package also
retains those files and its Apache-2.0 metadata. Client qualification compares
every required notice with source bytes, and assembly requires the resulting
`licence-and-notice-carriage` check from all six native archive reports.
Assembly separately refuses missing, changed, duplicate or non-regular notices
in the six other TAR/chart archives. Chart parity checks the real packaged bytes
across clock seconds. The packager fixes timestamps only in its private staging
copies; original chart and complete notice bytes remain intact.

The six Synveda OCI images retain those notices at
`/usr/share/licenses/synveda/`, readable without root. Native candidate and
anonymous public-image verification run isolated SHA-256 checks and report
`notice_sha256`; final qualification requires matching source hashes for every
image in both registries. Upstream images and their terms remain separate.
These source gates do not change earlier published artifacts or establish a
complete third-party notice/SBOM review. The
[2026-09-30 source drill](../demos/evidence/ops12-source-qualification.json)
verified carriage on all six native clients and both Linux image architectures
from clean source `f433eb17`, with the original 31-file same-run inventory.
Every changed release source still requires the full native qualification;
this `publish=false` checkpoint does not qualify anonymous public pulls.

The plugin packager copies only the existing executable module set; native
clients use that same payload. Tests, mock/driver modules, declarations, source
maps and Darwin filesystem metadata are excluded. Archive checks inspect the
original shipped files before adding private helpers for configuration/lifecycle
replays. The [plugin/chart probe](../demos/evidence/ops12-plugin-chart-inventory-probe.json)
records actual component and full-notice bytes and the maintained scanner's
coverage gaps; it does not establish a complete plugin/chart SBOM.

Under [ADR-0133](adr/adr-0133-embed-rust-dependency-inventory-in-release-binaries.md),
product/browser images build Rust executables with locked `cargo-auditable`.
Their native OCI candidates require actual blob hashes, source/platform and
in-toto subject bindings, the pinned Syft generator and expected Cargo roots plus
locked Cedar/SQLx versions. Candidate reports retain statement/manifest hashes
and required package versions; assembly refuses missing or mismatched reports.
OCI exports use fixed loopback names to populate subjects without publishing.
These checks do not establish native archive, non-Rust or full dependency SBOM
coverage, vulnerability policy or readiness; the [consumer installation record](backlog/OPS-12.md) records
local ARM evidence and the required clean hosted follow-up.

[ADR-0136](adr/adr-0136-verify-product-system-packages-and-notices.md) extends the
same product SPDX report with installed Debian identities, supporting copyright
paths, all recognized raw copyright/common-licence hashes, the package database
and reviewed OpenSSL/libc/C++ file hashes and owners. Stopped-image inspection
independently corroborates database identities, original bytes and native ELF
headers. The raw notices remain in the product. Existing local and both-registry
image reports retain the actual file sizes/hashes, and assembly requires their
exact candidate inventory. Public verification reads the checksummed
`release-candidate-ARCH.json` beside its required registry inventory before
inspection. No new scanner or release payload is added. Other images, remaining
native components, plugins/chart terms and security policies remain open.

Native archive producers also use pinned `cargo-auditable` 0.7.6, installed in
private runner storage. [Reviewed Syft 1.51.0 pins](../scripts/syft-runtimes.json)
cover all six hosts, with both archive and executable hashes checked before
execution. Each final archived Rust binary is scanned separately using
`cargo-auditable-binary-cataloger`; server stripping must succeed. The scanner
and build tool are never packaged into the client.

The Linux release builds run in the product image's pinned Rust builder, through
[linux-client-builder.sh](../scripts/linux-client-builder.sh), so a hosted runner
change cannot raise the glibc the client needs. Each Linux leg then
[starts the packaged client](../scripts/check-linux-client-start.sh) on the oldest
Linux releases it supports
([ADR-0065 amendment 16](adr/adr-0065-release-and-distribution.md)).

The six client archives each have an SPDX sidecar and a Rust-inventory report.
Each of the two historical server archives has separate SPDX sidecars for CLI,
gateway and worker, plus one report. These 20 required sidecars join the closed
release inventory: 51 assembled payloads, 53 after public-image qualification,
and 55 published files including the checksum inventory and its attestation
bundle. Assembly rehashes the actual archive and SPDX bytes, checks the exact
source/target/scanner pin and reads each document's Cargo content and single
binary SHA-256; another binary cannot supply missing metadata. Publisher
verification covers their checksums through the same signed inventory.

From the exact producer checkout, after native packaging, the inspection is
runnable with its reviewed native scanner. `OUTPUT` contains the final archive
and receives its sidecars; `SOURCE_SHA` must equal the checkout's commit:

```sh
node scripts/download-syft.mjs TARGET PRIVATE_SCANNER_DIRECTORY
node scripts/rust-archive-sbom.mjs client TARGET VERSION SOURCE_SHA SYFT_PATH OUTPUT
# Only darwin-arm64 and linux-x86_64 have historical server archives.
node scripts/rust-archive-sbom.mjs server TARGET VERSION SOURCE_SHA SYFT_PATH OUTPUT
```

[Local macOS ARM evidence](../demos/evidence/ops12-native-rust-sbom.json)
passes the actual client and successfully stripped server binaries, plus private
client install/reinstall, authentication fixtures and extracted hook replay.
It is a dirty-checkout probe; assembly deliberately refuses its source state.
The v0.4.4 clean hosted archive qualification now passes all six native client
targets and both historical server archives; the local probe remains separate.
These documents cover embedded Rust dependencies, not Node/JavaScript,
C libraries, OS/chart inventory,
third-party notice completeness or vulnerability/incident policy.

## Owner setup

1. Select a Docker Hub namespace you own. Do not assume `synveda` is available.
   Create public repositories named `product`, `postgres`, `cnpg-postgres`,
   `keycloak`, `proxy` and `browser-acceptance`. The last image is required by
   the opt-in sample and acceptance/recovery tour. Keep the upstream Collector
   and Prometheus at their existing reviewed digest pins.
2. Enable immutable version tags on Docker Hub where available. Treat all
   version and architecture tags on both registries as write-once even where
   the registry does not enforce that policy. Restrict writers and protect
   GitHub `v*` tags. There is no `latest` or rolling alias in this release plan.
3. Create an expiring Docker Hub read/write credential without delete permission.
   Use a dedicated publisher with access to the six repositories, or an
   organization access token restricted to those repositories when available.
   A personal access token inherits its user's repository access; its permission
   selector does not scope it to six named repositories. Follow the
   [token setup steps](#docker-hub-token-setup) below and record its owner and
   rotation reminder outside this repository.
   Never paste the credential into an issue, shell argument or committed file.
4. In GitHub repository variables set `DOCKERHUB_NAMESPACE` and
   `DOCKERHUB_USERNAME`. Create the protected environment named `release`,
   require an owner reviewer, restrict its deployment tags, and store
   `DOCKERHUB_TOKEN` as an environment secret. Make GHCR packages public and
   grant this repository write access. `release-dry-run` requires no secret and
   must not hold publisher credentials. Namespace is a repository variable
   because the read-only version job resolves it before publishing jobs begin.
5. Review the pinned `actions/attest` revision and approve GitHub OIDC as the
   publisher identity for `.github/workflows/release.yml` on protected tags.
   The final publishing job alone has attestation and OIDC permissions. No
   signing private key is stored in GitHub. This authenticates the checksum
   inventory; it is not macOS notarization, Authenticode or a complete archive
   SBOM. Those native distribution requirements remain open.
6. Authorize a new unused coordinated version and update the existing versioned
   product/chart/package contracts, including console/adapters and starter image
   versions. Regenerate OpenAPI, console client and SDK contract metadata after
   changing the workspace version. Require normal CI on the intended committed
   source; release qualification does not replace it. The tagged commit must
   have a successful full main-push CI run, including CI Result and no skipped
   jobs. Run the nonpublishing `workflow_dispatch` first. Its optional version
   must match the workspace; it tests native client archives and exact OCI
   candidates through a loopback registry, Compose and Helm. It never logs in,
   publishes to an external registry, signs or creates a Release. Its public
   inventory has `published: false` and cannot pass anonymous release verification.
7. With explicit release authorization, after reviewing local and hosted results,
   push the new tag. The existing
   `v*` workflow is the only publisher. Confirm the protected
   environment approvals, both native image reports, Docker and all four Kind
   ownership-mode reports, and final attestation verification. Then
   [publish the CLI to npm](#publish-the-cli-to-npm), because the guides install
   it from there. Only then update the publication manifest, README, site and UI
   to name the new release.

To protect new release tags without allowing a publisher to move an existing
one, use two active tag rulesets targeting `v*`. The creation ruleset restricts
creations and grants the release operator's team or role bypass. The second
ruleset restricts updates and deletions with no bypass. The main branch ruleset
requires the single GitHub Actions check `CI Result`. Repository owners must
configure these rules; deployment-environment tag filters do not protect Git
tags from creation.

After the exact main-push CI and nonpublishing Release drill pass for the same
commit, create a lightweight tag from a clean, current main checkout. Replace
`VERSION` with the already coordinated workspace version:

```sh
git switch main
git fetch origin main --tags
git pull --ff-only origin main
test -z "$(git status --porcelain)"
VERSION=YOUR_APPROVED_UNUSED_VERSION
sh scripts/release-version.sh "$VERSION"
SOURCE_SHA=$(git rev-parse HEAD)
git ls-remote origin "refs/tags/v$VERSION" # must print nothing
git tag "v$VERSION" "$SOURCE_SHA"
git push origin "refs/tags/v$VERSION"
```

The tag push starts `.github/workflows/release.yml`; do not create or upload a
GitHub Release manually. The `release` environment requires an owner review
after candidate validation. Publication stays a draft until the workflow
verifies every expected asset. A failed publication never justifies moving the
tag or rebuilding images under an existing version.

The workflow checks every existing image tag before writing. A missing secret,
private pull, authentication/rate-limit/network error, incomplete architecture,
lost BuildKit attestation or different mirror descriptor fails the release.
An interrupted publication can leave unannounced artifacts. The v0.4.1 run
already populated versioned image tags, so rerunning that tag would hit the
write-once preflight and would also execute the original verifier. Inspect and
retain those bytes; do not delete/rebuild/overwrite them automatically. Recover
using the original verified artifacts under an explicitly reviewed owner procedure,
as done for v0.4.3 and v0.4.12 after their post-upload draft lookups failed. Do
not move a published Git tag.
Stable announcement now follows a draft upload and verification of all 55
expected asset names, sizes and completed upload states. An upload failure
leaves the draft unpublished. For upload-only recovery after full qualification,
use the original `verified-release-assets` artifact (30-day retention), which includes the
qualified reports and authenticated final checksum inventory, and verify all
checksums/source/image identities. From a clean checkout of the tagged source,
also confirm that the tag still names it and that the draft is the tag's only
release, with the expected title, asset names, sizes and upload states, and
every server-computed digest equal to the verified file's; then promote that
draft by ID. The old checksum-only
v0.4.0 recovery is not a signing bypass for a new release. The v0.4.1 run
stopped before this artifact or the required signed inventory existed.

Docker documents [multiple registry exports](https://docs.docker.com/build/ci/github-actions/push-multi-registries/),
[personal tokens](https://docs.docker.com/security/access-tokens/personal-access-tokens/)
and [organization tokens](https://docs.docker.com/security/access-tokens/organization-access-tokens/).
The workflow retains the existing reviewed Docker action pins rather than
upgrading them as part of this change.

## Publish the CLI to npm

`@synveda/cli` installs the client archives of a published release
([ADR-0167](adr/adr-0167-npm-package-installs-the-released-client.md)), so publish it after the
GitHub release is public:

```sh
gh workflow run cli-npm-release.yml --ref "v$VERSION"
```

The workflow checks the release's attestation, installs and runs the package on macOS and Linux, then
waits for approval of the `release` environment and publishes. To rehearse without publishing, run it
from `main` and name a published release: `--ref main -f version=0.4.14`. A rehearsal tests the
current launcher and installer with that release's client.

If it fails before publishing, fix the cause and run it again. npm never accepts the same version
twice. Deprecate a defective version with `npm deprecate`; do not unpublish it.

npm may take a few minutes to show a new version after the workflow succeeds.

The package trusts one publisher: repository `synveda/synveda`, workflow `cli-npm-release.yml`,
environment `release`, allowed to run `npm publish`. To change it, the `@synveda` scope owner deletes it
in the package's settings on npm and adds a new one. npm does not check the values until the next
publication, and drops a new publisher that has not published within two days.

## Docker Hub token setup

**A Docker Hub token is required for tagged publication.** CI and Release's
nonpublishing manual dry run need no publishing credentials. Consumers pull
public images anonymously and must not receive this token. A successful dry
run does not prove Docker Hub write access.

1. In [Docker Home](https://app.docker.com/), sign in as the publishing Docker
   user. Open your avatar → **Account settings** → **Personal access tokens** →
   **Generate new token**. Give it a description such as `synveda-release`, set
   an expiration date, and select **Read & Write**, without Delete. Generate and
   copy the token once. The user must have push access to the public `product`,
   `postgres`, `cnpg-postgres`, `keycloak`, `proxy` and `browser-acceptance`
   repositories in your selected namespace. See Docker's
   [personal token instructions](https://docs.docker.com/security/access-tokens/personal-access-tokens/).
2. In [Synveda's Actions variables](https://github.com/synveda/synveda/settings/variables/actions),
   use **New repository variable** to add:

   | Variable | Value |
   |---|---|
   | `DOCKERHUB_NAMESPACE` | The Docker Hub user or organization owning the six repositories; no `docker.io/` prefix |
   | `DOCKERHUB_USERNAME` | The Docker ID of the user who created the personal token; this can differ from the namespace |

   Keep these at repository scope: the source/version job reads the namespace
   before any protected publishing job starts. If you instead use an
   [organization access token](https://docs.docker.com/security/access-tokens/organization-access-tokens/),
   set `DOCKERHUB_USERNAME` to the organization name and grant that token
   read/write access to the six repositories.
3. In [repository Settings → Environments](https://github.com/synveda/synveda/settings/environments),
   create **release**. Add an owner as a required reviewer. Under deployment
   branches and tags, select **Selected branches and tags**, add a **Tag** rule
   matching `v*`, and save it. Under **Environment secrets**, choose **Add
   secret**, name it **DOCKERHUB_TOKEN**, and paste the token directly there.
   Do not put it in a variable, repository file, command argument or chat.
   GitHub documents [environment protection](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
   and [environment secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).
4. Make the six GHCR image packages and `ghcr.io/synveda/charts/synveda` public,
   and grant this repository Actions write access. GHCR and GitHub Release
   publication use the automatic `GITHUB_TOKEN`; no additional GitHub PAT is
   needed. Complete the tag protection, CI Result and permissions settings in
   [the CI guide](CI.md#manual-owner-settings).

After the environment exists, the equivalent CLI commands for the variables
and secret are below. Replace the two nonsecret placeholders. The last command
prompts privately for the token; it does not configure environment protection:

```sh
gh variable set DOCKERHUB_NAMESPACE --repo synveda/synveda --body YOUR_NAMESPACE
gh variable set DOCKERHUB_USERNAME --repo synveda/synveda --body YOUR_DOCKER_ID
gh secret set DOCKERHUB_TOKEN --repo synveda/synveda --env release
```

Rotate the token before expiry by replacing this environment secret. Keep
`release-dry-run` free of publishing credentials. Authorize a new coordinated
version and tag only after the source CI and dry-run results have been reviewed;
never use a real release to test whether the secret was added correctly.

## Artifacts and verification

The complete stable inventory is 55 assets: six native client archives and six
matching reports; the two historical server archives; console, plugin and
reference archives; the Helm chart and two image overlays; the two-registry
inventory; two native anonymous image reports, two candidate identities, two
candidate image smoke reports and six candidate Compose/consumer/Helm reports;
20 native Rust SPDX/inventory sidecars; and `SHA256SUMS` plus
`SHA256SUMS.sigstore.json`. The executable inventory is
[`scripts/check-release-assets.mjs`](../scripts/check-release-assets.mjs).

Each native AMD64/ARM64 image is built once per run from the same source and
lockfiles into an OCI archive with source/revision/version labels, SBOM and
provenance. Read-only jobs test those exact archives before publishing jobs
copy them with preserved digests to both registries. Artifacts must come from
the same release run; PR artifacts and cross-run promotion are not accepted.
Each registry's final multi-platform index is independently
assembled, inspected and hashed. The versioned `synveda-registry-images-*.json`
records both destinations and their complete child descriptors. The consumer
reference archive, its `environment.json`, launcher and Helm overlays use
the **Docker Hub destination digests**. The chart's unconfigured source defaults
remain GHCR because the owner namespace is unknown until release assembly.
Use the release's immutable overlay when installing the packaged chart.

Native verification starts with an empty Docker credential store. It checks
both registries, including descriptor parity, anonymous digest pulls, labels
and executable assets, then pulls the OCI chart anonymously and compares its
bytes to the release archive. Before registry publication, both native candidate
jobs run the full Docker lifecycle/browser login/sample/paired-recovery and
four-mode Kind checks against the exact OCI bytes that are copied to the public
registries. The candidate archive also includes the plain-Compose graph and
`synveda-recovery`. Both native jobs must run
`qualify-release.mjs --consumer-candidate` against those extracted candidate
bytes. The required `release-consumer-{amd64,arm64}.json` reports cover stopped
writers, a private empty-target restore, original sealed keys, audit/key
verification, real browser access and the original sample receipt. They join
the checksummed, attested release inventory; a missing or failed report blocks
publication. The candidate identity and smoke reports bind the deployment
reports to the published image descriptors. The public jobs do not repeat those
full deployment drills. These reports distinguish anonymous distribution from
candidate deployment evidence; they do not
qualify Windows, Docker Desktop, OpenShift or an N-1 migration.

The full drills are `scripts/qualify-release.mjs` and
`scripts/qualify-kubernetes-release.mjs`. They require Docker, Helm 4.2.3,
Kind 0.32.0, kubectl 1.36.1, Node, Ruby, Python and OpenSSL on the qualification
runner. They do not build images. Configure public visibility and repository
Actions access for `ghcr.io/synveda/charts/synveda` too: anonymous OCI retrieval
must be byte-identical to the downloadable chart. The source checkout's
`assets/brand` and `assets/product` directories are never upload candidates.

After those gates, GitHub attests the final `SHA256SUMS`, which covers all
archives, overlays, destination digests and native reports. The downloadable
`SHA256SUMS.sigstore.json` carries that attestation. For an approved
release, verify it with a current trusted GitHub CLI before trusting its
checksums. Supply the exact approved tag and source commit from the release:

```sh
gh attestation verify SHA256SUMS --bundle SHA256SUMS.sigstore.json \
  --repo synveda/synveda \
  --signer-workflow synveda/synveda/.github/workflows/release.yml \
  --source-ref "refs/tags/$RELEASE_TAG" --source-digest "$SOURCE_SHA" \
  --deny-self-hosted-runners
```

Then verify the desired downloaded archive against exactly its checksum entry
before extracting it. A checksum from an unauthenticated download does not
establish publisher identity. Failed or absent attestation is not permission to
skip verification. GitHub documents [attestation verification](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations).

The published v0.4.5 installers enforce this boundary under
[ADR-0132](adr/adr-0132-verify-publisher-before-installing-release-code.md): remote
installs require a trusted GitHub CLI and an expected source commit, with fixed
publisher/workflow/tag/runner policy and no checksum-only fallback. Unix uses
curl for HTTPS redirects. Release notes render the source commit and
fetch the inspected bootstrap by that commit. An absolute local asset directory
without an expected commit remains a clearly labelled development candidate;
it is not publisher verification. Both native Windows targets and all six
archive targets passed the v0.4.5 qualification gates; changed source requires
fresh qualification. From v0.4.7,
[ADR-0155](adr/adr-0155-one-step-client-installation.md) makes the expected
source commit optional: the installers still verify the publisher, release
workflow and tag, and a supplied commit additionally pins `--source-digest`. The
published v0.4.3 tag-bound scripts still require the manual verification above.
Artifact authentication also does not prove
OS code signing, absence of vulnerabilities or safe data migration. An owner
incident response must revoke publishing access, identify affected immutable
digests/tags and publish a reviewed replacement; never silently replace bytes.

Homebrew and WinGet publication remain blocked until the native direct artifact
flow is qualified. Owners must supply signing/notarization identities where
needed and authorize package-manager submissions separately. No package-manager
install command or Docker Hub release is advertised before it exists.
