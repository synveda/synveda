# Connect an AI coding agent

This guide connects Claude Code, Codex CLI or GitHub Copilot CLI on your machine to
a Synveda server that is already running.

You need:

- **The server's URL**, such as `https://synveda.example.com`, or
  `http://localhost:8080` if you followed [Try it locally](../README.md#try-it-locally).
- **An account on that server, with access to a project.** If you can sign in to its
  console but see no project, ask whoever runs the server to invite you.
- **The server's version**, if it is not the latest release. Ask the same person.
- **On macOS and Linux, Node 22 or later**, or the
  [GitHub CLI](https://cli.github.com) (`gh`) 2.68 or later. Step 1 explains which.
- **On Linux, glibc 2.39 or later**, such as Ubuntu 24.04 or Debian 13. The CLI does not
  start on Debian 12, Ubuntu 22.04 or Alpine.
- **Your agent**, installed and signed in:
  [Claude Code](https://docs.anthropic.com/en/docs/claude-code),
  [Codex CLI](https://github.com/openai/codex) or
  [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli).

## 1. Install the Synveda CLI

If your server is not on the latest release, install its version instead, as shown at the
end of this step.

macOS or Linux, with Node 22 or later:

```sh
npm install -g @synveda/cli
```

The first `synveda` command downloads the client, about 50 MB, and checks it against the
checksums in the package.

macOS or Linux, without Node:

```sh
curl -fsSL https://raw.githubusercontent.com/synveda/synveda/main/scripts/install.sh | sh
```

This installer uses the GitHub CLI to check who published the release. The Ubuntu and
Debian packages of `gh` are older than 2.68. If `gh` asks you to sign in, run
`gh auth login`.

Windows (PowerShell):

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/synveda/synveda/main/scripts/install.ps1 | iex"
```

The Windows installer downloads its own copy of `gh` if it needs one. Both installers
check the release's signature and checksums before they run anything, and add `synveda`
to your PATH.

Every route installs the client into `~/.synveda` (Windows:
`%LOCALAPPDATA%\SynvedaClient`). None changes any agent's settings or needs Docker or a
compiler.

Open a new terminal and check:

```sh
synveda --version
```

Use the same version as your server. To install a specific version:

- **npm:** `npm install -g @synveda/cli@0.4.14`. npm has v0.4.14 and later. For an
  older server, use the installer. If you have the npm package, first run
  `npm uninstall -g @synveda/cli`, or `synveda` may switch back to the package's version.
- **Installer:** replace the final `sh` in the command above with
  `SYNVEDA_VERSION=0.4.14 sh`.
- **Windows:** download `install.ps1` and run `./install.ps1 -Version 0.4.14`.

To keep an installer from changing your PATH, put `SYNVEDA_NO_MODIFY_PATH=1` before the
final `sh`, or add `-NoModifyEnvironment` to `./install.ps1`.

On Windows, if PowerShell says running scripts is disabled, allow local scripts
once with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## 2. Sign in

```sh
synveda login --gateway https://synveda.example.com
synveda whoami
```

`login` opens your browser to sign in and saves a credential for your user
account only. Plain `http://` URLs are accepted only for `localhost`.

## 3. Choose the project for your repository

Run these from the root of the Git repository you work in:

```sh
synveda setup
synveda setup --project PROJECT_ID --observation on
```

The first command lists the projects you can use. The second writes
`.synveda/config.json` in the repository. With `--observation on`, the agent's hooks
record this repository's sessions. With `off`, the default, the agent still receives
context but nothing is recorded.

## 4. Connect your agent

Still in the repository root, run the line for your agent:

| Agent | Command | What it changes |
| --- | --- | --- |
| [Claude Code](integrations/claude-code.md) | `synveda adapter install --client claude-code` | Registers the Synveda plugin (hooks and MCP server) for this repository. |
| [Codex CLI](integrations/codex.md) | `synveda adapter install --client codex` | Adds the Synveda hooks to `.codex/hooks.json`, keeping your own hooks, and runs `codex mcp add synveda`. |
| [GitHub Copilot CLI](integrations/copilot-cli.md) | `synveda adapter install --client copilot-cli` | Writes `./.github/hooks/synveda.json` and runs `copilot mcp add synveda`. |

Add `--dry-run` to see the changes first. You can run the command again safely. It
needs Synveda 0.4.7 or later.

Then start your agent in the repository and accept its prompts:

- **Claude Code:** start a new session and trust the plugin. `claude plugin list`
  shows `synveda@synveda` as enabled.
- **Codex CLI:** trust the project when asked, then approve the Synveda hooks
  with `/hooks`. `/mcp` lists the `synveda` server.
- **Copilot CLI:** trust the folder when asked. `/mcp show` lists the `synveda`
  server.

The Codex and Copilot hook files contain paths on your machine, so do not commit
them.

## 5. Check that it works

Start a session. The agent receives a Synveda context block that begins with a
**Synveda Session ID**. With observation on, the session also appears under
**Sessions** in the console.

`synveda adapter status --client NAME` shows whether the connection is in place
and unchanged.

## Update or disconnect

- **Update:** run the install command from step 1 again. With npm, then run
  `"$(npm prefix -g)/bin/synveda" --version` in a terminal, which installs the new client.
  Last, rerun `synveda adapter install --client NAME` for each connected agent.
- **Switch from the installer to npm:** follow the npm update above. Plain `synveda` may
  still start the installer's copy, which does not update itself from npm.
- **Disconnect an agent:** `synveda adapter uninstall --client NAME`. It removes
  only what Synveda added and keeps your sessions, settings and credentials.
- **Remove the CLI:** disconnect your agents. If you used npm, run
  `npm uninstall -g @synveda/cli`. Then delete `~/.synveda/client` and
  `~/.synveda/bin` (Windows: `%LOCALAPPDATA%\SynvedaClient`) and the PATH line an
  installer added to your shell profile (Windows: your user `Path` variable). Do not
  delete the rest of `~/.synveda` on a machine that runs a Synveda server: it holds
  that server's encryption keys and backups.

## Other MCP clients

Cursor, VS Code, Claude Desktop, Zed, Windsurf and Continue connect as MCP clients,
without hooks:

```sh
synveda adapter install --client cursor
```

They can look up knowledge but do not record sessions. The
[client support matrix](CLIENT_SUPPORT.md) lists what each one can do and which
versions were tested.

## Troubleshooting

| Message or symptom | What to do |
| --- | --- |
| `synveda: command not found` | Open a new terminal. If it persists, add `~/.synveda/bin` (npm: `$(npm prefix -g)/bin`; Windows: `%LOCALAPPDATA%\SynvedaClient\bin`) to PATH. |
| `the GitHub CLI (gh) is required` | Install `gh` from <https://cli.github.com> and rerun the installer. On Windows this means the pinned GitHub CLI could not be downloaded: allow access to the GitHub CLI release, copy its ZIP beside your mirror's release files, or set `$env:SYNVEDA_GH` to the full path of an existing `gh.exe`. |
| Windows: `... lets <account> write, delete or change entries` or `... grants <account> access` | Another account can change a folder above the install location, and Synveda never changes permissions. Create `$env:USERPROFILE\Synveda`, set `$env:SYNVEDA_HOME = "$env:USERPROFILE\Synveda\Client"` and rerun. If the folder named is your profile itself, ask IT to remove that grant. See [managed Windows machines](CONSUMER_CLI.md#managed-windows-machines). |
| `run synveda setup --project ID ... first` | Run step 3 in the same repository. |
| Codex, Synveda 0.4.8: `` `hooks` must be an object `` | Version 0.4.8 cannot create the Codex hook file; v0.4.9 fixes this. With 0.4.8, create `.codex/hooks.json` containing `{"hooks": {}}`, then rerun the command. Uninstalling removes the file again, so repeat this before a later install. |
| `MCP server not registered: ...` | The hooks are installed, but the agent's own `mcp add` failed or is not on PATH. Run the command printed in the message. |
| `an existing registration has no managed ownership receipt` | You set Synveda up by hand earlier. Remove that entry (or the hook file it names), then rerun the command. |
| `registration changed outside this command` | Someone edited the Synveda entries. Restore or remove them, then rerun. |
| The agent gets no Synveda context | Run `synveda whoami`. If your sign-in expired, run `synveda login` again. Make sure you started the agent at the repository root. |
| Copilot ignores the hooks | Copilot loads hooks only from the Git repository root and only in a trusted folder. |

## Building from source

To run an adapter from a source checkout, see its guide:
[Claude Code](../adapters/claude-code/README.md), [Codex CLI](integrations/codex.md)
or [Copilot CLI](integrations/copilot-cli.md).
