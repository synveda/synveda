# Developing Synveda

For trying the released product, use [prebuilt Docker](../deploy/compose/PREBUILT.md).
This guide is for changing the checkout. The [contribution guide](../CONTRIBUTING.md)
covers choosing work and submitting a PR.

## Source setup

Start in your cloned checkout. Git, GNU Make and Node are enough for the fast
static checks. Install the other tools only for the area you are changing:

| Tool | Repository contract | Needed for |
| --- | --- | --- |
| Rust via rustup | **1.96.0**, rustfmt and Clippy in [rust-toolchain.toml](../rust-toolchain.toml) | Rust builds and tests |
| Node.js | Root manifest declares 22+; use **22.13+** for pnpm 11 (CI uses Node 22 and SDK/site checks also use 24) | Static checks, console, adapters, website |
| pnpm | **11.13.1** in [package.json](../package.json) | Frozen frontend workspace installation |
| C compiler, linker, pkg-config, OpenSSL development libraries | Native TLS dependencies in [Cargo.toml](../Cargo.toml) | Rust source builds; Debian/Ubuntu packages: `build-essential pkg-config libssl-dev` |
| Docker / Compose / Buildx | Engine **28+**, Compose **2.33.1+**, local Unix socket; embedded `default` builder for source images | Database tests and full source deployment |
| Python | **3.11+**, locked development requirements | SDK work and `make ci`; see [SDK setup](../sdks/MAINTAINING.md#install-locally-and-check) |
| Helm | **4.2.3** in CI | Chart/deployment checks; no cluster for rendering |

Linux on GitHub-hosted runners is the CI reference. Source development also
has macOS Apple Silicon/OrbStack evidence. On macOS install Command Line Tools
and the native build prerequisites. Windows/WSL2 and Docker Desktop installation
qualification remain open; do not infer support from a successful Compose render.
Internet access is needed to obtain toolchains, packages and container images;
basic validation needs no maintainer secret or paid service.

```sh
# First feedback: no package install, database or Rust compilation.
make check-fast

# For Rust changes (rustup reads rust-toolchain.toml):
rustup toolchain install
export SQLX_OFFLINE=true
cargo test -p synveda-types

# For console, adapters or website changes, with the pinned pnpm installed:
pnpm --version                    # 11.13.1
pnpm install --frozen-lockfile
```

Keep Cargo.lock and pnpm-lock.yaml. Do not regenerate them to solve an unrelated
setup failure. SQLx compiles against the committed `.sqlx` cache in offline
mode; this does not provide a running database for integration tests.

## Running your changes

The [source Compose guide](../deploy/compose/README.md) owns environment settings,
file-backed secrets, exact host/DNS prerequisites and lifecycle commands.
No root `.env`, host database or manually seeded administrator is required.
Source development uses `app.synveda.test` and `auth.synveda.test`; the released
loopback bundle uses localhost and is a separate installation.

Follow [development hostname setup](../deploy/compose/README.md#development-hostname-setup)
first. The privileged hosts edit is explicit. If another project owns that
block, do not overwrite it or stop its services: use a disposable development
host or arrange a deliberate handoff with its operator. Then, from the checkout:

```sh
export SYNVEDA_COMPOSE_PROFILES=demo
make compose-up
make compose-smoke
```

`compose-up` builds the current checkout, creates distinct database roles, runs
the epoch-3 migration and tenant bootstrap, and converges Keycloak. It prints
the actual console URL (default **http://app.synveda.test:8080/console/**),
demo usernames and protected password-file paths. Retrieve the generated
password from the printed file in your own terminal and sign in as
`synveda-demo-admin`. Create a workspace and project through Getting started;
the project should appear in the selector. No shared default password exists.
The optional [source product walkthrough](../deploy/compose/README.md#governed-ingestion-retry-walkthrough)
uses ordinary authenticated APIs and distinct reviewers for synthetic learnings.

Backend and console changes use this same image build and authentication path.
After edits, rerun `make compose-up` and `make compose-smoke` with the same
selectors; compilation reuses Docker's cache. For fast console feedback, use
its unit tests and production build below. `pnpm --filter @synveda/console dev`
starts Vite, but the current Vite configuration has no API/auth proxy: it is
not a complete signed-in development environment. The gateway serves the
production bundle at `/console/` with its real same-origin cookie/CSP boundary.

```sh
make compose-down                 # preserve volumes, keys and issuer
make compose-up                   # reuse that same state
```

`make compose-reset` is destructive and requires the lifecycle's exact
project-bound confirmation. It is not a routine troubleshooting or migration
step. Never remove existing volumes or key files to get a test green.
Pre-epoch-3 databases are deliberately refused. The exact published v0.4.3
epoch-3 baseline has seven reviewed forward migrations (ADR-0121, ADR-0126,
ADR-0144, ADR-0146, ADR-0147, ADR-0148, ADR-0149); v0.4.0's
different baseline checksum remains refused. For a **new disposable database**,
let the normal bootstrap apply [the released baseline](../crates/synveda-store/migrations/0001_context_platform.sql)
and the [first](../crates/synveda-store/migrations/0002_context_restart_and_excerpt.sql),
[second](../crates/synveda-store/migrations/0003_one_time_login_ledger.sql),
[third](../crates/synveda-store/migrations/0004_context_delivery_dependencies.sql),
[fourth](../crates/synveda-store/migrations/0005_session_source_control.sql),
[fifth](../crates/synveda-store/migrations/0006_import_artifact_source_control.sql),
[sixth](../crates/synveda-store/migrations/0007_inbound_git_source_reconciliation.sql),
[seventh](../crates/synveda-store/migrations/0008_private_github_source_identity.sql),
[eighth](../crates/synveda-store/migrations/0009_grounded_task_state_and_handoff.sql)
and [ninth](../crates/synveda-store/migrations/0010_verified_procedure_improvements.sql)
forward migrations, then
[`0011`](../crates/synveda-store/migrations/0011_portable_postgres_convergence.sql),
[`0012`](../crates/synveda-store/migrations/0012_source_admissibility_plans.sql),
[`0013`](../crates/synveda-store/migrations/0013_session_inventory_and_token_revocation.sql),
[`0014`](../crates/synveda-store/migrations/0014_restorable_tenant_foreign_keys.sql),
[`0015`](../crates/synveda-store/migrations/0015_tenant_erasure.sql),
[`0016`](../crates/synveda-store/migrations/0016_capture_retry_schedule.sql),
[`0017`](../crates/synveda-store/migrations/0017_tenant_usage_budgets.sql),
[`0018`](../crates/synveda-store/migrations/0018_cleanup_authority_plans.sql),
[`0019`](../crates/synveda-store/migrations/0019_progressive_context_disclosure.sql),
[`0020`](../crates/synveda-store/migrations/0020_entity_links.sql) and
[`0021`](../crates/synveda-store/migrations/0021_entity_link_traversal.sql).
A fresh portable installation applies the portable baseline and the same
`0012` through `0021` files.

## Validation

Run from the repository root. Choose focused checks in addition to the fast
path; `check-fast` composes existing static gates and does not execute product
or database behavior.
`make check-deps` enforces crate direction and pins the legacy SQLx call sites
outside `synveda-store`; new authoritative product SQL belongs in the store.

| Change | Commands |
| --- | --- |
| All changes / docs | `make check-fast` and `git diff --check` |
| Rust crate | `cargo fmt --all --check`; `SQLX_OFFLINE=true cargo clippy -p synveda-types --all-targets -- -D warnings`; `SQLX_OFFLINE=true cargo test -p synveda-types` (replace the crate as appropriate); `make check-rustdoc` for public Rustdoc changes; `make check-unused-deps` after manifest changes (it skips dev- and build-dependencies) |
| Console | `pnpm --filter @synveda/console test`; `pnpm --filter @synveda/console build` |
| Claude hooks | `pnpm --filter @synveda/claude-code-adapter test` |
| Codex / Copilot hooks | `pnpm --filter @synveda/claude-code-adapter build`, then `pnpm --filter @synveda/codex-adapter test` or `pnpm --filter @synveda/copilot-cli-adapter test` |
| Public website / brand | `pnpm --filter @synveda/website check` ([preview and asset workflow](../website/README.md)) |
| SDKs | `make sdk-check sdk-package-check` after [SDK prerequisites](../sdks/MAINTAINING.md#check-local-package-archives) |
| Deployment / packaging | `make check-deploy chart-lint` (Docker Compose and Helm installed; no live application implied) |
| CI / release automation | `make check-ci`; `actionlint -shellcheck=` with actionlint 1.7.7; then the affected packaging checks in the [CI/release guide](CI.md) |

`make chart-package` packages the existing chart at the workspace version into
`target/helm/`. Its locked Keycloak dependency is already included; no dependency
download, Rust build or Docker daemon is required. Set `SYNVEDA_CHART_OUTPUT`
to choose a different output directory. [Chart packaging](../deploy/helm/synveda/BUILD.md)
separates that source archive from a publisher-verified release and its images.

On Linux, `make check-ci` and native release assembly need `bsdtar` from
`libarchive-tools` to inspect the Windows ZIP members. macOS and Windows use
their existing libarchive `tar`; no foreign executable runs during inspection.

The following checks need real local services, but no proprietary client or
model credential:

```sh
# One focused gateway suite on fresh exact-role PostgreSQL fixtures:
bash scripts/db-test.sh -p synveda-gateway --test sessions_api -- --test-threads=1

make db-test                      # full fresh database suite (builds the Claude Code hook)
for version in 0.8.2 0.8.3 0.8.4 0.8.5 0.8.6; do
  SYNVEDA_DB_TEST_TASK="pgvector-$version" bash scripts/db-test.sh
done                              # genuine legacy-version compatibility fixtures
for lineage in portable published; do
  SYNVEDA_DB_TEST_TASK="pgvector-transition-$lineage" bash scripts/db-test.sh
done                              # retained 0.8.6 -> 0.8.7 transition
for major in 14 15 16 17 18; do
  SYNVEDA_DB_TEST_TASK="postgres-$major" bash scripts/db-test.sh
done                              # customer-operated PostgreSQL major matrix
make claude-acceptance            # captured real frames replayed through gateway
make eval                        # deterministic evaluation, isolated PostgreSQL
make compose-acceptance           # fresh named project; source guide prerequisites
```

The database wrapper generates private credentials, migrates disposable clusters,
uses ordinary tenant transactions and runs every test with
`SYNVEDA_TEST_REQUIRE_DATABASE=1`: a case without its ordinary-role
`DATABASE_URL` fails instead of skipping. The full `make db-test` first proves
that control fails closed, then prints each executed test binary with its
passed/failed/ignored counts and every ignored case with whether a serial phase
ran it. It fails when a named security suite executed nothing or a case ignored
for a serial phase never ran. The ingest throughput acceptance case is one such case:
the debug run skips it, and the gate runs it first and alone, on the fresh
volume, under the test-only `ingest-load` profile, which adds an optimized compile of the gateway
test. That profile is release with debug assertions kept on in the gateway
package only, because the product binaries refuse `test-support` in a release
build and cargo builds them beside every gateway test. A plain
`cargo test --workspace` is an honest unit-only run whose database cases report
skips; it is not database evidence. Successful fixtures are removed; failures
retain their task-owned state and print recovery locations. It never targets
your deployment database.

Each closed pgvector 0.8.2, 0.8.3, 0.8.4 or 0.8.5 task uses the normal
PostgreSQL 17.11 fixture and its own genuine digest-pinned upstream native
extension overlay, not a changed version string. `pgvector-0.8.6` replaces the
reference package with the genuine signed PGDG 0.8.6 package instead. It preinstalls the extension
as an external DBA would, then runs normal bootstrap, repeated migration,
Knowledge/current-history and governed API
acceptance plus fresh/retained catalogue-drift and native HNSW maintenance
checks. The overlaid fixture is not a release image or native-package attestation.
The default full database gate uses the patched 0.8.7 reference
([ADR-0153](adr/adr-0153-default-to-patched-pgvector-0-8-7.md)).

The closed `pgvector-transition-portable` and `pgvector-transition-published`
tasks exercise the [retained transition](DEPLOYMENT_CONTRACT.md#retained-pgvector-transition)
on one data directory. Each starts on the genuine 0.8.6 package. The
published task first recreates the exact v0.4.6 `0010` ledger and lets
normal migration converge it. Ordinary roles then seed Knowledge revisions
with 16- and 1024-dimension embeddings, audit events and a sealed tenant
secret, and the task records a content-free receipt. It takes a cold copy
with writers stopped and swaps in the 0.8.7 reference image. It proves that
bootstrap and migration leave the catalogue at 0.8.6. It interrupts one
`ALTER EXTENSION`, completes the update and restarts. The receipt, this
build's compatibility check and the prior shipped extension admission
(admitted before the update, refused after it) are verified at every
boundary. Broader Knowledge, RLS, governed-API and patched-native epoch cases
follow, including a port of upstream's concurrent HNSW insert/vacuum
regression. Finally the cold copy is restored onto the 0.8.6 package and
verified again.

Each closed `postgres-14` … `postgres-18` task runs that major's official
server image with its genuine PGDG pgvector 0.8.7 package (17 reuses the
bundled reference server without running its bootstrap;
[ADR-0152](adr/adr-0152-postgresql-14-to-18-portable-lineage.md)). It renders
`synveda db setup-sql` from a superuser-administered role contract, runs it
twice as the DBA, then runs the read-only preflight, repeated migration, all
store suites and serial authority/drift cases, Knowledge, Capture, context,
import, source and process-readiness gateway suites, and the portable epoch
lifecycle cases after removing the product database. The PostgreSQL 16+
grantor-collision CLI case runs on 16, 17 and 18 only. `postgres-14` also
starts a pinned PostgreSQL 13 server and proves migration refuses it before
creating any object. No Synveda bootstrap or Keycloak peer runs in these
fixtures.

`SQLX_OFFLINE=true make ci` is the broad **local aggregate**, after installing
Rust, the pnpm workspace, cargo-deny, cargo-machete, Helm, Docker Compose and the SDK development
requirements. It does not reproduce all hosted CI: `.github/workflows/ci.yml`
also runs database-backed evaluation, SDK interoperability, Claude replay,
native client archives and exact Docker/Helm candidate qualification. The
[CI/release guide](CI.md) maps every job and the stable CI Result gate.
Avoid `--all-features`: the normal build and
test-support feature configurations have separate purposes.

Live `make claude-acceptance-live` needs an installed authenticated Claude client;
exit 77 means unavailable. `make eval-extraction-live` needs model credentials
or a configured local inference endpoint. Semantic retrieval downloads a model.
These are separate from a basic first contribution; report exactly which tier ran.

## Generated contracts

After changing public DTOs, routes or their Rustdoc descriptions:

```sh
SQLX_OFFLINE=true SYNVEDA_WRITE_OPENAPI=1 cargo test -p synveda-gateway --test openapi
node scripts/generate-api-types.mjs
```

Handler and schema descriptions are part of the emitted OpenAPI document.
For the SDK slice, follow [its generator/check workflow](../sdks/MAINTAINING.md#install-locally-and-check),
including its whole-document digest after a description-only change.
For changed SQL, install the SQLx CLI matching the workspace's SQLx 0.8 series,
then regenerate against the wrapper's fresh current database:

```sh
SYNVEDA_DB_TEST_TASK=sqlx-prepare bash scripts/db-test.sh
```

Never hand-edit `.sqlx/query-*.json`, `docs/api/openapi.json` or
`console/src/generated/api.ts`. Review every changed query hash; no unrelated
cache churn. The route catalogue, OpenAPI and console client must remain peers.

## Code map

The optional [Git export](integrations/git-bridge.md) uses the
`synveda-git` deployment leaf, the public gateway endpoint and CLI. Core domain
crates do not execute Git. Its local native gateway prerequisite, pinned private
GitHub/tenant-secret configuration and disposable HTTPS/database acceptance demo
are documented in that operator guide.

| Area | Starting point |
| --- | --- |
| Types / scopes / roles | [synveda-types](../crates/synveda-types/src) |
| Gateway and separate core worker | [routes.rs](../crates/synveda-gateway/src/routes.rs), [app.rs](../crates/synveda-gateway/src/app.rs), [worker.rs](../crates/synveda-gateway/src/worker.rs) |
| Identity, Cedar and encryption | [synveda-identity](../crates/synveda-identity/src), [synveda-policy](../crates/synveda-policy/src), [policies](../policies/README.md), [synveda-crypto](../crates/synveda-crypto/src) |
| Persistence / forced RLS / migrations | [synveda-store](../crates/synveda-store/src), [migrations](../crates/synveda-store/migrations) |
| Reviewed changes and audit | [synveda-vedaflow](../crates/synveda-vedaflow/src), [synveda-audit](../crates/synveda-audit/src) |
| Capture and retrieval | [synveda-ingest](../crates/synveda-ingest/src), [synveda-retrieval](../crates/synveda-retrieval/src) |
| CLI, MCP and exchange | [synveda-cli](../crates/synveda-cli/src), [synveda-okf](../crates/synveda-okf/src) |
| React UI / API types | [console/src](../console/src), [generated client](../console/src/generated/api.ts) |
| Client integrations | [adapters](../adapters), [support registry](../adapters/registry.json), [SDKs](../sdks/README.md) |
| Tests and executable acceptance | Each crate's `tests/`, [gateway tests](../crates/synveda-gateway/tests), [demos](../demos), [evaluation suite](../evals/product/README.md) |
| Deployment / optional queue experiment | [Compose](../deploy/compose/README.md), [Helm](../deploy/helm/synveda/README.md), [synveda-apalis](../crates/synveda-apalis) |
| Public site / brand | [website guide](../website/README.md), [brand assets](../assets/brand) |

### Trace a session event append

1. [routes.rs](../crates/synveda-gateway/src/routes.rs) binds
   `POST /v1/sessions/{session_id}/events` to `sessions::append_events`.
   Authentication and tenant middleware are assembled in `app.rs`.
2. [gateway sessions.rs](../crates/synveda-gateway/src/sessions.rs) opens a
   tenant transaction, loads the Session with `SessionWrite`, checks ownership
   and validates/redacts the bounded batch. Cedar authorizes the operation.
3. [store sessions.rs](../crates/synveda-store/src/sessions.rs) locks the
   Session and appends immutable events idempotently by `client_event_id`
   under forced RLS. The gateway appends content-free audit evidence and commits.
4. [sessions_api.rs](../crates/synveda-gateway/tests/sessions_api.rs) tests the
   complete path: retry and partial redelivery, foreign-tenant isolation,
   unauthorized calls and content-free audit. Run it with the database command
   above. Session evidence is not active Knowledge: later Capture creates
   candidates, and reviewed acceptance enters the typed Knowledge/VedaFlow path.

## Troubleshooting

- **SQLx asks for DATABASE_URL during compilation:** use `SQLX_OFFLINE=true`.
  If a query changed, regenerate metadata with the fresh fixture; do not point
  compilation/tests at a retained deployment database.
- **pnpm/version or frozen-lockfile failure:** compare Node/pnpm against the
  pins above; install the pinned tools before changing a lockfile.
- **Docker socket, remote context or builder refusal:** check `docker context
  show`, `docker info`, `docker compose version` and `docker buildx ls`. Source
  lifecycle requires the local embedded default builder and no ambient builder
  override. See the Compose guide for the exact refusal.
- **Issuer, hosts ownership, TLS or missing-key refusal:** follow the
  [source lifecycle diagnostics](../deploy/compose/README.md). Preserve the
  original issuer and matching key set; do not disable auth, PDP or RLS.
- **Tests pass suspiciously quickly:** check for database skips. Only the
  explicit database wrapper establishes database acceptance; a static Compose
  render establishes configuration validity, not startup or login.
