# Claude Code

Synveda gives Claude Code approved project context at the start of each session. If
you turn recording on, it also records the session for later review. Two MCP tools,
`recall` and `expand`, look up more. The [client support matrix](../CLIENT_SUPPORT.md) lists the tested versions
and platforms.

## Set up

Follow [Connect an AI coding agent](../AGENT_SETUP.md). The Claude Code step, run
at the root of your Git repository after `synveda setup`, is:

```sh
synveda adapter install --client claude-code
```

Add `--dry-run` to preview it. This registers the Synveda plugin with Claude Code for this repository only. Start
a new session and accept the trust prompt. `claude plugin list` should show
`synveda@synveda` as enabled.

To undo it, run `synveda adapter uninstall --client claude-code` and restart
Claude Code.

## How it works

| Hook | What Synveda does |
| --- | --- |
| `SessionStart` | Opens or resumes the Synveda Session and returns the context you may read, starting with the **Synveda Session ID**. After compaction it composes the context again. It also syncs approved Skills in the background. |
| `Stop`, `PreCompact` | Save the turn to a file on your machine. They make no network call. |
| `SessionEnd` | Sends the saved events. A later start of the same conversation sends anything left over. |

The hooks never block Claude Code. If the server is down or your sign-in has
expired, the session starts without Synveda context and its events stay on your
machine. To send them, resume the same conversation once the server or your sign-in
works again.

- **Recall.** `recall` returns summaries and `expand` returns the full text. Both
  need the Synveda Session ID from the context block.
- **Skills.** Approved Skills go into the plugin's own folder, never into
  `~/.claude/skills`. Claude Code reads Skills when it starts, so a newly
  approved Skill loads in the session after the one that synced it.
- **Ending a run.** `/clear` ends the Synveda Session. Exiting does not, so you
  can resume later.

## Settings

`synveda setup` writes the project and the recording choice to
`.synveda/config.json` at the Git root. To change either one, run `setup` again; if
you edit them by hand, recording stops. You can add the other settings yourself.

| Key | Meaning |
| --- | --- |
| `project_id`, `workspace_id` | Where sessions belong. |
| `repository_id` | An existing repository attachment in the project. Use the same one in linked worktrees. |
| `observe` | `false` stops recording; context still arrives. In a file you wrote without `synveda setup`, recording is on unless this is `false`. |
| `inject` | `false` stops adding context at session start. |
| `skills` | `false` stops syncing Skills. |
| `disabled` | `true` turns the hooks off. |
| `budget_tokens`, `compact_budget_tokens` | A smaller context budget, at start and after compaction. They cannot raise the budget your administrator set. |
| `disclosure` | `"manifest"` sends a list of items instead of their full text. See [Knowledge as a manifest](../REFERENCE.md#knowledge-as-a-manifest). |

`SYNVEDA_DISABLED=1` turns the hooks off for one launch. The
[adapter README](../../adapters/claude-code/README.md) lists every environment
variable, the `gateway_url` and `timeout_ms` settings, the files the adapter writes
and its design.

## Check what is waiting to be sent

```sh
synveda session spool status
synveda session flush
synveda session spool purge --acknowledged
```

`status` shows what is held and since when. `flush` sends it now, except for a
conversation that never reached the server; resume that one instead. `purge` deletes
events the server has answered, including any it refused.
