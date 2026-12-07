# Authenticated public API clients

To use a published SDK, start with the [README's SDK section](../README.md#build-with-the-sdks):
it installs a candidate and runs a first example. Then see
[Published candidates](#published-candidates) for the version that matches your server, and the
[application boundary](#application-boundary) for sign-in, timeouts, retries and pagination. The
rest of this guide is for building, checking and releasing the SDKs.

This initial slice covers 17 operations from Synveda's checked
OpenAPI: Sessions, observations, Context, approved immutable Skills, Knowledge
proposals and expansion, and audit pages. The generated contracts include the
source SHA-256 of the API version named [below](#compatibility-and-release-boundary).
Candidates are published to npm as `@synveda/sdk` and to PyPI as `synveda-sdk`; see
[Published candidates](#published-candidates). Broader API coverage and a final release remain
in `docs/backlog/ADPT-4.md`.

TypeScript uses Node's maintained Fetch implementation; Python uses HTTPX.
Neither client implements retrieval, policy, OAuth, orchestration or automatic
task completion. The gateway owns Cedar, RLS, VedaFlow and audit.

## Install locally and check

Node 22+ and Python 3.11+ are required. Installed-archive validation passed all
nine tests per SDK in pinned Linux arm64 containers on Node 22.23.2/Python
3.11.16 and locally on macOS arm64 Node 24.18.0/Python 3.14.6. Each run built
twice from clean staging directories, installed offline into separate consumers
and checked exported types/resources. Both runs produced identical archives.
CI declares Node 22/Python 3.11 and Node 24/Python 3.14 on Linux amd64; those
remote matrix jobs were not executed locally. The full local CI and fresh
database suite passed at `8f40237`; neither was rerun for the compatibility
change. These package checks do not qualify live OIDC.

The later live Keycloak run passed both examples through the canonical Docker
public proxy on a native Codex-created Session. It covered allowed context,
approved Skill bytes, pending/idempotent proposals, workspace denial and audit
correlation. Capture, explicit task-owner end, cross-session reuse and audit-
chain verification also passed. See the [Codex qualification](../docs/integrations/codex.md) and the
content-free `adapters/codex/fixtures/keycloak-qualification.json` result.

The completed Codex 0.152.0 qualification additionally exercised native
automatic compaction and outage/recovery, followed by both existing examples
on the same task. An unchanged Python client/bearer observed live grant,
revocation and re-authorisation through the public API. Temporary grants were
removed and audit correlation passed. The content-free result is
`adapters/codex/fixtures/live-qualification.json`; a final release remains open.


```sh
pnpm install --frozen-lockfile
python3 -m venv sdks/python/.venv
. sdks/python/.venv/bin/activate
python -m pip install --require-hashes -r sdks/python/requirements-dev.lock
python -m pip install --no-deps -e sdks/python
make sdk-check
make interop-acceptance
```

The final command builds the existing CLI and Claude adapter, runs MCP boundary
tests, then uses `scripts/db-test.sh` for a fresh exact-role Docker PostgreSQL
fixture. Its real gateway uses ordinary tenant identities and maintained test
policy packs. It runs authentic Claude hook replay and both language examples
against one Session. This is not an OIDC or live vendor-client qualification.
Missing prerequisites fail this explicit target; the SDK test is explicitly
ignored in ordinary Rust runs that do not install language dependencies.

The 2026-09-23 source suites have ten tests per language. Each reuses one client
for simultaneous reads of two explicit Session IDs and a denied ID; paths and
outcomes remain separate. The shared Claude-fixture, Python, and TypeScript
workflow also passed again against an isolated real gateway/database. These
clients do not infer a task from the HTTP connection or retain a current Session.

Regenerate after an intentional public contract change:

```sh
node scripts/generate-sdk-contract.mjs
make sdk-check
```

`SYNVEDA_PYTHON` and `SYNVEDA_DATAMODEL_CODEGEN` can name an existing environment's
executables. Python runtime and generator dependencies are hash-locked; the
TypeScript package uses the repository pnpm lock. The Python wheel includes
generated types, operation bindings, contract metadata and `py.typed`.

## Compatibility and release boundary

SDK version **0.1.0-rc.2** on npm, spelled **0.1.0rc2** for Python, targets API version
**0.4.13** and checked OpenAPI SHA-256
`f9b7dec0c3f5e90ab4bc0f8a9372fba17f762714e0909596a11b944eacd48e5e`, v0.4.13's OpenAPI document.
That digest covers the whole API document; the SDK exposes only the 17 selected
operations and 81 reachable schemas. Another server version or contract has no
compatibility claim from these checks. Regenerate after reviewed contract or
package-version changes, then rerun the drift, installed-package and applicable
gateway acceptance gates.

Both public imports expose build facts without a network request:

```typescript
import { SDK_VERSION, API_VERSION, OPENAPI_SHA256 } from "@synveda/sdk";
```

```python
from synveda import SDK_VERSION, API_VERSION, OPENAPI_SHA256
```

`API_VERSION` is the build's target, not an observation of the connected server.
The generator reads each package manifest and checked OpenAPI; request headers
use that generated SDK version. Installed-package checks compare all three
values with their sources and verify the actual client-identification header.
They print the OS, architecture and runtime with content-free archive evidence.

The 2026-09-20 v0.4.0 product version bump regenerated the API version and document
digest; all 15 operation bindings and 52 SDK schemas remain unchanged. Local
macOS arm64 checks with Node 24.18.0/Python 3.14.6 pass nine source tests and nine
installed-package tests per SDK, including identical clean builds, installed
types/resources, licence text and 0.4.0 target metadata. That is historical
evidence. The v0.4.3 source increment regenerated the checked contract and
passed local source and installed-package checks. The v0.4.4 increment
changes only the API version and document digest; its 15 operation bindings and
53 reachable schemas remain unchanged. Ten source tests per SDK pass locally.
Installed-package checks, the hosted runtime matrix and authenticated gateway
acceptance passed in [full main-push CI](https://github.com/synveda/synveda/actions/runs/37200002514)
for release source `95139842af512faf2dad711fdff14e471e93a3ba`. SDK packages remain
private version 0.1.0; this release does not publish npm or PyPI packages.

The 2026-09-19 Apache-2.0 increment starting at `9365c92` repeats the two
native arm64 rows below, including exact installed licence/notice checks.
It changes only OpenAPI licence metadata and therefore the document digest;
operation/schema types and the generated console client are unchanged. The
earlier emulated amd64 result remains tied to its original commit.

| Environment | Node / Python | Evidence |
| --- | --- | --- |
| Pinned offline Docker, Linux arm64 | 22.23.2 / 3.11.16 | Nine tests per installed SDK pass; metadata, exports/types/resources and two identical clean builds pass; zero skips. |
| Local macOS arm64 | 24.18.0 / 3.14.6 | The same package checks pass; all archive hashes equal the Docker builds; zero skips. |
| Pinned offline Docker, emulated Linux amd64, at `09ff50a` | 22.23.2 / 3.11.16 | Nine tests per installed SDK pass with zero skips and matching archive hashes; emulation on the arm64 Docker host is not native CI evidence. |
| Declared CI, Linux amd64 | 22 / 3.11 and 24 / 3.14 | Both rows run SDK drift and archive checks; only the minimum pair runs gateway acceptance. Both passed in [CI run 47648744876](https://github.com/synveda/synveda/actions/runs/47648744876) at `54613939`. |

The package manifests' Node 22+/Python 3.11+ requirements are minimums, not
proof for every higher runtime or platform. A published candidate claims compatibility only
with the server its release CI tested; [Published candidates](#published-candidates) names it.
The existing authenticated workflow evidence below
belongs to its named source/deployment; archive replay does not extend it to
another server.

| Publishing prerequisite | Current state / required decision |
| --- | --- |
| First-party licence | Apache-2.0, matching the repository. Root `LICENSE` and `NOTICE` are canonical; the existing generator copies them into both packages. Archive checks verify installed licence metadata and byte-identical text. Third-party terms and the dependency allowlist remain unchanged. |
| Package namespaces | Accepted: `@synveda/sdk` on npm and `synveda-sdk` on PyPI, Synveda-managed. The owner controls both registries, separately from GitHub ownership; setup is in the [CI guide](../docs/CI.md#manual-owner-settings). |
| Publisher and provenance | `sdk-release.yml` through trusted publishers on both registries; see [Release a candidate](#release-a-candidate). Published candidates carry npm provenance and PyPI attestations. |
| Support policy | Accepted: Linux amd64 with Node 22/Python 3.11 and Node 24/Python 3.14; claims only for tested SDK/server pairs. Before 1.0, a breaking change needs a new minor version; a defective version is deprecated or yanked, never replaced. |

The owner accepted the [release decision proposal](../docs/backlog/ADPT-4.md#release-decision-proposal)
on 2026-12-05; [ADR-0166](../docs/adr/adr-0166-sdk-releases-through-trusted-publishing.md)
records it.

## Check local package archives

After installing the locked development dependencies above, prepare a wheelhouse
for the Python runtime/platform being tested. The explicit check requires it;
missing prerequisites fail. It builds the existing Hatchling sdist and then a
wheel from that sdist, uses npm's `prepack` build hook, and reuses the existing
wire tests through the installed packages. Test/workflow files stay outside the
npm archive. It also checks TypeScript declarations and Python's packaged
OpenAPI digest, generated imports and `py.typed` without development packages
in either consumer. Scratch consumers are removed when the check finishes.

```sh
export SYNVEDA_SDK_WHEELHOUSE="$(mktemp -d)"
python -m pip download --require-hashes --only-binary=:all: \
  -r sdks/python/requirements-dev.lock --dest "$SYNVEDA_SDK_WHEELHOUSE"
make sdk-package-check
```

For Docker-first minimum-runtime validation, use the pinned images below.
The checkout needs its frozen pnpm dependencies; the Python download and build
both run in the target image so native development wheels match its platform.
Only dependency preparation needs network access. These disposable containers
do not require a running gateway or credentials.

```sh
SYNVEDA_SDK_NODE_IMAGE=node@sha256:7725a5c2c83eed1d36258c66efae14b1ceccd021db9ed1d9559d3335ed3d68ed
SYNVEDA_SDK_PYTHON_IMAGE=python@sha256:9534e5a8e315485d4061ed659af0fd78a284c015f9b73661b41d6bab25604534
export SYNVEDA_SDK_WHEELHOUSE="$(mktemp -d)"
docker run --rm -v "$PWD:/source:ro" -v "$SYNVEDA_SDK_WHEELHOUSE:/wheels" \
  "$SYNVEDA_SDK_PYTHON_IMAGE" python -m pip download --no-cache-dir \
  --require-hashes --only-binary=:all: \
  -r /source/sdks/python/requirements-dev.lock --dest /wheels
docker run --rm --network none -v "$PWD:/source:ro" -w /source \
  "$SYNVEDA_SDK_NODE_IMAGE" node scripts/check-sdk-package.mjs
docker run --rm --network none -v "$PWD:/source:ro" \
  -v "$SYNVEDA_SDK_WHEELHOUSE:/wheels:ro" -w /source \
  -e SYNVEDA_SDK_WHEELHOUSE=/wheels "$SYNVEDA_SDK_PYTHON_IMAGE" sh -ec '
    python -m venv /tmp/builder
    /tmp/builder/bin/python -m pip install --no-index --no-cache-dir \
      --only-binary=:all: --find-links /wheels --require-hashes \
      -r sdks/python/requirements-dev.lock
    /tmp/builder/bin/python scripts/check-sdk-package.py'
```

To repeat the emulated Linux amd64 minimum-runtime check on an arm64 Docker
host, pass `--platform linux/amd64` to all three containers and prepare a
separate wheelhouse for that architecture. The measured child images were
`node@sha256:b6ca9eabea5fc816699178b5dd4842270e1c42f90739afc93bbcfdf91a13512e`
and `python@sha256:d1053354624536b044162aaab1e418bd000ea35184fb1ae098ab3166b1072e72`.
The actual checks ran as UID/GID 1000 with a read-only root, dropped capabilities,
`no-new-privileges` and an executable `/tmp` tmpfs (256 MiB for Node, 512 MiB
for Python). The tmpfs must permit execution of the isolated Python venv.

The root [licence](../LICENSE) and [notice](../NOTICE) are copied by
`scripts/generate-sdk-contract.mjs`; do not edit the SDK copies independently.
`sdk-check` rejects copy or SPDX metadata drift. `sdk-package-check` verifies
the licence/notice and standard metadata in the extracted npm archive and
Python sdist/wheel, including their installed distributions.

The scripts print archive SHA-256 values and runtime versions. Python builds
use a fixed `SOURCE_DATE_EPOCH`; matching clean builds are reproducibility
evidence for those inputs, not signatures or a release support commitment.
The results also identify the SDK/API versions and source OpenAPI digest.
With `SYNVEDA_SDK_ARCHIVE_DIR` set, each check also copies the archives it tested there
and appends their digests to `SHA256SUMS`.

## Release a candidate

`.github/workflows/sdk-release.yml` publishes both packages as
[ADR-0166](../docs/adr/adr-0166-sdk-releases-through-trusted-publishing.md) decides. Its build
job runs `make sdk-check sdk-package-check` on Node 22 and Python 3.11 and keeps the archives
those checks tested, and a second job checks that the archives a publish job downloads are the
tested ones. Run by hand, from the Actions tab or with
`gh workflow run sdk-release.yml --ref <branch>`, it stops there and publishes nothing.

To release:

1. Set the release in `sdks/typescript/package.json` (for example `0.1.0-rc.2`),
   `sdks/python/pyproject.toml` (`0.1.0rc2`) and the LangGraph adapter's `synveda-sdk` pin, run
   `node scripts/generate-sdk-contract.mjs`, and merge.
2. Wait for full CI on that commit of `main` to pass.
3. Tag it with the npm version, for example `sdk-v0.1.0-rc.2`:
   `git tag sdk-v<npm version> <commit> && git push origin sdk-v<npm version>`.

The build job refuses a tag that does not name the npm version, a commit without passing full
CI, and a `private` npm manifest. After approval in the `sdk-release` environment, npm and then
PyPI receive the kept archives; `scripts/verify-sdk-archives.mjs` first refuses any archive
whose digest the build job did not report. [Published candidates](#published-candidates) says
how to install one. The owner's registry and environment setup is in the
[CI guide](../docs/CI.md#manual-owner-settings).

If the PyPI job fails before uploading anything, rerun that failed job: it publishes the same
kept archives. If PyPI accepted only one of the two archives, the version cannot be completed,
because PyPI refuses a file it already has and the workflow does not skip existing files. Treat
it as a defective version under ADR-0166: yank it on PyPI, deprecate it on npm, and release the
next version. A mismatched npm trusted publisher makes `npm publish` fail with `E404` and
publish nothing: correct its settings, then rerun the failed jobs, which reuse the kept archives.

### Published candidates

**`sdk-v0.1.0-rc.2`** targets server v0.4.13. It was published on 2026-12-07 by
[run 47782411735](https://github.com/synveda/synveda/actions/runs/47782411735) from `1d21225b`,
the v0.4.13 release source, whose full CI passed the SDK gateway acceptance on Node 22/Python 3.11.

| Archive | Version | SHA-256 |
| --- | --- | --- |
| npm tarball | `0.1.0-rc.2` | `c5b2ae7be6920d6b7128c8300954a5a293a45b789ce123cdf1d85bbd8b59b3d0` |
| Python sdist | `0.1.0rc2` | `57d562fd014271b4dd1f28c4a70fadc26bb449d83c3b42d19c26788362890fe7` |
| Python wheel | `0.1.0rc2` | `056a8504ba75a1b3fdcf2b23e5f465f7ad55e9a6ad09ef3c517b6cda501302fc` |

The npm package's provenance is in the
[Sigstore transparency log](https://search.sigstore.dev/?logIndex=4286068895); PyPI shows an
attestation for each file.

**`sdk-v0.1.0-rc.1`** targets server v0.4.12. It was published on 2026-12-06 by
[run 47673046487](https://github.com/synveda/synveda/actions/runs/47673046487) from
`54613939`. That commit's full CI passed the SDK gateway acceptance on Node 22/Python 3.11, and
its API document equals v0.4.12's.

| Archive | Version | SHA-256 |
| --- | --- | --- |
| npm tarball | `0.1.0-rc.1` | `751e3373330aec1e292cea8400bb88035e396c1be5ae0b08b0b98859c5b93fcb` |
| Python sdist | `0.1.0rc1` | `872547790e2263689942a68afe0eb8241da8cebe0ecfe68f35acd7aabd51d186` |
| Python wheel | `0.1.0rc1` | `3a48ab9ec629c2d50088bfe6757f1abf02366730f8f8293ca7363855924f510a` |

The npm package's provenance is in the
[Sigstore transparency log](https://search.sigstore.dev/?logIndex=4282376830); PyPI shows an
attestation for each file.

Install a candidate by its exact version, such as `npm install @synveda/sdk@0.1.0-rc.2` or
`pip install synveda-sdk==0.1.0rc2`. npm's `next` dist-tag names the newest candidate; `latest`
stays on the deprecated placeholder `0.0.0-bootstrap.0` until the first final release. pip
skips prereleases unless a requirement names one, such as `==0.1.0rc2`, or `--pre` is given.

## Application boundary

Create or obtain a Synveda Session once for an application task. Save its ID
with the application's task state and pass that same ID to subsequent SDK and
MCP calls. Reconnects do not create or end tasks. The task owner explicitly
requests Capture and ends the Session when appropriate.

Python imports `Client`, `ApiError` and `TransportError` from `synveda`, with
typed operations in `synveda.operations`. TypeScript imports them from the
`@synveda/sdk` package and calls `client.request(operationId,
options)`. Request/response types and operation paths are generated, while
path and query argument names are checked against generated metadata at runtime.
Only the allowlisted contract slice can be called.

Supply an async bearer provider: Python receives `refresh: bool`; TypeScript
receives `refresh: boolean` and an `AbortSignal`. Reuse the application's
maintained OIDC client or the existing `synveda auth token --json` command
after `synveda login`. When using CLI credentials, bind the client to the
returned `gateway_url`; a repository setting must not redirect that bearer.
A provider failure, such as a refused gateway change, raises only
`TransportError` with kind `credential`; the SDK does not report the
provider's own error because it can contain a credential. Have the provider
print a safe reason, as the [README examples](../README.md#build-with-the-sdks)
do for a gateway mismatch. If the provider uses CLI credentials, run
`synveda auth token --json >/dev/null` to see the CLI's error without the token.
Keycloak remains the Compose reference IdP through generic OIDC/PKCE.

The default total deadline is 30 seconds (maximum 120); request and response
bodies default to 8 MiB (maximum 64 MiB). Python cancellation propagates as
`asyncio.CancelledError`; TypeScript accepts a caller signal. Credential
providers must cooperate with cancellation. Responses expose status, trace ID
and Retry-After; typed API errors retain the public error taxonomy. Correlation
prefers the gateway's `X-Synveda-Trace-Id` response header because the public
Compose proxy removes incoming trace context. Missing or invalid response IDs
fall back to the sent trace ID, which may differ from the server's trace on an
older deployment. Session and artifact IDs remain the durable audit anchors. The SDK
does not log requests, credentials or returned content and refuses redirects.

After a 401, only GET or an operation with a required public idempotency key
may refresh and retry once, using changed credentials and identical request
bytes/key/trace. Rate limits, transient failures and ambiguous writes return
to the application. A replayed context request is refused with 409 when its saved result
no longer applies, for example after the effective configuration changed; compose current
context with a new key. Event append uses stable `client_event_id` values and is
never automatically replayed. Pagination is explicit: supply the returned
`after`/cursor value to the next bounded request.

## Shared workflow example

`typescript/src/workflow.mts` and `python/workflow.py` execute the same scenario:
allowed context, exact approved Skill file, observation, pending proposal,
idempotent proposal replay, cross-workspace denial and content-free audit
correlation. They are acceptance examples for synthetic data, not an agent loop.
The fixture in `crates/synveda-gateway/tests/support/sdk_interop.rs` provisions
their inputs through existing tenant fixtures and public APIs.

To run them against a separately prepared deployment, supply one scenario JSON
with `gateway`, `session_id`, `scope_id`, `project_id`, `workspace_id`, `skill_id`,
`version_id`, `knowledge_id`, `denied_session_id`, `allowed_marker`, `skill_marker`,
`proposal_marker`, `query` and a unique `run_key`. The named Session and
Knowledge must be readable by the ordinary member; the Skill must have an
approved enabled binding and its exact `SKILL.md` must contain the nonempty
`skill_marker`; the policy must require Knowledge review; the
unrelated Session must actually exist in another workspace. An auditor is a
separate principal with the tenant audit grant.

Point `SYNVEDA_TOKEN_FILE` and `SYNVEDA_AUDITOR_TOKEN_FILE` at private token files
obtained through the deployment's ordinary authentication. Keep token files
outside the checkout, with owner-only permissions. The examples re-read them
through the bearer callback; the application remains responsible for rotation.

```sh
node sdks/typescript/dist/workflow.mjs /path/to/scenario.json
python sdks/python/workflow.py /path/to/scenario.json
```

Their output contains only client, Session, ContextRun, proposal and trace IDs.
Follow `deploy/compose/README.md` for the canonical Keycloak/issuer/hosts/secret
setup. Reusing an old deployment is not evidence of passing fresh Compose
acceptance; the named live results are recorded in the
[Codex](../docs/integrations/codex.md) and
[Copilot](../docs/integrations/copilot-cli.md) guides and their linked fixtures.
