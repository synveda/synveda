# ADR-0166: SDK releases publish the tested archives through registry trusted publishing

- **Status**: Accepted
- **Date**: 2026-12-05
- **Feature(s)**: Python & TS SDKs
- **Deciders**: sujitn (accepted the SDK release proposal on 2026-12-05)

## Context

The Python and TypeScript SDKs build from clean staging directories, install into empty
consumers and pass their wire tests from those archives (ADR-0106). Nothing publishes them.
ADR-0106 left registry control, signing custody and the support policy to the owner, and ruled
out publication automation until then.

The product release workflow publishes the server, CLI, chart and client bundles on `v*` tags
and checks them against the Cargo workspace version. The SDKs have their own versions and target
one checked OpenAPI document, so their release cannot borrow that workflow's version or trigger.

## Decision

1. **Names.** Synveda publishes `synveda-sdk` to PyPI and `@synveda/sdk` to npm. Owning the
   GitHub organisation is not evidence of registry control; the owner verifies it on each
   registry before the first release.
2. **Versions.** Both packages carry one release number in each registry's spelling: npm
   `X.Y.Z` or `X.Y.Z-rc.N`, Python `X.Y.Z` or `X.Y.ZrcN`. The SDK contract generator refuses a
   pair that disagree. SDK versions are independent of the product version. The first
   candidate is npm `0.1.0-rc.1` and Python `0.1.0rc1`. A release names the server it was tested
   against by its release or source commit and its OpenAPI SHA-256, never by API version alone.
3. **Publisher.** One SDK-only workflow, `sdk-release.yml`, runs on `sdk-v*` tags, which the
   product's `v*` trigger does not match. Run by hand, it builds and tests but publishes
   nothing. Its build job runs the existing drift and package checks and keeps the archives
   those checks installed and tested, with their SHA-256 digests. The publish jobs run only for
   the tag `sdk-v<npm version>`, and only after full CI passed on that exact commit of `main`.
   They download the kept archives and never rebuild or edit a manifest, so the npm manifest
   stops being `private` in source before the first tag. Only they get `id-token: write`,
   and only they use the `sdk-release` environment. They use registry trusted publishing:
   PyPA's publishing action with its attestations, and the npm CLI's trusted publishing,
   which records provenance. An npm prerelease goes to the `next` dist-tag, so no candidate
   becomes `latest`. No long-lived registry token is stored.
4. **Support.** A release is qualified on Linux amd64 with Node 22/Python 3.11 and Node
   24/Python 3.14, the pairs CI runs. Other measured platforms remain supplemental evidence.
   Compatibility is claimed only for the SDK and server pairs that were tested. Before 1.0, a
   breaking change needs a new minor version and a patch stays compatible with the advertised
   contract. A defective version is deprecated on npm or yanked on PyPI, never replaced. A
   stable release needs a separately approved support and deprecation window.

Registry setup and the people who hold it stay with the owner, outside the repository. npm
configures a trusted publisher in a package's settings. It documents no such step for a name
that was never published, so the `@synveda` scope owner may first have to publish a
placeholder by hand. That is the one exception to publishing from the workflow. The
placeholder is not a release: it uses a version outside the release line, such as
`0.0.0-bootstrap.0`, so no candidate's number is spent. It is deprecated at once, and no token
outlives it. If npm points `latest` at it, `latest` stays there, deprecated, until the first
final release. The protected `sdk-release` environment must exist before the first tag,
because GitHub creates a referenced environment without protection on first use.

## Options considered

1. **An SDK-only workflow with registry trusted publishing** — selected. Each publish job gets
   a short-lived identity bound to the repository, workflow and environment, and the registry's
   attestation names the commit.
2. **Publish from the product release workflow** — rejected. It ties SDK versions to the
   product version and `v*` trigger, and widens a workflow that already publishes server
   artifacts.
3. **Registry API tokens in repository secrets** — rejected. They are long-lived and bound to
   neither the workflow nor the commit.
4. **Publish by hand from a maintainer's machine** — rejected. The bytes are not the tested
   ones and carry no provenance.

## Consequences

- Positive: the published bytes are the ones the package checks installed and tested, and
  their provenance names the repository, workflow and commit.
- Negative / accepted trade-offs: the first release waits on registry setup only the owner can
  do. The narrow runtime window leaves other platforms unclaimed.
- Reversal trigger: a registry stops offering trusted publishing to this repository, or a
  consumer needs a runtime outside the window.

## Compliance notes

No effect on tenancy, policy enforcement, audit or the gateway. The SDKs remain public API
clients. Registry identity is per publish job and short-lived; the build job has read-only
repository access.
