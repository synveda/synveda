# Synveda deployment contract

Status: current contract for ADR-0102, as amended by ADR-0105.

This document defines the application/deployment boundary shared by direct
binary execution, Docker Compose, the current Helm chart and future Kubernetes
promotion. The authoritative implementation is the product image, its commands,
the configuration readers, the database schema and the generated public API.

Source-checkout operator steps live in the
[canonical Compose guide](../deploy/compose/README.md) and
[portable Helm guide](../deploy/helm/synveda/README.md). This document is the
normative cross-deployment mapping, not another quickstart.

The next small-team Kubernetes release target and its evidence are maintained
in the [deployment guide](../deploy/README.md#small-team-kubernetes-release-contract)
under ADR-0109. Helm now defaults to external PostgreSQL/OIDC, retaining
CNPG as an optional mode; the Compose selector restrictions below are unchanged.

## Principles

- Synveda is one application with governed configuration profiles. There are
  no personal, team or enterprise editions in the runtime.
- Deployment mechanisms may change how values and files are supplied, but not
  their meaning.
- PostgreSQL, OIDC/OAuth 2.0 and OTLP are provider-neutral boundaries.
- Cedar, forced RLS, VedaFlow and content-free audit remain authoritative in
  every deployment mode.
- Docker Compose is the executable single-host reference topology. It is not
  an HA or disaster-recovery claim.
- Helm implements this contract with Kubernetes primitives; it is not generated
  from Compose.

## Canonical Compose assembly

Operators invoke deploy/compose/scripts/compose.sh; they do not select
fragments by hand. The selector validates the closed runtime/provider matrix
and assembles these files:

| File | Responsibility |
| --- | --- |
| compose.yaml | provider-neutral proxy, convergence jobs, gateway, worker and Collector |
| compose.dev.yaml | local builds and loopback HTTP |
| compose.reference.yaml | bounded reference resources, ports 80/443 and certificate secrets |
| compose.postgres.yaml | bundled PostgreSQL and Synveda role/database bootstrap |
| compose.keycloak.yaml | bundled optimized Keycloak and realm convergence |
| compose.keycloak-postgres.yaml | shared-server bootstrap ordering |
| compose.external-postgres.yaml | external PostgreSQL mounts and labels |
| compose.external.yaml | external provider labels |
| compose.otlp-external.yaml | external OTLP export through the private Collector |
| compose.demo.yaml | short-lived demo users |
| compose.browser-acceptance*.yaml | isolated browser acceptance runner |
| compose.observability.yaml | optional private Collector metrics fan-in and loopback Prometheus UI |
| compose.apalis.yaml | optional private Apalis queue, one-shot migration and canary worker |
| compose.apalis.dev.yaml | development build wiring for the Apalis product commands |
| compose.backup.yaml | private, profile-gated logical backup one-shot |
| compose.restore.yaml | private isolated restore and key-verification one-shots |

Implemented selectors are development or reference, bundled or external
PostgreSQL, bundled or external OIDC, and discarded or external OTLP traces.
The executable external-PostgreSQL combination currently requires external
OIDC and operator-provisioned database roles. Compose applies Synveda schema
migrations and tenant convergence but does not provision, reset, back up or
restore that server. Demo, browser-acceptance, observability and experimental
Apalis are implemented profiles. Apalis currently requires bundled PostgreSQL
and bundled OIDC; backup, restore and upgrade actions refuse that profile.
The standalone gateway-restart action is also refused; full acceptance owns the
proved Apalis restart sequence.

## Packaged reference

The release artifact is `synveda-reference-<version>.tar.gz`. It contains only
the reference Compose closure, its fixed configuration and lifecycle scripts,
plus `environment.json`, `version`, `source-sha` and an executable
`synveda-compose` launcher. The environment manifest binds the source SHA to
six first-party image identities: product, single-host PostgreSQL, optimized
Keycloak, reference proxy, browser acceptance and CloudNativePG PostgreSQL. It
also records the digest-pinned Collector and Prometheus inputs.

The [prebuilt guide](../deploy/compose/PREBUILT.md) documents direct archive
installation without native binaries or a source checkout. The archive
includes a source-bound copy of that guide, LICENSE and NOTICE. Its `secrets`
and `issuer` launcher actions call the existing generators with `--if-missing`
so TLS can be prepared before startup without replacing current keys.
Tagged release CI verifies anonymous pulls and isolated executable/asset checks
on native AMD64 and ARM64 before announcing the release; full deployment
acceptance remains separate. See [release operations](RELEASING.md).

The archive contains no development overlay, Dockerfile, database-test fixture,
local `.env`, secret, runtime state, backup, retired identity provider or
workflow-scheduler asset. Its launcher fixes reference HTTPS semantics and
immutable image references while leaving DNS, certificates and supported
external dependency settings operator-owned.

The installer stores immutable releases below
`$SYNVEDA_HOME/reference/releases/<version>-<source-sha>` and repoints
`$SYNVEDA_HOME/reference/current` at the selected release. Mutable deployment
inputs live below `$SYNVEDA_HOME/state/synveda-reference`; database and recovery
secret archives live under `$SYNVEDA_HOME/backups/{database,secrets}/synveda-reference`.
Upgrades preserve both roots. Automatic artifact removal remains fail-closed
until the uninstall work adds a strict installer-owned receipt; operators use the installed
launcher for `down` and confirmation-gated `reset`.

## Images and commands

| Image | Commands or role |
| --- | --- |
| Synveda product | gateway, worker, apalis-worker, apalis-migrate, database-preflight, database-setup-sql, migrate, migration-check, tenant-converge, issuer-diagnostic, and `probe {gateway\|worker\|apalis-worker} {live\|ready}` |
| PostgreSQL 17 + pgvector | bundled database, bounded bootstrap and logical backup/restore entrypoints |
| optimized Keycloak 26.7.2 | start --optimized and idempotent realm convergence |
| Caddy 2.11.4 | public reverse proxy |
| OpenTelemetry Collector Contrib 0.159.0 | private OTLP receiver |
| Prometheus 3.13.3 distroless | optional bounded local metrics store and loopback operator UI |
| Playwright 1.62.1 | disposable browser acceptance only |

The product image contains the closed process/operator command set above. The
selected command, not a deployment-specific image or code branch, chooses the
process.
Runtime base images are digest pinned in their Dockerfiles. Development tags
are local conveniences; reference evidence requires immutable release
references.

The restore overlay invokes
`synveda db recovery-verify --tenant <uuid> [--expect-key-refusal]` directly as
a private one-shot. It is a read-only post-restore verifier, not a public API
or a long-running product role. The PostgreSQL image exposes only the fixed
`synveda-logical-backup backup` and `synveda-logical-restore restore`
entrypoints for the two recovery one-shots.

## Service graph

The bundled reference graph is:

    postgres
    ├── database-bootstrap ── database-preflight ── migrate ── tenant-convergence
    └── keycloak-database-bootstrap ── keycloak ── keycloak-realm-convergence
                 └──────────────────── database-preflight

    keycloak-realm-convergence ── proxy ── issuer-diagnostic
    tenant-convergence + issuer-diagnostic ── gateway
    tenant-convergence + issuer-diagnostic ── worker
    gateway + worker ── otel-collector
    observability: gateway + worker metrics ── otel-collector ── prometheus
    optional traces: gateway + worker ── otel-collector ── external OTLP
    apalis: apalis-postgres ── apalis-migrate ── apalis-worker
                                      tenant-convergence ──┘

The bootstrap, preflight, migration, tenant convergence, issuer diagnostic,
Apalis migration and recovery services are bounded jobs. Proxy, PostgreSQL,
Keycloak, realm convergence, gateway, worker and Collector are long-running;
the Apalis queue and worker are long-running only when selected.

## Ports and health

Only the proxy publishes public host ports. The optional observability profile
also publishes its Prometheus operator UI on host loopback.

| Mode or service | Contract |
| --- | --- |
| development proxy | configured high port, bound to 127.0.0.1 |
| reference proxy | TCP 80 and 443 |
| gateway | private port 8120; /healthz, /readyz, /metrics, /version |
| worker | private loopback port 8121 by default; observability explicitly binds it on private Compose networks without publishing it; /healthz, /readyz, /metrics, /version |
| Apalis worker | optional private port 8122; /healthz, /readyz, /metrics |
| Keycloak application | private port 8080 |
| Keycloak management | private port 9000 |
| OTLP | private ports 4317 and 4318 |
| Collector health | private loopback port 13133 |
| Prometheus UI | optional port 9090 by default, bound to 127.0.0.1 |
| PostgreSQL | private port 5432 |
| Apalis PostgreSQL | optional private port 5432 on the data network only |

The proxy does not publish application metrics. Keycloak management, worker
health, Collector receivers and PostgreSQL are never public routes. Prometheus
is an operator endpoint, not a customer route; remote inspection requires an
operator-controlled loopback tunnel.

## Configuration

The Compose selector validates and derives the runtime settings. Its
.env.example contains only non-secret defaults and placeholders.

| Setting | Meaning |
| --- | --- |
| SYNVEDA_COMPOSE_RUNTIME | development or reference |
| SYNVEDA_POSTGRES_MODE | bundled or external |
| SYNVEDA_OIDC_MODE | bundled or external |
| SYNVEDA_OTLP_MODE | discard or external |
| SYNVEDA_COMPOSE_PROFILES | closed comma-separated optional profile set |
| SYNVEDA_EXECUTION_PROVIDER | `postgres` by default; the Apalis overlay sets exact `apalis` for Skill validation only |
| SYNVEDA_APP_HOST | browser-visible application DNS name |
| SYNVEDA_AUTH_HOST | browser-visible bundled issuer DNS name |
| SYNVEDA_PUBLIC_SCHEME | development http or reference https |
| SYNVEDA_DEV_HTTP_PORT | loopback development port |
| SYNVEDA_INSECURE_DEVELOPMENT_HTTP | exact `true` admits plaintext application/OIDC origins only for explicit development or disposable tests; Helm maps `gateway.insecureDevelopmentHttp` to this and defaults false |
| SYNVEDA_TLS_MODE | reference currently supports files |
| SYNVEDA_OIDC_ISSUER | exact external issuer URL |
| SYNVEDA_OIDC_ISSUERS_FILE | mounted provider-neutral issuer document |
| SYNVEDA_DATABASE_ROLES_FILE | mounted database role contract |
| SYNVEDA_DATABASE_EXPECTED_HOST | external PostgreSQL authority asserted by every configured product connection |
| SYNVEDA_DATABASE_EXPECTED_PORT | external PostgreSQL canonical TCP port |
| SYNVEDA_DATABASE_EXPECTED_NAME | external PostgreSQL database |
| SYNVEDA_DATABASE_EXPECTED_ROOT_CERT_FILE | requires verify-full and this exact mounted CA path on every configured connection |
| SYNVEDA_DATABASE_EXPECTED_CLIENT_CERT_FILE / SYNVEDA_DATABASE_EXPECTED_CLIENT_KEY_FILE | optional paired mounted client certificate/key paths; server verification remains required |
| SYNVEDA_OIDC_CA_CERT_FILE | optional bounded PEM root added to OIDC discovery/JWKS/token-exchange trust |
| SYNVEDA_BOOTSTRAP_TENANT_ID | UUIDv7 bound into backup and required unchanged at restore |
| SYNVEDA_COMPOSE_IPV4_POOL | explicit private /24 for reference/evidence |
| SYNVEDA_PRODUCT_IMAGE | immutable product image reference |
| SYNVEDA_PRODUCT_STARTING_IMAGE | upgrade-smoke-only immutable starting product image reference |
| SYNVEDA_MIGRATION_WRITER_DRAIN_SECONDS | optional 1–600 second wait for previous gateway and worker sessions before an installed-schema migration; default 120, Helm sets it from the longer shutdown grace |
| SYNVEDA_POSTGRES_IMAGE | immutable bundled PostgreSQL image reference |
| SYNVEDA_KEYCLOAK_IMAGE | immutable bundled Keycloak image reference |
| SYNVEDA_CADDY_IMAGE | immutable proxy image reference |
| SYNVEDA_OTEL_COLLECTOR_IMAGE | immutable Collector image reference |
| SYNVEDA_PROMETHEUS_IMAGE | exact digest-pinned optional Prometheus image |
| SYNVEDA_PROMETHEUS_PORT | optional loopback operator port |
| SYNVEDA_OTLP_EXPORT_ENDPOINT | non-secret external OTLP/gRPC DNS authority and port |
| SYNVEDA_WORKER_ALLOW_NON_LOOPBACK_HEALTH | false by default; exact true permits only an unspecified worker health bind for a deployment-owned private network |
| OTEL_EXPORTER_OTLP_ENDPOINT | OTLP/gRPC destination used by application processes |
| SYNVEDA_BACKUP_ID | optional explicit immutable logical-backup identifier |
| SYNVEDA_RESTORE_SOURCE_PROJECT | exact source project recorded by the recovery set |
| SYNVEDA_CONFIRM_RESTORE | exact source-project:backup-id:target-project approval |
| SYNVEDA_DATABASE_BACKUP_ROOT | absolute private database-archive root |
| SYNVEDA_RECOVERY_SECRETS_ROOT | separate absolute private recovery-secret root |

The application processes receive DATABASE_URL_FILE,
SYNVEDA_KMS_KEY_FILE, SYNVEDA_KMS_KEY_REF_FILE,
SYNVEDA_OIDC_ISSUERS_FILE, their listen address and the public URL.
General outbound proxy/custom-CA support remains a provider-specific gap;
OIDC now accepts one explicit root CA through the shared runtime loader, and
PostgreSQL supports the mounted verify-full contract. Other provider clients
have no implied custom-CA support; no
provider-specific value enters a domain crate or public DTO.

Object storage and SMTP are not active runtime dependencies in this reference
checkpoint. If enabled later, they must be expressed through provider-neutral
S3-compatible and SMTP settings without changing public or domain contracts.

## Secret files

generate-secrets.sh creates mode-0600 files and refuses overwrite unless the
operator explicitly requests it. It flushes the files, and every directory it
creates, to stable storage before publishing the set and again after. Once a
run succeeds, a power loss cannot keep data that PostgreSQL wrapped under a KEK
that never reached disk. A failed flush exits 73 and removes what the run had
not committed: its stages, the files of an extension not yet committed, and
directories it created whose flush had not succeeded. An extension or
directory flushed earlier in the run stays. A fresh set already renamed into
place also stays, with its durability unconfirmed, and a later `--if-missing`
run accepts it without flushing again, because a flush retried after a
failure proves nothing. Before the project first starts, remove that set and
generate it again. Direct secret environment variables are rejected by the selector.

Bundled mode uses these files under the selected secret directory:

- postgres_owner_password
- synveda_migrator_password
- synveda_gateway_password
- synveda_worker_password
- apalis_owner_password and apalis_runtime_password
- synveda_migrator_database_url
- synveda_gateway_database_url
- synveda_worker_database_url
- keycloak_database_password
- keycloak_admin_username
- keycloak_admin_password
- keycloak_convergence_admin_password
- synveda_kms_key
- synveda_kms_key_ref
- tls_cert and tls_key in reference mode
- demo credentials only when the demo profile is selected

External PostgreSQL uses the same three role-URL and two KMS files plus
`postgres_root_ca`. Its secret directory and issuer document are prepared by
the operator; the bundled generator refuses this mode. The mode-0700 secret
directory is scoped to the exact Compose project and contains the required
mode-0700 `oidc-directory` child. The separately mounted issuer file has a
private parent and may not be nested under that secret directory. Every role
URL must use the asserted DNS host, port and database, exactly one
`sslmode=verify-full`, and exactly
`sslrootcert=/run/secrets/postgres_root_ca`. Client certificates, `hostaddr`,
socket routing and libpq TLS aliases are outside this contract.

The Keycloak entrypoint reads upstream-required values from mounted files,
exports them only to its child, and execs Keycloak without printing them.
Secrets must not appear in Compose YAML, committed .env files, image layers,
logs or environment manifests.

## PostgreSQL ownership and persistent data

One bundled PostgreSQL server may host both products, but isolation is
database- and role-based:

- synveda is owned/migrated through the Synveda bootstrap and migrator roles;
- gateway and worker use separate least-privilege runtime roles;
- keycloak is owned by a dedicated keycloak login;
- Synveda runtime roles cannot connect to the Keycloak database;
- Keycloak has no privilege on Synveda data.

The postgres-data named volume is the bundled persistent database state. The
optional apalis-data volume holds disposable transport state only; the Synveda
operation/outbox rows remain authoritative and this queue volume is not part of
logical recovery. Selecting the native provider is the rollback if the queue is
lost or disabled. The isolated Apalis bootstrap owner remains the queue
cluster's superuser and is mounted only into PostgreSQL and the one-shot
migrator; the long-running Apalis worker receives only its converged runtime
role password and the normal Synveda worker DSN. The
optional prometheus-data volume is disposable operational history, bounded to
72-hour and 1-GB TSDB block-retention thresholds (whichever triggers first).
Those thresholds are not a volume quota because WAL, head-block and compaction
data can use additional space; the volume is not part of product recovery.
Issuer projection, database authority and public realm gates are bounded
operator-owned runtime files, not independent data stores. The Synveda KMS key
is separate recovery material and must be protected with the database backup.

Logical recovery writes two separate operator-owned roots. Each backup ID has
a mode-0700 database-archive directory containing `synveda.dump`,
`keycloak.dump` and `manifest.json`, and a mode-0700 recovery-secret directory
containing `synveda_kms_key`, `synveda_kms_key_ref`,
`keycloak_convergence_admin_password` and its linked `manifest.json`. These
are sensitive persistent operator data, not container volumes or image
contents.

Migration ownership remains separate: Synveda runs migrate; Keycloak owns its
schema lifecycle. Keycloak realm export is not a database backup.

In external-PostgreSQL mode, the provider/operator supplies PostgreSQL 14, 15,
16, 17 or 18 (detected automatically), database `synveda`, `btree_gin` 1.3 and
an admitted `vector` profile for that server in `public`, the declared
database owner, NOLOGIN capability role `synveda_app`, and the least-privilege
migrator, gateway and worker logins with the exact memberships, ownership and
ACL shape required by the role contract. The bounded `database-preflight`
checks the declared endpoint, role contract and TLS settings before migration,
gateway or worker startup. The CA is added to the native TLS trust calculation;
this is hostname-and-chain verification, not exclusive certificate pinning.
The current SQLx native-TLS path is documented for one PEM root certificate
until a larger bundle is live-proven. External backup, restore, reset and
bundled-Keycloak database bootstrap remain refused.

### PostgreSQL compatibility

One application build serves PostgreSQL **14, 15, 16, 17 and 18**
([ADR-0152](adr/adr-0152-postgresql-14-to-18-portable-lineage.md)). Every product
connection reads `server_version_num` and selects the matching static authority
proofs itself; any other major, including 13 and 19, is refused before a
migration or catalogue-shaped query runs, with nothing changed. Operators never
choose a profile, edit SQL or fingerprints, or run a version-specific binary.

| Question | Answer |
| --- | --- |
| Minimum engine | PostgreSQL 14 |
| Recommended for new installations | PostgreSQL 17 (the bundled default, 17.11) or 18 |
| PostgreSQL 14 lifecycle | Upstream end of life is **12 November 2026**. Synveda keeps admitting it after that date; plan a supported-major upgrade. |
| Bundled images | PostgreSQL 17.11 + patched pgvector **0.8.7** (PGDG `0.8.7-1.pgdg12+1`) for Compose, its PITR variant, Helm bundled mode and CNPG |

Each support claim belongs to one evidence tier. A claim in one tier never
implies another, and a release never inherits a later source claim.

| Tier | Current boundary (checked 2027-01-01) |
| --- | --- |
| Source on `main` (changes after v0.4.14) | PostgreSQL 14–18 with vector 0.8.7, legacy profiles until 2027-01-31. Every major passes the exact-role acceptance in hosted CI; the Helm chart's external mode is also exercised on 14 (see the [release record](backlog/OPS-11.md#enterprise-external-postgresql-and-oidc-route-2026-10-22)). |
| Published v0.4.14 (latest) | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.13. Its exact source (`cfe16b42`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/52989578966). Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.13 | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.12. Its exact source (`1d21225b`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/47694248646). Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.12 | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.11. Its exact source (`9223f597`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/45802976818). Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.11 | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.10. Its exact source (`90e89eb6`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/45275077901). Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.10 | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.9. Its exact source (`1887deb6`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/44506455790). Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.9 | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.8. Its exact source (`4f692bda`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/43460987560). Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.8 | Admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles as v0.4.7. Its exact source (`5715df5f`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/41712273987); the PostgreSQL 16 job passed on its second attempt. Its published artifacts were tested only with the release's own PostgreSQL 17 images; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.7 | The first release carrying ADR-0152 and ADR-0153. It admits PostgreSQL 14–18 with vector 0.8.7 and the same dated legacy profiles. Its exact source (`42308fd6`) passed the exact-role acceptance on every major and the Helm external mode on 14 in [hosted CI](https://github.com/synveda/synveda/actions/runs/39930890919). Its published artifacts were tested only with the release's own PostgreSQL 17 image; no published-artifact run on 14, 15, 16 or 18 exists yet. |
| Published v0.4.6 and earlier | **PostgreSQL 17 only**. Their published baseline needs PostgreSQL 17, they have no server-major check, and no other major was qualified for them. v0.4.5 and v0.4.6 admit vector 0.8.2–0.8.6; v0.4.4 and earlier admit 0.8.6 only. None admits 0.8.7. |
| Wire protocol | Any server that speaks the PostgreSQL protocol can open a connection. That is not support: every product connection refuses majors 13 and 19 (19 RC1 shipped 2026-10-15) before a migration or catalogue query runs. |
| Managed providers | None qualified. A matching version or provider name admits nothing; the provider must pass the role, extension, catalogue, TLS and recovery checks below on a live target. |
| Production recovery | Not ready for any major ([readiness](PRODUCTION_READINESS.md)). Bundled backup and PITR exist only for PostgreSQL 17; external backup and restore belong to the database operator and are unqualified below 17. |

Upstream lifecycle, from the [PostgreSQL versioning policy](https://www.postgresql.org/support/versioning/) on 2026-10-22:

| Major | Tested minor | Upstream end of life | Synveda admission |
| --- | --- | --- | --- |
| 13 | 13.23 | 13 November 2025 (ended) | Refused |
| 14 | 14.24 | **12 November 2026** | Admitted; no date-based refusal |
| 15 | 15.19 | 11 November 2027 | Admitted |
| 16 | 16.15 | 9 November 2028 | Admitted |
| 17 | 17.11 | 8 November 2029 | Admitted; bundled default |
| 18 | 18.6 | 14 November 2030 | Admitted |
| 19 | — | Release candidate only | Refused until measured and admitted by a new decision |

Bundled image digests and package versions pin reproducible artifacts.
External PostgreSQL is independently owned and need not use the bundled image,
but it must satisfy the same mandatory runtime authority contract. The finite
extension profiles are keyed by server major and measured on genuine builds
([ADR-0153](adr/adr-0153-default-to-patched-pgvector-0-8-7.md)):

| Extension | Admitted versions by server major | Schema |
| --- | --- | --- |
| `vector` (pgvector) | 14–18: `0.8.7` (patched; default). Legacy exception until 2027-01-31: `0.8.6` on 14–18; `0.8.2`, `0.8.3`, `0.8.4`, `0.8.5` on 17 | `public` |
| `btree_gin` | `1.3` on 14–18 | `public` |
| `plpgsql` | `1.0` on 14–18 | `pg_catalog` |

`vector` 0.8.6 and 0.8.7 install 234 catalogue members on 14–16 and 237 on
17–18, so each range has its own fingerprint; another version or major is
refused until it is measured and admitted. The 0.8.7 catalogue differs from
0.8.6 only by object comments, which the fingerprint does not read.

**pgvector support policy.** CVE-2026-103484
([upstream report](https://github.com/pgvector/pgvector/issues/1036)) lets a
database user who can create an IVFFlat index write out of bounds in the native
library of 0.8.6 and earlier. Production support needs the native 0.8.7
library, or a vendor backport whose provenance you can verify, on every
PostgreSQL server that hosts the Synveda database. The legacy profiles are a
dated exception. They admit external databases that cannot yet update and
retained databases between package replacement and the catalogue update. A
server whose native library is still affected is limited to controlled
evaluation, whatever profile its catalogue matches. Each installation's DBA owns
its remediation; the Synveda maintainers own the profile set and remove the
legacy rows in the first release after 2027-01-31 unless the exception is
renewed in ADR-0153. The fingerprint attests catalogue definitions and the
`$libdir/vector` reference, never the loaded binary. Check the package itself,
for example `dpkg-query -W postgresql-17-pgvector` or your provider's statement.

Tested combinations (PGDG packages on the official Debian 12 server images,
customer-operated topology provisioned by `synveda db setup-sql`):

| Server | Extensions | Membership model | Evidence |
| --- | --- | --- | --- |
| 14.24 | vector 0.8.7, btree_gin 1.3 | role inheritance (no ADMIN-only grants) | `SYNVEDA_DB_TEST_TASK=postgres-14`; Helm external mode with external OIDC on Kind through `STARTER_MATRIX=1 STARTER_CASE=external-external POSTGRES_MAJOR=14 demos/ops-2-helm-install.sh` |
| 15.19 | vector 0.8.7, btree_gin 1.3 | role inheritance (no ADMIN-only grants) | `SYNVEDA_DB_TEST_TASK=postgres-15` |
| 16.15 | vector 0.8.7, btree_gin 1.3 | per-membership options | `SYNVEDA_DB_TEST_TASK=postgres-16` |
| 17.11 | vector 0.8.7, btree_gin 1.3 | per-membership options | `SYNVEDA_DB_TEST_TASK=postgres-17`; bundled `workspace`; legacy vector 0.8.2–0.8.6 through `pgvector-0.8.x`; retained 0.8.6 → 0.8.7 through `pgvector-transition-portable` and `pgvector-transition-published` |
| 18.6 | vector 0.8.7, btree_gin 1.3 | per-membership options | `SYNVEDA_DB_TEST_TASK=postgres-18` |

**Role authority by major.** PostgreSQL 16+ records INHERIT and SET per
membership, so a provider may hold an ADMIN-only management grant declared in
`administrative_memberships`. PostgreSQL 14 and 15 have no such grant: every
member can `SET ROLE` and inheritance follows the member's own INHERIT
attribute, so ADMIN OPTION would confer the protected role's privileges. On
those servers declare no `administrative_memberships`, manage the Synveda roles
from a declared superuser or CREATEROLE administrator (which needs no
membership), and grant `synveda_app` to the gateway and worker without ADMIN
OPTION. A refused provider shape on 14/15 is that shape only; a correctly
provisioned PostgreSQL 14 or 15 server is admitted. Parameter privileges
(`pg_parameter_acl`) are checked on 15+; PostgreSQL 14 has none.

**Schema lineages.** Fresh installations on every major run one portable
baseline. Databases already created by a released PostgreSQL 17 build keep
their published SQLx history and advance through migration `0011`, which
converges them on the same schema. Every later migration, from `0012`, is the
same file on both lineages. Both stamp the same epoch, baseline revision and
head, and both prove the same application catalogue fingerprints. An
application-schema migration never changes the PostgreSQL major: upgrade the
server with its own tooling first (for example `pg_upgrade` or a logical copy
into a new server), then run the normal migration. Physical data directories
are never moved to an older major.

**Customer-operated provisioning.**

1. Render the administrator script from the same role contract the product
   reads: `SYNVEDA_DATABASE_ROLES_FILE=<roles.json> synveda db setup-sql > setup.sql`
   (add `--database <name>` for another database name). Without a native CLI,
   run the product image's `database-setup-sql` command with the same mounted
   `SYNVEDA_DATABASE_ROLES_FILE` and optional `SYNVEDA_DATABASE_EXPECTED_NAME`;
   it connects to no database. The script detects the
   server major, uses the matching membership syntax, refuses an unsupported
   server before any change, converges only the declared roles, database and
   declared peer databases when rerun, and never creates, updates or downgrades
   an existing extension.
2. The DBA runs it as the declared administrator:
   `psql 'service=<provisioning service>' -X -v ON_ERROR_STOP=1 -f setup.sql`,
   then sets the three login passwords with `\password`.
3. The application operator runs the read-only `synveda db preflight`, then
   `synveda db migrate`, then starts gateway and worker. Compose and Helm run
   the same `database-preflight` and `migrate` jobs.

The destructive local `synveda reset --database --force` reads PostgreSQL 17
catalogues and is qualified on 17 and 18 only; on 14–16 it refuses before any
change.

Declared deployment trust roots own the extensions. No extra extensions or
event triggers are admitted. The [shared extension fingerprint](../crates/synveda-store/sql/extension_fingerprint.sql)
binds versions, member identities, routine definitions, operators and support
functions. The [runtime verifier](../crates/synveda-store/src/runtime_role.rs)
also checks exact ownership, grants, role isolation and forced RLS. Provider
administrator/member/grantor identities must be declared accurately; the
ordinary roles must be able to read the required catalogues and cluster
identity through `pg_control_system()` without elevated runtime authority.
Even the deterministic lexical starter needs these extensions because its
schema includes vector types and HNSW indexes.

The finite pgvector profiles are the catalogue contract, not a
universal functional minimum or security floor. The fingerprint verifies
catalogue definitions and native-library references, not the loaded native
binary. Package provenance and evidence for any vendor backport remain necessary.
Each admitted version has its own fingerprint. An equality change alone cannot
admit another version: the version-containing fingerprint would still refuse
it. Catalogue edits, copying a production
fingerprint into the verifier, disabling checks and downgrading a patched
server are not supported installation or recovery steps.

[ADR-0140](adr/adr-0140-finite-pgvector-catalogue-profiles.md) adds explicit
0.8.2, 0.8.3, 0.8.4 and 0.8.5 source compatibility for preinstalled external
databases. [ADR-0153](adr/adr-0153-default-to-patched-pgvector-0-8-7.md) moves
fresh bundled creation, `synveda db setup-sql` and every image or package pin to
0.8.7. Ordinary startup never changes an extension version. Released
v0.4.6 and earlier admit at most 0.8.6, so a database whose catalogue was
updated to 0.8.7 needs v0.4.7 or later.

Provider assessment checked on **2026-10-10**:

| Target | Current admission | Qualification boundary |
| --- | --- | --- |
| Reference Compose and operator-free Kind recipes | Exact versions and authority contract above | Only the artifacts/environments in the [release record](../demos/evidence/ops12-044-controlled-release.json) and [platform reports](../deploy/helm/synveda/PORTABILITY.md#environments-and-evidence); these reports do not certify managed providers. |
| Independently operated PostgreSQL 14–18 | Same exact extension, role, TLS and catalogue requirements for the detected major | The combinations above pass the exact-role acceptance; the existing external-service fixtures have local Kind evidence on 17. A different server build or provider needs its own live proof. |
| Azure Database for PostgreSQL Flexible Server, PostgreSQL 17 with advertised pgvector 0.8.2 | Version eligible under the 0.8.2 source profile; catalogue and authority must still match | No live Azure qualification. [Microsoft's extension table](https://learn.microsoft.com/en-us/azure/postgresql/extensions/concepts-extensions-versions#vector) supplies the advertised version; inspect the selected server before installation. Released v0.4.4 still refuses 0.8.2. Other Azure majors need an admitted vector profile for that major. |
| Other managed PostgreSQL, including AWS RDS or Cloud SQL | No inferred admission from provider name or advertised version | No provider-specific qualification is established here. |

Upstream fixed HNSW vacuum corruption after 0.8.2, with further vacuum/insert
fixes in 0.8.4 ([changelog](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md)).
The 0.8.2 compatibility profile does not include these native fixes. Its
controlled-evaluation admission does not establish production correctness under
concurrent index maintenance; passing bounded regressions cannot erase known
upstream defects. The IVFFlat vulnerability (CVE-2026-103484) affects every
legacy profile's native library; current HNSW use does not establish safety for
other database principals. Use 0.8.7 and the
[retained transition](#retained-pgvector-transition) below.

`synveda db preflight` checks the declared endpoint, verified external TLS,
roles and writable database identity. Its fixed authority error links here
without disclosing private connection facts or identifying an extension mismatch.
The preflight does **not** currently prove the complete extension catalogue.
Clean migration performs that proof before SQLx application DDL; existing-schema
migration and full runtime authority/readiness also require it. A successful
role/target probe must still be followed by normal migration and readiness.

Managed services can also fail on provider-controlled extension owners, extra
extensions, administrator grantors, catalogue/cluster-identity access or
effective maintenance/peer database CONNECT. Service owners must arrange those
prerequisites without granting superuser or `BYPASSRLS` to application roles.
Use the [small-team Azure reuse instructions](../deploy/helm/synveda/examples/README.md#reuse-existing-services-on-azure)
for the existing AKS/external-services or VM/Compose recipes. They provision
no Azure infrastructure and do not change these qualification boundaries.

### Retained pgvector transition

Use this ceremony for a retained database whose native pgvector library is
0.8.6 or earlier. That covers every bundled Compose, Helm or CNPG installation
created by v0.4.6 or earlier, and external servers. It moves the package and
the catalogue to 0.8.7 without changing Synveda's schema. It has two separate
steps: replacing the native package is the security fix, and the catalogue
update is a deliberate DBA action that only adds comments.

1. **Record the starting state.** As any database role:
   `select extversion from pg_catalog.pg_extension where extname = 'vector';`
   (the catalogue) and
   `select default_version from pg_catalog.pg_available_extensions where name = 'vector';`
   (the installed package's control file). Keep the previous release's
   images, chart and CLI available.
2. **Stop writers.** Stop the gateway and worker (Compose services, or scale
   the Helm Deployments to zero). Before continuing, confirm that
   `select count(*) from pg_catalog.pg_stat_activity where usename in (<migrator>, <gateway>, <worker>);`
   returns 0.
3. **Take and verify a joint recovery set.** Back up the database, identity
   provider state and deployment key material together, using the existing
   [backup procedure](#backup-and-restore) or your provider's tooling. Verify
   the copy independently before changing anything. Keep it until step 7
   passes.
4. **Replace the native package and restart PostgreSQL.**
   - Bundled Compose, Helm bundled mode or CNPG: install the release that
     contains ADR-0153. Its PostgreSQL image carries PGDG 0.8.7, and
     recreating the container or pod is the restart.
   - A server you manage: install `postgresql-<major>-pgvector=0.8.7-1.pgdg12+1`
     (or your distribution's verified 0.8.7 build), then restart PostgreSQL. If
     PostgreSQL's main apt repository no longer lists that build, use its
     [archive](https://apt-archive.postgresql.org/). A reload is not enough: a
     running backend keeps the old library mapped until it exits.
   - A managed provider: apply the provider's extension or minor update, and
     get its statement that the native library is 0.8.7 or a verifiable
     backport.

   The catalogue still reads 0.8.6 and its fingerprint is unchanged.
   Ordinary bootstrap and migration leave it unchanged. Both the previous
   release and this one admit the database, so this is the last point where
   the previous release can be restarted against untouched data.
5. **Upgrade the application.** Run this release's `database-preflight` and
   `migrate` jobs (or `synveda db preflight` and `synveda db migrate`), start
   the gateway and worker, and confirm readiness. Any schema migration in the
   new release is independent of pgvector. Once one is applied, the previous
   release refuses the schema and recovery means restoring step 3.
6. **Update the catalogue (DBA).** With writers stopped again, the extension
   owner runs this in every database that has `vector` installed, normally only
   the Synveda database:
   `ALTER EXTENSION vector UPDATE TO '0.8.7';`
   The statement is transactional. If the session is lost, the update rolls
   back and you can repeat it. Then run `synveda db migrate` (a no-op), restart
   the gateway and worker, and confirm readiness, retrieval and audit
   verification. From this point every release without ADR-0153 refuses
   readiness with the extension-catalogue error.
7. **Retire the old recovery set** only after a new recovery set of the
   transitioned installation passes its own independent verification.

| Interrupted at | Database state | Supported recovery |
| --- | --- | --- |
| Before step 4 | Unchanged | Restart the previous release's writers. |
| Step 4 or 5, before any new schema migration | Native 0.8.7, catalogue 0.8.6, schema unchanged | Continue. Or restart the previous release, which admits the 0.8.6 catalogue. Do not reinstall an affected package: downgrading a patched server is unsupported. |
| Step 5, after a new schema migration | Native 0.8.7, catalogue 0.8.6, new schema | Continue with this release, or restore step 3 onto the previous artifacts. |
| During step 6 | The `ALTER EXTENSION` transaction is rolled back | Repeat step 6. |
| After step 6 | Native and catalogue 0.8.7 | Continue with this release. A previous release refuses readiness, so rollback means restoring step 3 onto the previous artifacts. |

A physical backup restores onto the same PostgreSQL major with either package,
and the restored catalogue keeps its recorded version. A logical dump records
`CREATE EXTENSION` without a version, so restoring it into a 0.8.7 server
creates the 0.8.7 catalogue directly. The closed `pgvector-transition-portable`
and `pgvector-transition-published` database tasks exercise this ceremony on
both schema lineages at their current heads.

## OIDC contract

Synveda consumes standard discovery, authorization-code flow with PKCE S256,
JWKS and exact issuer/audience/algorithm validation. The application contains
no Keycloak-specific authorization branch.

Bundled mode provisions realm synveda, public PKCE clients, required claims
and the synveda-admins seed group. That group is used only for first
administrator admission; Synveda grants and Cedar remain authoritative.

The issuer string is identical in discovery, tokens and application
configuration. Proxy network aliases make the browser-visible authority
resolvable inside the Compose network. External mode omits Keycloak and uses
the same issuer document and diagnostic.

## Reverse proxy and TLS

Development is explicitly insecure HTTP on loopback with .test hostnames.
Reference mode requires operator DNS, HTTPS and mounted certificate/key files.
ACME automation is not yet implemented.

The proxy overwrites forwarding headers and strips caller-supplied identity and
distributed-tracing headers. It bounds headers, request bodies and upstream
timeouts. The bundled identity virtual host exposes only the realm discovery,
authorization, token, key, logout, account, login-action and static-resource
paths; administration and management remain private.

## Request admission and tenant usage

One gateway process bounds request frequency and concurrent work in memory
([ADR-0159](adr/adr-0159-single-gateway-admission-and-tenant-usage-budgets.md)).
Login-plane requests and credential failures are charged to the client's
network source before any credential is read. Every catalogued `/v1`
operation is then charged to its verified principal and tenant for its cost
class (`read`, `search`, `session_ingest`, `context_compose`, `mutation`,
`bulk`) and waits a bounded time for principal, tenant and process
concurrency. A refusal is HTTP 429 with the `rate_limited` error body and a
`Retry-After` of 1 to 60 seconds. These counters reset when the gateway
restarts and are not shared between gateways; keep one gateway replica.

| Setting | Meaning |
| --- | --- |
| SYNVEDA_ADMISSION_MODE | `enforce` (default) refuses over-budget work; `observe` admits it and only counts what would have been refused, including durable budgets. Use `observe` as the incident rollback; it keeps all usage and audit evidence. |
| SYNVEDA_ADMISSION_LIMITS / _FILE | optional JSON of at most 16 KiB replacing any default: `classes.<class>.{principal,tenant}_{per_minute,burst}`, `principal_in_flight`, `tenant_in_flight`, `process_in_flight`, `max_wait_ms`, `max_waiting`; `sources.{per_source,unattributed}_{per_minute,burst}`, `sources.login_in_flight`; `identities.{principals,tenants,sources}`; `tenant_daily.{session_event_bytes,context_runs}`. Unknown keys, out-of-range values and `principal ≤ tenant < process` violations stop the gateway at start. |
| SYNVEDA_TRUSTED_PROXIES / _FILE | comma- or space-separated addresses or CIDR networks, at most 64, whose `X-Forwarded-For` names the client. Unset trusts loopback, private and link-local peers, so a proxy or ingress that forwards the client address attributes public and private clients alike; an empty value trusts none. A client that reaches the gateway directly from a trusted network can write any source into the header and spread its login attempts across many source budgets. Name only the proxies' own networks when such clients exist, behind a proxy that appends to a client-written header, or behind several private proxies. |

Canonical Compose passes `SYNVEDA_ADMISSION_MODE` through from its
environment (default `enforce`) and otherwise uses the product defaults.
Its bundled proxy removes client-written forwarding headers and forwards the
address it received the connection from, so each client has its own source
budget. Where Docker's port publishing replaces that address, as it does for
requests from the host under Docker Desktop (they arrive as the edge network's
gateway), those clients share one source budget. Helm maps all three settings
to `gateway.admission`.

The provisional per-gateway defaults were chosen for the reference pool of
eight connections (`SYNVEDA_DB_MAX_CONNECTIONS`) and measured with a flood of
Session appends and ContextRuns, whose tenant limits together (4 + 3) stay
below it. Concurrency is bounded per class, not across classes: one tenant
may run 28 requests at once over all six classes and the process 59, so a
tenant that mixes classes can still occupy every connection. When raising
limits or shrinking the pool, keep the summed tenant concurrency of the
classes a tenant uses together below the pool size. Principal rates admit at
least twice the peak of the product's own reference workloads: the Helm
starter's four agents sharing one token (at most about 460 ContextRuns per
minute), the evaluation's back-to-back capture batches, which are
`mutation` requests, and the starter owner's four audit chain checks in
about two seconds, which are `bulk` requests.

| Class | Principal rate/min (burst) | Tenant rate/min (burst) | In flight: principal / tenant / process | Max wait |
| --- | --- | --- | --- | --- |
| read | 1,200 (120) | 6,000 (600) | 8 / 12 / 24 | 2 s |
| search | 300 (30) | 1,200 (120) | 2 / 3 / 6 | 2 s |
| session_ingest | 1,800 (180) | 9,000 (900) | 3 / 4 / 12 | 2 s |
| context_compose | 960 (96) | 1,200 (120) | 2 / 3 / 6 | 3 s |
| mutation | 600 (60) | 3,000 (300) | 3 / 4 / 8 | 2 s |
| bulk | 12 (8) | 60 (16) | 1 / 2 / 3 | 1 s |

Each network source may make 300 login-plane requests or failed credential
attempts per minute with a burst of 60; requests that cannot be attributed
share 1,200 per minute with a burst of 200; 16 login-plane requests run at
once. The gateway remembers at most 16,384 principals, 4,096 tenants and
16,384 sources.

Durable tenant usage is charged in PostgreSQL in the transaction that
accepts the work and survives restarts: stored Session event payload bytes
and created ContextRuns per UTC day, with deployment ceilings of 1 GiB and
100,000 per tenant. A tenant `owner` or `administrator` reads usage with
`GET /v1/usage` and may narrow a ceiling with an expiring, audited
`PUT /v1/usage/budgets/{meter}` (zero pauses the meter), cleared by
`DELETE`. Overrides cannot raise a ceiling; raising one is a gateway
setting change.

Metrics: `synveda_admission_decisions_total{stage,class,outcome}`,
`synveda_admission_wait_seconds{class}`, `synveda_admission_in_flight{class}`,
`synveda_admission_capacity{class}`, `synveda_admission_identities{table}`,
`synveda_admission_enforced` and
`synveda_tenant_usage_charges_total{meter,outcome}`. None carries a tenant,
principal, address or token label.

Database pressure and indexing freshness have three unlabelled or
closed-label signals: `synveda_db_pool_acquire_seconds` (pooled connection
checkout plus `BEGIN` for every tenant transaction, in gateway and worker),
`synveda_db_pool_connections{state}` (`idle`, `in_use` and `limit` for the
gateway pool, read at scrape time) and `synveda_knowledge_index_lag_seconds`
(worker, from a Knowledge revision's commit to its vector's commit). The
[capacity envelope](CAPACITY.md) reports them under load.

## Worker and operations

Gateway and worker are separate long-running processes with distinct database
credentials, readiness and shutdown bounds. Existing capture and maintenance
work owned by the worker must not move back into the gateway.

Capture retries are scheduled in PostgreSQL, not in a worker or broker
([ADR-0158](adr/adr-0158-durable-capture-backoff-and-provider-slots.md)). A
retryable provider failure stores a database-time `next_attempt_at`; every
other failure closes the batch with a stable code and terminal reason. Each
worker reserves one installation-wide provider slot inside the transaction
that commits its claim, so `SYNVEDA_CAPTURE_PROVIDER_CONCURRENCY` (Helm
`worker.capture.providerConcurrency`) bounds external calls across the combined
and Capture-only processes. Every process sharing an extractor endpoint must
use the same retry and capacity settings: `SYNVEDA_CAPTURE_RETRY_BASE_SECS`,
`SYNVEDA_CAPTURE_RETRY_MAX_DELAY_SECS`, `SYNVEDA_CAPTURE_RETRY_MAX_AGE_SECS` and
`SYNVEDA_EXTRACTOR_TIMEOUT_SECS`. Absent settings take provisional defaults
(30 s, 1800 s, 7200 s, 45 s and three slots); out-of-range or unordered values
stop the worker at start. The canonical Compose worker uses the network-free
deterministic extractor and so reserves no provider slot.

The experimental Apalis 0.7.4 canary implements only non-executing
`skill_validation@1`. The operation, attempt and outbox rows are tenant-bound
under forced RLS and the operation/outbox commit is transactional. The queue
payload is exactly the untrusted tenant routing hint, Synveda operation ID and
operation version; the worker re-resolves and re-authorises the immutable
tenant/Skill association in a tenant transaction before writing through the
normal executor. Stale acknowledged delivery is resubmitted after a bounded
timeout, while operation leases and result linkage fence duplicate effects.
The default PostgreSQL execution path remains the rollback. Apalis task IDs,
status vocabulary and SQL types stay in the leaf adapter and do not enter core
crates or the public API.
The exact stable crates are `apalis` 0.7.4 (MIT OR Apache-2.0) and
`apalis-sql` 0.7.4 (MIT). They declare no crate MSRV; Synveda validates them
under its pinned Rust 1.96 toolchain and Cargo Deny policy.

Temporal has no executable consumer and is not part of this deployment.

The customer-safe `/console/operations` route is an application view, not an
infrastructure or identity-administration surface. For the selected project it
makes four independent, bounded calls through the generated public API: recent
durable operations, Sessions, context runs and Capture batches. Each call
retains its own PDP/RLS, loading, empty and failure semantics. The view renders
only safe lifecycle fields, progress and content-free error codes, omits
separately protected candidate counts and queue-provider identifiers, labels
its snapshot as potentially stale and states that dependency/worker heartbeat,
latency/token, Knowledge/index, Skill/MCP, backup and provider-health aggregates
are not available rather than inferring them from probes or policy-filtered
rows.

## Telemetry

Application processes emit traces through OTLP to the private Collector. The
Collector applies memory limiting and batching. Discard mode terminates traces
at a no-op exporter. External mode sends traces over TLS to one validated
DNS-authority endpoint using the Collector image's public CA trust and a
bounded in-memory queue/retry window. It does not yet support a private CA,
mTLS or an authentication header, and Collector readiness does not prove that
the remote backend received a trace. With the optional observability profile,
the Collector
also scrapes the private gateway and worker metrics endpoints and exposes one
private fan-in target to Prometheus. Smoke requires gateway authority ready,
worker ready and a fresh worker heartbeat from samples newer than the smoke
start. Prometheus applies 72-hour and 1-GB TSDB block-retention thresholds,
whichever triggers first, and exposes only a loopback operator UI. This is a
block-retention policy, not a disk quota.

The external exporter carries traces only; local application metrics are not
forwarded. The local backend is infrastructure visibility, not the tenant-safe
Operations product. No prompt, message, Knowledge body, credential or unbounded
tenant/user label may enter telemetry.

## Backup and restore

The bundled-provider reference implements one operator-invoked logical
recovery path. `compose-backup` verifies the running graph, pauses the gateway,
worker and Keycloak writers, then uses the PostgreSQL 17 tools paired with the
server to create custom-format archives of the `synveda` and `keycloak`
databases. Synveda is dumped through the bounded cluster-owner recovery
identity because forced RLS prevents an ordinary runtime role from producing a
complete archive; Keycloak is dumped through its dedicated database owner.
The writers are resumed and rechecked before success is reported.

The database pair and separately stored KMS key, KMS reference and surviving
Keycloak convergence credential are SHA-256 linked and never overwritten.
`compose-restore-smoke` requires an exact
`source-project:backup-id:fresh-target-project` confirmation. It verifies the
pair, restores it into a new private PostgreSQL volume and network, reconverges
the database authorities, then verifies the restored tenant and complete audit
chain through the ordinary gateway database role before normal tenant
convergence can create product state. It opens the current tenant data key with
the recovered KMS key, proves that a synthetic wrong key receives the exact
authenticated-decryption refusal, converges the normal identity/application
graph and runs browser acceptance. The target is left private and running for
inspection.

This is a planned-interruption, same-PostgreSQL-17 logical recovery check. The
restore smoke deliberately requires the exact PostgreSQL image reference
recorded by backup; it is not a general archive-compatibility promise. The
two database dumps are not one cross-database transaction, so application
writers are paused; independently connected writers are outside that pause.
Logical archives and recovery secrets are sensitive and are not encrypted by
this tool. Their hashes detect accidental change but are not signatures or an
authenticated manifest. The check opens the restored tenant data key; it does
not claim that Knowledge bodies are application-encrypted.

WAL archive/PITR, S3-compatible transfer, scheduling, retention, off-host
custody, recurring drills and owned RPO/RTO remain open production work. A
same-host copy is recovery-validation evidence, not disaster recovery.
The experimental Apalis profile is refused for backup and restore: these
commands protect authoritative product and identity data, not disposable queue
transport state.

## Lifecycle commands

Implemented:

    make compose-config
    make compose-secrets
    make compose-issuer
    make compose-hosts-plan
    make compose-hosts-install
    make compose-resolver-check
    make compose-up
    make compose-browser-acceptance
    make compose-acceptance
    make compose-backup
    make compose-restore-smoke
    make compose-upgrade-smoke
    make compose-smoke
    make compose-restart-gateway
    make compose-down
    make compose-reset

compose-acceptance requires a fresh suffixed bundled project and the exact
demo/browser profiles, optionally plus Apalis. Under one lock and deadline it
performs real browser login and a public-API product walkthrough. Development
uses four principals for staged ingestion-retry Capture, review, permitted
apply, Skill approval/binding, Context and restricted-viewer refusal;
reference HTTPS retains the two-principal team fixture. The active receipt
is rechecked against live rows before and after the fixed product/provider
restart matrix and the full
smoke after every restart. The normal matrix has six services; selecting Apalis
adds its worker as a seventh restart while its queue remains running.
The gate repeats browser login and verifies the existing receipt against live
product rows. It leaves the successful stack running. Identity admission,
Capture and the demo rows are restart-state witnesses. With the same profiles
selected, compose-down removes the disposable browser credential-and-receipt
volume after exact ownership checks while retaining product data; confirmed
compose-reset also removes it and any selected Apalis transport volume.
Reset retains the project's secrets, issuer document and KMS key. Paired
logical backup/isolated restore are implemented for bundled PostgreSQL and
bundled Keycloak. External PostgreSQL plus external OIDC can start the same
product graph; its deterministic wiring tests do not constitute a live
provider result. External-provider recovery and upgrade smoke remain open.
Live targets must report an unavailable prerequisite distinctly from a passing
test.

A release-to-release upgrade of the loopback evaluation is
`./synveda-compose upgrade <backup-id>`, run from the target bundle; the
[upgrade guide](UPGRADING.md) owns its phases, compatibility table and
recovery directions.

compose-upgrade-smoke is the bounded reference-mode application-image check.
It requires an existing suffixed bundled project, the exact demo/browser
profiles and distinct digest-addressed starting and candidate product images.
The candidate first verifies the epoch, exact embedded SQLx prefix and matching
migrator authority in one read-only repeatable-read transaction. A prior
v0.4.3 head may be reported as upgradeable, but this same-schema smoke requires
the current head before its candidate image can serve. The lifecycle
then image-transitions only gateway and worker through candidate, starting
rollback and final candidate checkpoints, while rerunning the disposable
browser-acceptance service. Each checkpoint proves exact image reference
and image ID, public smoke, Keycloak browser login and the existing product
receipt. Ordinary failure restores the last fully verified image when that can
be proved; uncertain mutation retains the project lock. This does not migrate
schema or providers and is not general N-1, downgrade or zero-downtime
evidence.

## Security and network boundary

Services use explicit networks, non-root users where upstream images permit,
read-only roots where compatible, dropped capabilities, no-new-privileges,
PID/resource bounds and Tini/Compose init handling. No service is privileged,
and no service mounts the Docker socket. Application runtime services never
receive owner database credentials; only the database server and bounded
bootstrap/recovery jobs may receive them.

Internal networks isolate application, Synveda data, Keycloak data, identity
management and telemetry. Explicit egress networks exist only for components
that require discovery/export access.

## Supported modes and limits

The completed and live-validated target is intended for local development,
demonstrations and a controlled single-host evaluation. The current
implementation remains validation-pending and does not establish:

- high availability or tolerance of host loss;
- zero-downtime upgrades;
- production SaaS readiness;
- multi-region operation;
- enterprise compliance certification;
- complete disaster recovery.

The portable Helm increment maps the same image commands to Deployments/Jobs,
file-mounted existing Secrets, ClusterIP/optional HTTPS Ingress, non-root
security contexts, verified external PostgreSQL, optional CNPG and external
OIDC with a private CA. It retains the existing optional TEI and OTLP settings.
The chart's opt-in NetworkPolicies still need live qualification on an
enforcing CNI. ADR-0122 adds an opt-in source CNPG/Barman Cloud reference to
an operator-owned ObjectStore and scheduled physical backup; it has no live
PITR or joint custody evidence. Compose and external PostgreSQL still require
their own continuous backup paths. Multi-replica prerequisites,
disruption budgets, topology spread, OpenShift assigned-UID qualification,
offline/private-registry distribution, proxy/OTLP private-CA support, KMS and
FIPS requirements remain explicit promotion gaps.
