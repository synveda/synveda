# Run with Docker

This guide runs the released Docker bundle on one machine: a local evaluation on
`localhost`, or an HTTPS deployment that can use your own PostgreSQL and identity
provider.

<!-- installation-version: 0.4.14; publication: unreleased -->
The current release is v0.4.13, an evaluation release.

## Download and verify

Use the download commands in [Try it locally](../../README.md#try-it-locally). They
check that this repository's release workflow built the bundle from the release's
commit, then check its SHA-256 before unpacking it. For another version, take both
the version and the commit from its release notes.

## Requirements

- Linux on AMD64 or ARM64. See the
  [platform limits](../../docs/PRODUCTION_READINESS.md) for macOS, Docker Desktop
  and WSL2.
- Docker Engine 28+ and Compose 2.33.1+, run from an ordinary account through the
  local Docker socket. Allow at least 6 GiB of memory.
- `curl`, `tar` and a SHA-256 tool.
- The [GitHub CLI](https://cli.github.com/) 2.68 or later, to verify the download. The
  Ubuntu and Debian packages are older.
- A folder path without spaces or shell characters.

You do not need Git, Rust, Node, a cloud account or a model API key. The console
uses plain HTTP and listens on `127.0.0.1` only. Do not forward that port to an
untrusted network; for remote users, set up
[HTTPS](#use-existing-infrastructure).

## Start

Check `evaluation.json` in the bundle first. Synveda refuses changes to these values
after the first start.

| Key | Default | Change it when |
| --- | --- | --- |
| `port` | `8080` | Another program uses that port. |
| `subnet` | `10.231.60.0/24` | It overlaps your network, a VPN or another Docker network. |
| `demoAccounts` | `true` | You want only accounts you create yourself. `false` also means no sample. |

```sh
./synveda-compose up
```

The first start downloads images and can take several minutes. It returns when
every service is healthy, and prints the console URL. Do not
set `SYNVEDA_*` development variables.

## First workspace and sample

You can load a fictional sample, create your own workspace through **Getting
started** in the console, or do both. If nobody has chosen a review profile yet, the
sample chooses **Team** for the whole organisation, so one other administrator must
approve each settings change.

```sh
./synveda-compose sample
```

The sample creates **Northstar Delivery → Ingestion API** with one session, a
proposed learning about retries and a proposed Skill. It approves nothing and is
safe to run again. It ends with `Fictional Northstar sample: learning_pending`.

### Review the sample

1. Run `./synveda-compose credential author` for the password of
   `synveda-demo-admin`, in an interactive terminal, and sign in at <http://localhost:8080/console/>. The
   passwords are generated for this installation.
2. Open **New Learnings** and the retry finding. Its banner says it is waiting for
   review. Note the change ID there.
3. Run `./synveda-compose credential reviewer`. In a **private browser window**,
   sign in as `synveda-demo-member` and open
   `http://localhost:8080/console/advanced/reviews/CHANGE_ID`, with your own port if
   you changed it. This account cannot
   open the **Reviews** list, but the page itself works.
4. Read the change, then select **Approve** and **Apply approved change**. The
   learning is now knowledge.
5. Back in the first window, open **Context**, keep the sample session selected,
   ask how ingestion retries should behave, and select **Request context**.

The answer includes the learning you approved and the reason it was selected. Two
notices are normal here. *Degraded retrieval: embedder* means the bundle uses
full-text search only. *Redacted trace* means the sample's settings keep reasons
and links, but not the text.

Use one private window per account. Signing out of Synveda does not sign you out of
the identity provider.

### Approve the sample Skill

The Skill needs a reviewer and a second administrator, and neither can be its
author.

1. As `synveda-demo-admin`, note the **install Skill** change ID in
   **Advanced → Reviews**.
2. Open that review as `synveda-demo-member` and approve it.
3. Approve it again as `synveda-demo-approver`
   (`./synveda-compose credential approver`), and select **Apply approved change**.
4. As `synveda-demo-admin`, open the Skill under **Skills** and select **Bind and
   follow current** for the project. This is a second change; approve and apply it
   the same way.

**Skills** then lists the version as available to sessions in the project.

### Pending sample Configuration

The sample needs the Team review profile. If your organisation already chose
Enterprise, the sample's settings wait for review, and `sample` stops with
`compose-product: product-demo failed`.

Under Enterprise, two administrators other than the author must approve, and another
administrator must apply. The `reviewer` and `approver` accounts can approve. To
apply, invite one more person and make them a workspace administrator through
[People](../../docs/INSTALL.md#people-and-scopes). Do not use the sample's `viewer`
account for this; leave its access as it is.

1. Open **Northstar Delivery** in the console, then **Advanced → Reviews**, and find
   the pending **create runtime configuration** change.
2. Have both accounts approve it and the new administrator apply it.
3. Run `./synveda-compose sample` again. If it stops once more, review the second
   change, which binds the settings, in the same way.

### Without demo accounts

With `demoAccounts: false` there is no sample. An identity administrator creates
the accounts and puts the first administrator in the `synveda-admins` group. For
real identities, [use your own provider](#use-existing-infrastructure).

## State and ordinary lifecycle

This section and the next two are for the local evaluation. An HTTPS deployment has
[different commands](#use-existing-infrastructure).

```sh
./synveda-compose status
./synveda-compose logs
./synveda-compose stop
./synveda-compose restart
./synveda-compose down
./synveda-compose up
```

`restart` restarts only the gateway and worker. `down` removes the containers and keeps
your data and keys.

There is one installation per Docker host. The launcher always uses the Compose
project `synveda-evaluation`, so another directory, port or `SYNVEDA_HOME` does not
give you a second one.

- Private files are in `~/.synveda/state/synveda-evaluation`: database credentials,
  identity provider settings and **encryption keys**.
- The PostgreSQL volume holds the Synveda and Keycloak databases.

Never delete the keys while you keep the data. The launcher refuses to start if
keys are missing beside existing data.

Only one command that changes the installation runs at a time; a second exits with
75. If the launcher was killed, check that its containers have stopped, then remove
`state/.evaluation-operation`.

## Backup and restore

```sh
./synveda-compose backup before-update
```

This stops the services briefly, dumps both databases, checks them against the keys
and starts the services again. Keep the whole `state/backups/before-update`
directory together, and copy it somewhere safe. It is not encrypted, and it
contains the keys. An incomplete backup is kept for diagnosis but cannot be
restored. Encrypted off-host backups are
[in the source](README.md#encrypted-off-host-pitr-recovery), but no release ships the
PostgreSQL image they need yet.

You can restore only into an installation with no database volume, using the same
bundle, `evaluation.json`, state and port:

```sh
SYNVEDA_CONFIRM_RESTORE=restore:synveda-evaluation:before-update \
  ./synveda-compose restore before-update
```

On a new host, first copy the backup to the same path under the state directory. To
restore over the current installation, [reset it](#remove) first. Afterwards, sign
in and check your workspace.

## Update and removal

### Upgrade

Follow the
[upgrade guide](../../docs/UPGRADING.md#installed-host-docker-evaluation-bundle). It
lists the supported pairs, the command and how to recover from each step. Copy your
`evaluation.json` values into the new bundle, keep the old bundle, and never run the
new bundle's `up` while the old gateway or worker is running.

The `upgrade` command is only for the local evaluation. Do not run it on an HTTPS
deployment: no upgrade of one has been tested yet.

To go back to an older version, restore the backup. Database migrations are not
reversed.

### Remove

`./synveda-compose down` and deleting the bundle directory leave your data and keys
in place. To **delete the database**, including the Keycloak accounts:

```sh
SYNVEDA_CONFIRM_RESET=delete:synveda-evaluation:postgres-data \
  ./synveda-compose reset
```

The keys and backups remain. The sample keeps a receipt in its own volume, which
you can remove separately.

## Use existing infrastructure

For HTTPS on your own domain, or to use your own PostgreSQL or identity provider,
select the reference runtime. It also needs Node 22+ and OpenSSL on the host, DNS
names, and trusted TLS certificates.

```sh
export SYNVEDA_COMPOSE_RUNTIME=reference
export SYNVEDA_APP_HOST=app.example.com
export SYNVEDA_AUTH_HOST=auth.example.com
./synveda-compose secrets
./synveda-compose issuer
```

Set `SYNVEDA_COMPOSE_RUNTIME=reference` in every shell you use for this deployment.
Without it, the launcher starts a separate local evaluation. Of the commands above,
only `up`, `down`, `backup` and `reset` exist here. `backup` takes its name from
`SYNVEDA_BACKUP_ID` and needs both bundled PostgreSQL and the bundled identity
provider. `reset` needs bundled PostgreSQL, and prints the confirmation it wants. To
restore, see [backup and restore](README.md#logical-backup-and-isolated-restore).

Install your certificate files before `up`. The source guide has the details for
[HTTPS](README.md#reference-https),
[external PostgreSQL](README.md#external-postgresql) and
[external OIDC](README.md#external-oidc). Where it says `make compose-ACTION`, run
`./synveda-compose ACTION` instead.

With external PostgreSQL, skip `secrets`; with an external identity provider, skip
`issuer`. Each refuses to run, and you supply the files it would create.

| PostgreSQL | Identity | What you provide |
|---|---|---|
| bundled | bundled | Nothing. Synveda and Keycloak share the bundled server, with separate owners. |
| external | external | The Synveda database and the identity provider. |
| external | bundled | The Synveda database **and a separate Keycloak database**. |
| bundled | external | The identity provider. |

Never give Synveda a PostgreSQL superuser or an identity administrator's
credentials. The [service contract](../helm/synveda/CONFIGURATION.md) lists the
roles, certificates and OIDC settings. Not every OIDC provider has been tested.

## Troubleshooting

- **The port is already in use.** Before the first start, change `port` in
  `evaluation.json`. After it, free the port, then run `down` and `up`.
- **The network overlaps.** Choose an unused private `/24` before the first start.
- **The identity provider is unreachable, or the issuer is wrong.** Check the
  address that `up` printed. Do not turn off issuer or audience checks.
- **Private files are missing or have unsafe permissions.** Restore the original
  files. Do not generate new credentials beside existing data.
- **The gateway and worker both stay not ready.** The gateway log may name a policy
  pack that does not compile. See
  [how to repair it](../../docs/REFERENCE.md#a-409-about-tenant-policy).
- **The disk is full.** Free some space, keep the volume and keys, and run `up`
  again.
- **A backup or restore was interrupted.** Keep its files and check `status` and
  `logs`. Do not reset data you need.
- **Keycloak realm convergence is unhealthy, or `up` ends with
  `timeout waiting for dependencies`.** Look at that container's log. It retries
  with growing delays of up to five minutes. Once the log says
  `Keycloak realm convergence passed`, run your command again. If it keeps failing,
  the log names the step: a step ending in `-read` is a Keycloak request that
  failed or timed out, and most others are a refused check. Fix the cause, run
  `stop`, then `up` or the same `upgrade` command. v0.4.9 and earlier do not retry.
  See the upgrade guide's
  [known limitations](../../docs/UPGRADING.md#known-limitations).

[Production readiness](../../docs/PRODUCTION_READINESS.md) ·
[Build from source](../../docs/DEVELOPMENT.md#running-your-changes)
