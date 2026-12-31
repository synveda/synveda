# @synveda/cli

The `synveda` command connects Claude Code, Codex CLI and GitHub Copilot CLI to a
[Synveda](https://github.com/synveda/synveda) server. Synveda records agent sessions, proposes
what was learned for people to review, and gives the approved knowledge to later sessions.

```sh
npm install -g @synveda/cli

synveda login --gateway https://YOUR-SYNVEDA-URL
cd /path/to/your/repository
synveda setup
synveda setup --project PROJECT_ID --observation on
synveda adapter install --client claude-code
```

The first `setup` lists your projects. The second picks one and, with `--observation on`, records
this repository's sessions. The other clients are `codex` and `copilot-cli`.

You need a running server and an account on it. To try one on your own machine, see
[Try it locally](https://github.com/synveda/synveda#try-it-locally).

## What it installs

This package is small and has no install script. The first time you run `synveda`, it downloads
the matching client release from GitHub (about 50 MB), checks it against the release's SHA-256 list
in the package, and installs it into `~/.synveda`. Set `SYNVEDA_HOME` to an absolute path to use
another directory. The hooks that `synveda adapter install` sets up run from there.

It needs Node 22 or later, `curl` and `tar`, on x64 or arm64 macOS or Linux. Linux needs glibc 2.39
or later, such as Ubuntu 24.04 or Debian 13. On Windows, or without Node, use the
[installer](https://github.com/synveda/synveda/blob/main/docs/AGENT_SETUP.md).

To update, run `npm install -g @synveda/cli@latest && synveda --version` in a terminal. Until you
run `synveda` in a terminal, your agents keep using the client that is already installed.

If you installed Synveda with the shell installer before, `synveda` may still start that copy, which
never updates itself from npm. After each `npm install`, run
`"$(npm prefix -g)/bin/synveda" --version` once in a terminal to switch both to the new version.

Before you uninstall the package, disconnect each agent with
`synveda adapter uninstall --client NAME`. Uninstalling the package leaves the client in
`~/.synveda`; the [setup guide](https://github.com/synveda/synveda/blob/main/docs/AGENT_SETUP.md#update-or-disconnect)
says what is safe to delete there.

Licensed under Apache-2.0.
