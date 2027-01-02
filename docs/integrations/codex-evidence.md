# Codex CLI qualification record

This page keeps the dated evidence behind the Codex CLI entry in the
[client support matrix](../CLIENT_SUPPORT.md). To set Codex up, follow
[Connect an AI coding agent](../AGENT_SETUP.md) and the
[Codex CLI guide](codex.md).

Codex CLI **0.152.0** completed live lifecycle qualification on 2026-09-12
with GPT-5.5/low, macOS arm64 and ordinary Keycloak authentication.
`crates/synveda-cli/fixtures/mcp/codex.json` retains its actual initialization,
tool discovery and recall frames. The isolated native run loaded both
`.agents/skills` and `.codex/skills`.

## Evidence limits

The original protocol capture deliberately had no Synveda credential and
received the server's sign-in error. A later real Keycloak run exercised native
context consumption, approved Skill file reading, authenticated MCP recall and
resume of the same task. Both SDKs used that Session through the public proxy;
14 unique events persisted, Capture completed, the task owner explicitly ended
it and a separate application Session reused allowed Knowledge. The audit chain
verified through sequence 427. The digest-pinned content-free result is
`adapters/codex/fixtures/keycloak-qualification.json`.

The adapter translates captured startup/resume/compact, PreCompact, Stop/exit,
command results and text-only MCP results. Unknown output/status shapes are held. Native exit gets
one two-second deadline for credentials and delivery below the observed
three-second host cap.

The follow-up `fixtures/recovery-qualification.json` under `adapters/codex`
records native outage/recovery and manual compaction on Session
`01a09702-10aa-79b2-ae1a-fca231deb5af`. With only the owned gateway paused,
Codex completed a turn and retained five pending events. Resume delivered all
five once. The manual compact-start hook initially returned no context; after
the filter correction it returned allowed context and the same Session ID.
Both SDKs then completed their workflows and Codex resumed again. All 25 unique
events persisted, Capture produced 23 candidates, explicit end and cross-session
reuse passed, and the audit chain verified through sequence 655, including
Session open/end in the Session-filtered history.

The completed `fixtures/live-qualification.json` run used unchanged product
code at `8e90358`. An interactive Skill-read turn emitted automatic PreCompact,
PostCompact, compact SessionStart and Stop. Fresh allowed context and the same
task ID were returned. The native task then completed authenticated MCP recall,
outage/recovery and both SDK workflows: 19 unique events, 17 Capture candidates,
explicit end, cross-session reuse and a valid audit chain through sequence 858.
An unchanged Python client and bearer saw deny/allow/revoke/re-authorise/deny
on an existing synthetic foreign-workspace Session. Only new disposable grants
were removed; grant and denial audit events correlate to response trace IDs.

