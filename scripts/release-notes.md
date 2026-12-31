Synveda gives AI coding agents a shared project memory that people review. This is an evaluation
release: use it to try Synveda, not to run something you depend on.

## What's new

- **Search reads your question as plain words.** Flags, quotes and dashes no longer change what a
  query means. Asking "What caused the crash loop with --db-timeout?" used to exclude results about
  that flag and usually found nothing. `OR`, `"exact phrase"` and `-word` have no special meaning now.
- **The console marks sessions that have gone quiet.** A session with no event for a day shows as quiet
  instead of running. It stays open until someone ends it. If you can write to it, use **End this run**.
  Ending is final: a task that resumes later has its new events refused.
- **Generated passwords survive a power cut.** The Docker launcher now flushes the passwords and keys it
  generates to disk before it starts any service. Before, a crash just after setup could leave a file
  empty or missing.
- **The server restarts after an encryption key change.** Before, it refused to start after
  `synveda kms rewrap`, with "audit idempotency witness is inconsistent".
- **Security update.** `serde_json` is upgraded to fix RUSTSEC-2026-0649 and RUSTSEC-2026-0650.

Encrypted off-host backups still run only from source and are not in this release's images or bundle. If
you use them, read the
[backup guide](https://github.com/{{repository}}/blob/{{source}}/deploy/compose/README.md#encrypted-off-host-pitr-recovery)
before you update: its older records need a manual step.

## Upgrade

You can upgrade only from v0.4.13. Follow the
[upgrade guide](https://github.com/{{repository}}/blob/{{source}}/docs/UPGRADING.md) and plan for up to 30
minutes of downtime. Earlier upgrades took under 7 minutes, but only on small databases; larger ones are
not measured. No database migration runs.

The Docker upgrade command makes a backup before it changes anything. To go back, restore that backup with
the v0.4.13 bundle, so keep both; anything written since is lost. We have not yet tested this upgrade with
the published bundles, and Kubernetes upgrades are not yet qualified.

## Install the client

On macOS or Linux, you need the [GitHub CLI](https://cli.github.com) 2.68 or later. Linux also needs glibc
2.39 or later, such as Ubuntu 24.04 or Debian 13.

```sh
curl -fsSL https://raw.githubusercontent.com/{{repository}}/{{source}}/scripts/install.sh |
  SYNVEDA_VERSION={{tag}} SYNVEDA_SOURCE_SHA={{source}} sh
```

On Windows, in PowerShell:

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/{{repository}}/{{source}}/scripts/install.ps1 -OutFile synveda-install.ps1
& ./synveda-install.ps1 -Version {{version}} -SourceSha {{source}}
```

Then [connect your agent](https://github.com/{{repository}}/blob/{{source}}/docs/AGENT_SETUP.md).

## Install a server

- **Docker:** follow [Try it locally](https://github.com/{{repository}}/blob/{{source}}/README.md#try-it-locally).
  In its download command, change the first two lines to `V={{version}}` and `SOURCE_SHA={{source}}`. As
  written, they install the previous release.
- **Kubernetes:** follow the
  [Kubernetes guide](https://github.com/{{repository}}/blob/{{source}}/deploy/helm/synveda/README.md). In its
  download command, set `RELEASE_VERSION={{version}}` and `SOURCE_SHA={{source}}`.

## Verify what you download

`SHA256SUMS` has a checksum for each download, and `SHA256SUMS.sigstore.json` lets you check that this
repository's release workflow produced that list. The Docker steps above show both commands.

Images are on Docker Hub (`docker.io/{{namespace}}/product:{{version}}`) and GHCR
(`ghcr.io/synveda/product:{{version}}`), with provenance and SBOM attestations. Source commit:
`{{source}}`.

## Known limits

- One gateway and one worker, with no high availability.
- Binaries are not signed or notarized for macOS or Windows.
- The server is tested on Linux AMD64 and ARM64. macOS, Docker Desktop, WSL2 and OpenShift are not. The
  attached reports cover automated checks; Docker reference live clean-host acceptance is tracked separately.
- Three planned trials, where an engineer new to Synveda sets it up from the guides alone, have not happened
  yet. The first sign-in on a shared HTTPS server and agents working with live models still need acceptance
  testing.

[Production readiness](https://github.com/{{repository}}/blob/{{source}}/docs/PRODUCTION_READINESS.md) lists
the known gaps.
