<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/synveda-lockup-dark.svg">
  <img src="assets/brand/synveda-lockup.svg" alt="Synveda" width="244" height="56">
</picture>

[![Latest release](https://img.shields.io/github/v/release/synveda/synveda)](https://github.com/synveda/synveda/releases/latest)
[![Licence: Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

Synveda gives AI coding agents a shared project memory that people review.

It records agent sessions, proposes what was learned from them, and puts the
learnings you approve into the context of later sessions. It works with Claude
Code, Codex CLI and GitHub Copilot CLI, and you host it yourself on PostgreSQL.

![A proposed learning waiting for review in the Synveda console](assets/product/review-learning.png)

*A proposed learning in the console, with fictional sample data.*

## Why

Your agent spends twenty minutes finding out that a retried request must reuse
its original `Idempotency-Key`. Tomorrow's session, or a teammate's agent, starts
without knowing that. You can paste notes into a prompt file, but soon nobody
remembers where a line came from, whether it is still true, or who should see it.

## How it works

1. **Record.** Hooks in the agent client send session events to your server.
2. **Propose.** When a session closes, a worker extracts possible learnings. The
   default extractor uses rules and calls no model.
3. **Review.** You accept, edit, merge or dismiss each proposal. Your policy
   decides whether a change needs another reviewer. Approved learnings become
   versioned knowledge, linked to the session they came from.
4. **Reuse.** The next session in that project starts with the relevant
   knowledge, within a token budget. The agent can search for more with the MCP
   `recall` tool, and the console shows what each session received and why.

[Cedar](https://www.cedarpolicy.com/) policy checks every read and write,
PostgreSQL row-level security separates tenants, and an audit log records
decisions. The Docker setup below calls no model, embedding or analytics service.

<a id="install-for-local-evaluation"></a>
<a id="run-with-prebuilt-docker-images"></a>
## Try it locally

<!-- installation-version: 0.4.14; publication: published -->
You need a Linux machine (AMD64 or ARM64) with a browser, Docker Engine 28+,
Compose 2.33.1+ and about 6 GiB of memory for Docker. To verify the download you
need the [GitHub CLI](https://cli.github.com/) 2.68 or later; the Ubuntu and Debian
packages are older. Use an ordinary account, not root, and a folder path without
spaces. macOS, Docker Desktop and WSL2 are not supported yet.

Download the bundle, check who published it, and unpack it:

```sh
V=0.4.14
SOURCE_SHA=cfe16b420b63e93db12173b4cad815d96c79a950
mkdir "synveda-$V" && cd "synveda-$V" &&
curl -fL --remote-name-all "https://github.com/synveda/synveda/releases/download/v$V/{SHA256SUMS,SHA256SUMS.sigstore.json,synveda-reference-$V.tar.gz}" &&
gh attestation verify SHA256SUMS --bundle SHA256SUMS.sigstore.json \
  --repo synveda/synveda --source-ref "refs/tags/v$V" --source-digest "$SOURCE_SHA" \
  --signer-workflow synveda/synveda/.github/workflows/release.yml --deny-self-hosted-runners &&
sha256sum --check --ignore-missing SHA256SUMS &&
tar -xzf "synveda-reference-$V.tar.gz" && cd "synveda-reference-$V"
```

Check `evaluation.json` now, because it cannot be changed after the first start.
Change `port` if 8080 is taken, or `subnet` if `10.231.60.0/24` overlaps your
network or VPN.

Then start Synveda and load the sample project. If nobody has chosen who approves
settings changes yet, the sample chooses **Team** for the whole organisation: one
other administrator must approve each change.

```sh
./synveda-compose up
./synveda-compose sample
./synveda-compose credential author
```

`up` prints the console's address, <http://localhost:8080/console/> unless you changed
the port. Open it on the same machine and sign in as `synveda-demo-admin` with the
password that the last command prints. Under **New Learnings**, a finding about
retries is waiting for review. The
[walkthrough](deploy/compose/PREBUILT.md#review-the-sample) shows how to approve it
and see it arrive in a session's context.

`./synveda-compose down` stops everything and keeps your data.

## Connect an agent client

Do this on the machine where you use your agent. The
[agent setup guide](docs/AGENT_SETUP.md) explains each step, how to check it worked
and how to undo it. On macOS or Linux with Node 22 or later, install the CLI from npm:

```sh
npm install -g @synveda/cli
```

If you already have the CLI from the installer below, also run
`"$(npm prefix -g)/bin/synveda" --version` in a terminal. Until you do, `synveda` may
still start the older copy.

Without Node, use the installer. It needs the GitHub CLI 2.68 or later to verify the
release:

```sh
curl -fsSL https://raw.githubusercontent.com/synveda/synveda/main/scripts/install.sh | sh
```

On Linux, both need glibc 2.39 or later, such as Ubuntu 24.04 or Debian 13. On Windows, run
`powershell -NoProfile -Command "irm https://raw.githubusercontent.com/synveda/synveda/main/scripts/install.ps1 | iex"`
instead.

Then open a new terminal at the root of your Git repository:

```sh
synveda login --gateway https://YOUR-SERVER
synveda setup
synveda setup --project PROJECT_ID --observation on
synveda adapter install --client claude-code
```

For the local setup, the server is `http://localhost:8080`, or the port you chose.
The first `setup` lists your projects; the second picks one and, with
`--observation on`, records this repository's sessions. The other clients are `codex`
and `copilot-cli`.

The local setup answers only on its own machine. To reach a server from other
machines, set up [HTTPS](deploy/compose/PREBUILT.md#use-existing-infrastructure).

## Build with the SDKs

There are typed clients for TypeScript (Node 22 or later) and Python (3.11 or later),
currently release candidates:

```sh
npm install @synveda/sdk@next
pip install "synveda-sdk>=0.1.0rc1"
```

```typescript
const synveda = new Client("http://localhost:8080", getToken);
const context = await synveda.request("create_context_run", {
  path: { session_id: sessionId },
  body: { query: "How should ingestion retries behave?" },
  idempotencyKey: randomUUID(),
});
console.log(context.data.rendered);
```

The [SDK guide](sdks/README.md) has complete examples in both languages.

## Client support

Client guides: Claude Code 2.1.241, GitHub Copilot CLI 1.0.83, Codex CLI 0.152.0.

See the [client support matrix](docs/CLIENT_SUPPORT.md) for platform coverage,
setup steps and capabilities. This list comes from the
[adapter registry](adapters/registry.json).

## Project status

v0.4.14 is an evaluation release. Use it to try Synveda, not to run something you
depend on:

- It runs one gateway and one worker. There is no high availability.
- Off-host disaster recovery and production key management are not finished.
- Only [some upgrades between releases](docs/UPGRADING.md) are supported. Back up
  before you upgrade.
- Knowledge is stored as plain text in PostgreSQL. Encrypt the disk if you need
  encryption at rest.

[Production readiness](docs/PRODUCTION_READINESS.md) tracks each gap.

## Documentation

- [Using Synveda](docs/INSTALL.md): projects, people, reviews and settings
- [Run with Docker](deploy/compose/PREBUILT.md) and [Kubernetes](deploy/helm/synveda/README.md)
- [Security model](docs/SECURITY.md)
- [Architecture](docs/SYNVEDA_TECH_PLAN.md)
- [Everything else](docs/README.md)

## Contributing

Bug reports, questions and pull requests are welcome. Start with
[CONTRIBUTING.md](CONTRIBUTING.md), or open an
[issue](https://github.com/synveda/synveda/issues). Please report security
problems [privately](SECURITY.md).

Synveda is [Apache-2.0 licensed](LICENSE). See [NOTICE](NOTICE) and
[asset credits](assets/brand/ATTRIBUTIONS.md).