Non-text MCP results and other client versions/platforms remain unqualified;
the published clients' native runs are below
([v0.4.8](#published-v048-client-2026-11-07),
[v0.4.14](#published-v0414-client-2027-01-01)). Reads
over 8 MiB/20,000 records are held; unfinished turns can be lost if no hook runs
before host death. Skill file reading is observed, but automatic activation is
not claimed. The audit `session_id` filter now matches both delivery identities
and lifecycle snapshots. For a completed history across pages, hold `until`
fixed: audit reads append their own evidence. The earlier qualification receipt
retains the original filter failure; the correction is covered by
[the audit-query regression suite](../../crates/synveda-gateway/tests/audit_query.rs)
and the qualification fixtures linked above.
The applicable ADR-0098 lifecycle criteria pass for this exact setup.

## Published v0.4.8 client (2026-11-07)

The published v0.4.8 client was installed with the
[agent setup guide](../AGENT_SETUP.md)'s one-line installer, signed in through
the gateway's PKCE flow and bound to the sample's Ingestion API project. The
server was the published v0.4.8 Docker evaluation bundle on the same macOS arm64
host. The [run record](../../demos/evidence/ops12-048-agent-install.json) has
the details.

- **Registration.** `synveda adapter install --client codex` failed with
  `` `hooks` must be an object `` in a repository without `.codex/hooks.json`,
  and again on a reinstall after uninstall, which removes the file. The command
  indexed the missing `hooks` key in a way that inserted `null`. The source fix
  and its tests follow this release; v0.4.8 users can create the file as
  `{"hooks": {}}` first. With the file present, the command wrote the four
  hooks with absolute paths into the installed client and registered the MCP
  server. A repeat changed nothing, and an uninstall removed only Synveda's
  entries.
- **Trust.** Codex asked to trust the project, then listed ten new hooks under
  `/hooks`. Four were Synveda's; the other six came from vendor plugins already
  enabled in the user's configuration. The four were trusted one by one.
- **Model.** Codex 0.152.0 refused `gpt-5.5` and the account's newer default for
  a ChatGPT sign-in, before any model work. The run used `gpt-5.6-luna` at low
  effort, so the reproduction command below no longer works with a ChatGPT
  sign-in as written.
- **Turns.** The first context block began with the Synveda Session ID, and the
  model answered from the approved retry Knowledge. `recall` over MCP returned
  the same revision without an approval prompt. Resuming the conversation
  returned the same Synveda Session ID. The `Stop` hook recorded nine message
  events, and `SessionEnd` delivered all nine in 42 ms; the public API shows the
  session with client version 0.4.8.
- **Tool calls.** With this model, Codex wrote both MCP calls as
  `custom_tool_call` items named `exec`. The v0.4.8 reader handles
  `function_call` only and skipped them without a diagnostic, so no tool event
  was recorded.

Not run: compaction, outage recovery, Capture and explicit end from the
published client, and any Linux or Windows host.

## Published v0.4.14 client (2027-01-01)

The published v0.4.14 client was installed from npm with the
[agent setup guide](../AGENT_SETUP.md) and connected to the sample project on the
published v0.4.14 Docker evaluation bundle, from macOS arm64. Codex CLI was again
0.152.0, with `gpt-5.6-luna` at low effort. The
[run record](../../demos/evidence/ops12-0414-agent-install.json) has the details.

- **Registration.** `synveda adapter install --client codex` worked in a repository
  without `.codex/hooks.json` and after an uninstall. Both failed in v0.4.8.
- **Turns.** Context at the start, `recall` over MCP and resume passed, as in v0.4.8.
  The context after resume and compaction was marked `degraded: embedder`, so it was
  ranked without semantic search.
- **Compaction.** After `/compact`, Codex received fresh context with the same
  Synveda Session ID. The `PreCompact` hook recorded the boundary.
- **Delivery.** All ten recorded events reached the server, and the public API shows
  the session with client version 0.4.14.
- **Tool calls.** They are still not recorded with this model: the v0.4.14 reader
  skips `custom_tool_call`, as v0.4.8 did.

Not run: automatic compaction, outage recovery, Capture and explicit end from the
published client, and any Linux or Windows host.

## Reproduce the qualification boundaries

Use an isolated synthetic project with the trusted hooks, approved Skill and
Keycloak profile configured as in the [Codex CLI guide](codex.md). Start a new native task with this temporary
test threshold; do not save the threshold in ordinary project configuration:

```sh
codex --model gpt-5.5 --sandbox read-only \
  -c 'model_reasoning_effort="low"' \
  -c 'model_auto_compact_token_limit=1000' \
  -c 'model_auto_compact_token_limit_scope="total"'
```

Request one read-only command to read the installed synthetic `SKILL.md`, then
one sentence explaining its rule. Capture the actual hook inputs/output and
native transcript: require the automatic compact sequence above, fresh allowed
context, the same native/Synveda identities and a completed final answer.
Exit after that first turn and resume without the temporary overrides. The
setting is documented in the
[OpenAI configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference).
In the recorded run, another turn at the artificial threshold repeatedly
compacted and was interrupted after 58 seconds; normal-settings resume then
completed recall. The earlier `exec resume`-only probe emitted no compact hook.
Neither unsuccessful probe is qualification evidence.

Use the existing [SDK workflow examples](../../sdks/MAINTAINING.md#shared-workflow-example) with this
hook-created Session, then resume Codex and require the same Session ID.
For outage acceptance, pause only the owned test gateway with unconditional
restoration, complete a bounded no-network native turn, and compare the pending
spool IDs with persisted events after resume. Require each ID once, then request
Capture, explicitly end the task and query approved Knowledge from a new Session.

For revocation, use a separate existing synthetic Session initially denied to
the member. An authorised administrator reads its `scope_id`, requires no
existing direct grant there for that principal, and calls `POST /v1/admin/grants`
with `principal_id`, `scope_id`, `role: "member"` and a unique Idempotency-Key.
Keep the member's bearer and Python `Client` unchanged: `get_session` and
`query_session_knowledge` must change from 403 to 200. Delete only the returned
grant using `DELETE /v1/admin/grants/{grant_id}` and require 403, then repeat
grant/allow/revoke/deny. Always remove owned grants on failure and verify the
original inventory is unchanged. Through the auditor profile, query
`GET /v1/audit/events` with fixed `from`/`until` and bounded pagination; match
grant/revoke/denial response trace IDs and verify `GET /v1/audit/verify`.
Do not revoke a seeded grant and attempt to recreate it under a new identity.
