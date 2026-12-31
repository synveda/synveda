# ADR-0167: The npm package installs and runs the released native client

- **Status**: Accepted
- **Date**: 2026-12-31
- **Feature(s)**: Consumer installation and harness setup
- **Deciders**: sujitn (asked for npm installation on 2026-12-31; merging this record accepts the design)

## Context

The client installs through `install.sh` or `install.ps1` (ADR-0155). On macOS and Linux that
needs the GitHub CLI to verify the publisher, which many developers do not have, and piping a
script to a shell puts some people off. Developers who use coding agents usually have Node and
expect `npm install -g`.

ADR-0155 rejected npm packages because hooks still need the native CLI, so a package that held only
the adapters would add a channel without removing the CLI install. A package that delivers the CLI
itself was not considered.

The client is more than a binary. `synveda adapter install` and the hooks use the plugins and the
private Node runtime under `$SYNVEDA_HOME/client/current`, and each platform's archive is 40–56 MB.

## Decision

1. **Name and contents.** npm publishes `@synveda/cli` with one command, `synveda`. The package holds
   a small launcher, `install.sh` and the release's `SHA256SUMS`. The launcher and `install.sh` come
   from the commit the package is built at: the release tag when publishing, the checked-out branch in
   a rehearsal. Its version is the client version, and its manifest names the source commit. It has no
   dependencies.
2. **First use installs.** The package has no install script, because npm users often disable them.
   With no client under `$SYNVEDA_HOME`, the launcher runs the bundled installer and then the native
   CLI. When the installed client is another version or commit, a command run in a terminal switches to
   the package's. Anything else keeps the installed client and says so, because agent hooks call
   `synveda` with a deadline too short for a download. Progress goes to standard error, so commands
   that print JSON stay readable by programs.
3. **Trust.** `install.sh` accepts `SYNVEDA_CHECKSUMS_FILE`, an inventory its caller has already
   verified, and then does not download one or need the GitHub CLI. The archive must still match it. The
   package's release workflow verifies the inventory's attestation for the tag and commit before it
   packs the file, and npm's provenance names that workflow run. A caller who also sets
   `SYNVEDA_SOURCE_SHA` still gets the full publisher check.
4. **Publishing.** `cli-npm-release.yml` runs by hand at a release tag, after the GitHub release is
   public. It installs and runs the package on all four native runners, then publishes those bytes
   through npm trusted publishing from the protected `release` environment. No npm token is stored.
   From any other ref it is a rehearsal and publishes nothing. Prereleases go to the `next` tag.
5. **Windows stays on `install.ps1`.** Its installer also sets private file access, the user `Path` and
   the `SYNVEDA_CLI` value that hooks need.

This amends ADR-0155's first option. Both existing installers keep working and stay the way to
install without Node.

## Options considered

1. **A launcher that installs the released client** — selected. One installer and one set of tested
   archives serve both channels.
2. **One npm package per platform holding the client** — works offline after `npm install`, but copies
   about 200 MB into the registry for each release, and hooks would point into npm's directory, which
   moves with the Node version manager.
3. **Only the CLI binary on npm** — small, but `synveda adapter install` would fail without the plugins
   and runtime.
4. **Download in a `postinstall` script** — fails silently where install scripts are disabled.
5. **Publish from the product release workflow** — a registry failure would then block or half-finish
   the product release.

## Consequences

- Positive: `npm install -g @synveda/cli` works without the GitHub CLI, and npm handles updates.
- Negative / accepted trade-offs: the first command needs the network and downloads the client; the
  maintainer runs one more workflow for each release; trust rests on npm's account and provenance
  instead of a local attestation check. Running an older package in a terminal replaces a newer client
  in the same `$SYNVEDA_HOME`.
- Reversal trigger: npm stops offering trusted publishing to this repository, or most npm users
  install where GitHub downloads are blocked.

## Compliance notes

No effect on tenancy, policy enforcement or audit. The launcher reads no credential and passes the
user's environment to the same native CLI.
