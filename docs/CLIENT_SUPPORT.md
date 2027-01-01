# Client adapter support

This file is generated from `adapters/registry.json` by `make check-adapters`. Do not edit it by hand.

A connection recipe is not a support claim. `captured` means authentic frames replay; only `verified` means a named real client version completed the full public-API lifecycle and left persisted, audited evidence.

| Client | Level | Tested versions | Lifecycle | Principal limit |
| --- | --- | --- | --- | --- |
| Claude Code | `verified` | 2.1.220, 2.1.241 | Claude Code plugin hooks plus the plugin-owned MCP launch | Stop and PreCompact cross only the atomic local-spool boundary synchronously; SessionEnd or the next SessionStart delivers them. Ordinary Claude exit preserves a resumable run; /clear closes it. The revised close rule has local fixture evidence, not a new paid native run. |
| GitHub Copilot CLI | `verified` | 1.0.83 | Captured sessionStart context, agentStop recording and sessionEnd flush; native MCP configuration | Verified only for Copilot CLI 1.0.83 on macOS arm64 with the documented Docker/Keycloak setup: the source-build lifecycle on gpt-5.6-luna, and context, MCP recall, tool recording and delivery from the published v0.4.8 client (Copilot Fusion chose gpt-6-luna). On Copilot CLI 1.0.107, the published v0.4.14 client passed context, MCP recall, tool recording and delivery only. Other versions/platforms remain unqualified. |
| Cursor | `experimental` | none | Cursor Hooks v1 plus MCP | No Cursor executable or authenticated client was available on 2026-08-25. |
| Visual Studio Code | `configured` | none | VS Code agent hooks Preview plus MCP | The documented Preview contract has no SessionEnd event; Stop explicitly does not mean the session became inactive. |
| Codex CLI | `verified` | 0.152.0 | Native hooks and MCP over the existing Session runtime; manual/automatic compaction and outage/recovery verified | Verified only for Codex CLI 0.152.0 on macOS arm64 with the documented Keycloak setup: the full lifecycle from a source build on GPT-5.5/low, and context, MCP recall, resume and delivery from the published v0.4.8 and v0.4.14 clients, with manual compaction on v0.4.14, on gpt-5.6-luna/low (Codex 0.152.0 no longer offers GPT-5.5 to ChatGPT sign-ins). Non-text results and other client versions/platforms remain unqualified. |
| Claude Desktop | `captured` | 1.25927.0 | MCP tool calls only | Authentic discovery and tool-call frames are replayed, but MCP alone does not prove session capture or end semantics. |
| Zed | `captured` | 1.13.2 | MCP tool calls only | Authentic non-Anthropic tool frames are replayed, but no session lifecycle/capture contract is available. |
| Windsurf | `configured` | none | MCP configuration only | Documented config shape only; no authentic exchange or lifecycle run is claimed. |
| Continue | `configured` | none | MCP configuration only | Documented legacy JSON config shape only; use --print for YAML-only installations. No authentic run is claimed. |
| LangGraph | `experimental` | 1.2.25 | LangChain agent middleware, or the same steps as nodes of a hand-built StateGraph | Not yet run with a live model. CI runs the example and a two-person handover against a real gateway with a scripted model, which is regression evidence only. |

## Evidence

### Claude Code — `verified`

Contract: plugin 0.2.0 / captured Claude Code 2.1.241 hook schema. Evidence level: `live-client`.

Authentic fixtures:

- `adapters/claude-code/fixtures/manifest.json` — captured-real-client-manifest, SHA-256 `76a5b6b9d5b118f1e762f59edd400458c3cdfb1d89a0a36d8759a7b035331b57`

Conformance:

- `session_creation`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`
- `event_delivery`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`, `adapters/claude-code/fixtures/manifest.json`
- `context_request_delivery`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`
- `capture`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`
- `session_end`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`, `adapters/claude-code/fixtures/hooks/session-end-headless.json`
- `retry_idempotency`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`, `adapters/claude-code/src/spool.test.mts`
- `skill_advertisement_activation`: not_applicable — `adapters/claude-code/src/skills.test.mts`
- `tool_configuration`: passed — `adapters/claude-code/.mcp.json`, `crates/synveda-gateway/tests/claude_lifecycle.rs`
- `cross_session_knowledge_reuse`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`
- `persisted_audited_outcomes`: passed — `crates/synveda-gateway/tests/claude_lifecycle.rs`

Known limits:

- Stop and PreCompact cross only the atomic local-spool boundary synchronously; SessionEnd or the next SessionStart delivers them. Ordinary Claude exit preserves a resumable run; /clear closes it. The revised close rule has local fixture evidence, not a new paid native run.
- Native session ID and durable installation ID are required for automatic hook binding. Git checkout facts are optional local observations; repository attachment is explicit. Cross-installation automatic continuation and child-agent content attribution are not qualified.
- A host killed before any hook cannot be observed.
- An offline observation before the first Synveda Session open needs a later SessionStart for that same native ID; another conversation cannot guess its placement.
- A spool is pinned to its first authenticated gateway origin; a profile switch to another deployment holds the run instead of sending it.
- Reusing one native conversation ID after changing authenticated principals on the same gateway is not qualified. Stop and PreCompact intentionally resolve no credential; start a new native conversation for a different principal.
- Payload hashes detect accidental corruption but do not authenticate local state against an attacker with arbitrary write access to the same account.
- Skill execution evidence remains host-observed at the sync/advertisement seam; a model statement alone never counts.
- Structured TaskState and explicit cross-Session handoff use the public API. Captured compact hooks request server checkpoints and fresh caller-reported checkout metadata. Controlled replay qualifies this implementation; a new native vendor run and model task-quality result remain open.

### GitHub Copilot CLI — `verified`

Contract: Hooks schema version 1 / captured Copilot CLI 1.0.83 (2026-09-19). Evidence level: `live-client`.

Authentic fixtures:

- `adapters/copilot-cli/fixtures/lifecycle.json` — captured-real-client-lifecycle, SHA-256 `5da9955570a6a742db9a05d3dead220d716b7679496890e77e01ac4336207525`
- `adapters/copilot-cli/fixtures/transcript.jsonl` — captured-real-client-transcript-projection, SHA-256 `a923453d2ce160f96a9de59551c70210ba5c4a4cd192a1b0904fa1489de800f5`
- `adapters/copilot-cli/fixtures/resume-lifecycle.json` — captured-real-client-lifecycle, SHA-256 `6e561e4620ade24b37f9314b5614c9a7ff2d6295157d7d229b7b8bfc918338cb`
- `adapters/copilot-cli/fixtures/resume-transcript.jsonl` — captured-real-client-transcript-projection, SHA-256 `93a3b33aead664f15f0fe5f7e9ca6d85c54211435c8271d71adc5f17ec14ce20`
- `adapters/copilot-cli/fixtures/governed-transcript.jsonl` — captured-real-client-transcript-projection, SHA-256 `b63a577b517db674fe32a52d4e474752a986cf097006a36536ba7cfd61886471`
- `adapters/copilot-cli/fixtures/governed-probe.json` — captured-real-client-partial-result, SHA-256 `440a92f52a55e8cfe5f277578049520114b699896f56d553225ec2d1e8b7c68d`
- `adapters/copilot-cli/fixtures/shared-workflow-transcript.jsonl` — captured-real-client-transcript-projection, SHA-256 `bb636f9e4f460f28844690718b475fe9fad6aa8151d024089f8ecf822ea33f9c`
- `adapters/copilot-cli/fixtures/shared-workflow.json` — captured-live-client-partial-result, SHA-256 `9a5d0ab47c9f02405dbaf60f0d030026a3a00f3d63fb84a51d90668cfdb18a47`
- `adapters/copilot-cli/fixtures/clean-lifecycle-transcript.jsonl` — captured-real-client-transcript-projection, SHA-256 `f2f94476e1accf36cb34a7a5b03d7c6cd22a82876ce0e5b805fb5f517089dfcb`
- `adapters/copilot-cli/fixtures/clean-lifecycle.json` — captured-live-client-result, SHA-256 `7c77c323150c0a9bb5c78b9c8a905402d82a9b07ed6641e0cbb5a92fd5f430c6`

Conformance:

- `session_creation`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `event_delivery`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `context_request_delivery`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `capture`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `session_end`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `retry_idempotency`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `skill_advertisement_activation`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `tool_configuration`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `cross_session_knowledge_reuse`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`
- `persisted_audited_outcomes`: passed — `adapters/copilot-cli/fixtures/clean-lifecycle.json`

Known limits:

- Verified only for Copilot CLI 1.0.83 on macOS arm64 with the documented Docker/Keycloak setup: the source-build lifecycle on gpt-5.6-luna, and context, MCP recall, tool recording and delivery from the published v0.4.8 client (Copilot Fusion chose gpt-6-luna). On Copilot CLI 1.0.107, the published v0.4.14 client passed context, MCP recall, tool recording and delivery only. Other versions/platforms remain unqualified.
- Native new/resume context, exact approved Skill activation, MCP recall and foreign-workspace denial pass on one explicit Synveda task shared by both SDK examples. Actual response traces correlate with content-free audit.
- Sixteen native observations plus two SDK Skill events persist. Exact public-API replay appends no duplicates. Capture yields 16 reviewable candidates; explicit end and later Knowledge reuse pass; audit verifies through sequence 1179.
- The final assistant observation becomes deliverable on a later native reopen/exit. Runtime exit keeps the task active. Native Skill activation alone emits no typed Skill-usage event.
- The clean pair used two approved prompts in one saved Session under a shared 30-credit soft limit: two cumulative premium requests and 575693000 nano-AIU. The no-prompt reopen did not increase these counters; native auxiliary model startup failed separately.
- Earlier marker, denied-result parser and misplaced-hook failures remain pinned as failed evidence. Exact retry IDs were exercised through the public API; native outage recovery, compaction/reinjection and unknown/non-text result formats remain unqualified.
- The release archive includes the compiled hook and its private shared runtime. All 23 hook/reader tests pass from the extracted archive on Node 24/macOS arm64 and pinned Docker Node 22/Linux arm64 and emulated x86_64. The published v0.4.8 and v0.4.14 clients then ran natively on macOS arm64 (demos/evidence/ops12-048-agent-install.json, demos/evidence/ops12-0414-agent-install.json).
- synveda adapter install writes the repository hook file and runs copilot mcp add; the approved Skill root override and folder trust stay manual. Copilot CLI support makes no VS Code or cloud-agent claim.
- Checkout observations are optional local metadata and repository attachment is explicit. Automatic binding requires a durable installation ID; a changed installation holds old spools. Reusing one native ID after changing authenticated principals on the same gateway is not qualified; start a new native conversation.
- A native conversation started while the sign-in has expired opens no Synveda run. Its observations stay in the local spool, and synveda session flush cannot deliver them until that conversation is resumed signed in.

### Cursor — `experimental`

Contract: Hooks schema version 1 (official contract inspected 2026-08-25). Evidence level: `not-run`.

Authentic fixtures:

- None. Configuration or an inspected vendor contract is not a captured client frame.

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- No Cursor executable or authenticated client was available on 2026-08-25.
- No authentic Cursor lifecycle frame is committed; generated MCP configuration is not verification.
- Cloud agents omit sessionStart and sessionEnd and therefore do not satisfy this lifecycle.

### Visual Studio Code — `configured`

Contract: VS Code 1.133 Preview hook reference (inspected 2026-08-25). Evidence level: `not-run`.

Authentic fixtures:

- None. Configuration or an inspected vendor contract is not a captured client frame.

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- The documented Preview contract has no SessionEnd event; Stop explicitly does not mean the session became inactive.
- VS Code 1.133.0 was installed locally, but no authenticated agent profile or real run was available.
- MCP configuration alone does not provide reliable capture lifecycle semantics.

### Codex CLI — `verified`

Contract: Codex CLI 0.152.0 native hooks / MCP 2025-06-18. Evidence level: `live-client`.

Authentic fixtures:

- `crates/synveda-cli/fixtures/mcp/codex.json` — captured-client-frames, SHA-256 `4141899062e72a04d28c77096709783ae94eda4a1ab77fc09ea9f896d192f3b8`
- `adapters/codex/fixtures/lifecycle.json` — captured-client-hooks, SHA-256 `3bb629ff3d42681b64c1eb8abd21404aebef87bf986f084e90e44dea02b66a39`
- `adapters/codex/fixtures/transcript.jsonl` — captured-client-transcript, SHA-256 `57d88963968808bba39b344115604df9e49fd4e21355bef65bc797401dbf9915`
- `adapters/codex/fixtures/transcript-mcp.jsonl` — captured-client-transcript, SHA-256 `aa69cffbeec03a5a458388772837b2e28b0ab118393ab0407c939f9771508262`
- `adapters/codex/fixtures/keycloak-qualification.json` — captured-live-client-result, SHA-256 `9b7a2322b6b83f18c8f1904f8af39db15996bfec1c293d393e8c389974573c3b`
- `adapters/codex/fixtures/compaction.json` — captured-client-hooks, SHA-256 `bf179cf50f92137645803a6760a168d5a390f297bbda6c7ec91e5c90f248f902`
- `adapters/codex/fixtures/transcript-compaction.jsonl` — captured-client-transcript, SHA-256 `6df542215f9b7e269adef11e8151747346d59d603631ad9785ec33b46127454f`
- `adapters/codex/fixtures/recovery-qualification.json` — captured-live-client-result, SHA-256 `6712dd6c475d0e323838d4130924bf1d7e57f013d4747d13b8f07b0906f22003`
- `adapters/codex/fixtures/auto-compaction.json` — captured-client-hooks, SHA-256 `185cc368cafc7e76ba964cb58fca42482655355115eaa5e97cf559d6838b2a06`
- `adapters/codex/fixtures/transcript-auto-compaction.jsonl` — captured-client-transcript, SHA-256 `bbed4be2a90887364cba6a2c495a73bee90a5cbbe2f623fbc9ece6c0a164bcc9`
- `adapters/codex/fixtures/live-qualification.json` — captured-live-client-result, SHA-256 `05f19af7bb451693964fb334cda3b460bf2561f615b6b9c1f07790fcd242e31f`

Conformance:

- `session_creation`: passed — `adapters/codex/fixtures/live-qualification.json`
- `event_delivery`: passed — `adapters/codex/fixtures/live-qualification.json`
- `context_request_delivery`: passed — `adapters/codex/fixtures/live-qualification.json`
- `capture`: passed — `adapters/codex/fixtures/live-qualification.json`
- `session_end`: passed — `adapters/codex/fixtures/live-qualification.json`
- `retry_idempotency`: passed — `adapters/codex/fixtures/live-qualification.json`, `adapters/codex/src/hook.test.mts`
- `skill_advertisement_activation`: not_applicable — `adapters/codex/fixtures/live-qualification.json`, `adapters/codex/README.md`
- `tool_configuration`: passed — `adapters/codex/fixtures/live-qualification.json`
- `cross_session_knowledge_reuse`: passed — `adapters/codex/fixtures/live-qualification.json`
- `persisted_audited_outcomes`: passed — `adapters/codex/fixtures/live-qualification.json`

Known limits:

- Verified only for Codex CLI 0.152.0 on macOS arm64 with the documented Keycloak setup: the full lifecycle from a source build on GPT-5.5/low, and context, MCP recall, resume and delivery from the published v0.4.8 and v0.4.14 clients, with manual compaction on v0.4.14, on gpt-5.6-luna/low (Codex 0.152.0 no longer offers GPT-5.5 to ChatGPT sign-ins). Non-text results and other client versions/platforms remain unqualified.
- The release archive includes the compiled hook and its existing shared runtime. All eight captured tests pass from that archive on Node 22/Linux arm64 and Node 24/macOS arm64; the published v0.4.8 and v0.4.14 clients then ran natively on macOS arm64 (demos/evidence/ops12-048-agent-install.json, demos/evidence/ops12-0414-agent-install.json).
- With gpt-5.6-luna, Codex 0.152.0 writes MCP calls as custom_tool_call items named exec. The transcript reader handles function_call only and skips these without a diagnostic, so such sessions record their messages but not their tool calls.
- Use native Codex MCP configuration and normal trusted-hook setup; Synveda does not write its TOML file.
- SessionEnd reason=other is followed by resume of the same Codex session; it cannot automatically close a Synveda task. Explicit application ownership remains required.
- Both .agents/skills and .codex/skills were loaded by the installed client; no Skill-path migration is needed for this version. File reading is observed; automatic activation is not claimed.
- Native hook capture requires normal project/hook trust loading. --ignore-user-config did not emit hooks in the probe.
- Native recovery delivered four pending outage events once. Manual and automatic compaction preserve the task and reinject allowed context. A companion Python/public-API probe verified live revoke/re-authorisation with an unchanged bearer and client.
- The 1000-token threshold is a qualification override only: a second interactive turn repeatedly compacted and was interrupted; normal-settings resume succeeded. The reader holds transcripts over 8 MiB/20,000 records; host death before a hook can lose an unfinished turn.
- Checkout observations are optional local metadata and repository attachment is explicit. Automatic binding requires a durable installation ID; a changed installation holds old spools. Reusing one native ID after changing authenticated principals on the same gateway is not qualified; start a new native conversation.
- Structured TaskState and explicit cross-Session handoff use the public API. Captured compact hooks request server checkpoints and fresh caller-reported checkout metadata. Controlled replay qualifies this implementation; a new native vendor run and model task-quality result remain open.

### Claude Desktop — `captured`

Contract: MCP 2025-11-25 captured. Evidence level: `captured-protocol`.

Authentic fixtures:

- `crates/synveda-cli/fixtures/mcp/claude-desktop-probe.json` — captured-client-frames, SHA-256 `620ee4e366568e4b47196bd5ea948afd551d115484b89c24b5712d7eef413a43`
- `crates/synveda-cli/fixtures/mcp/claude-desktop-agent.json` — captured-client-frames, SHA-256 `26f22efbdebe0cd9d06c6979f602d9e5de3cd95c59b7667c55567457308a84ad`

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- Authentic discovery and tool-call frames are replayed, but MCP alone does not prove session capture or end semantics.

### Zed — `captured`

Contract: MCP 2025-11-25 captured. Evidence level: `captured-protocol`.

Authentic fixtures:

- `crates/synveda-cli/fixtures/mcp/zed.json` — captured-client-frames, SHA-256 `7dae2cfdc2f76d3d921c6d1cd8d9b2a1a64c62512ce859fed3950d688be2f113`

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- Authentic non-Anthropic tool frames are replayed, but no session lifecycle/capture contract is available.

### Windsurf — `configured`

Contract: not established. Evidence level: `not-run`.

Authentic fixtures:

- None. Configuration or an inspected vendor contract is not a captured client frame.

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- Documented config shape only; no authentic exchange or lifecycle run is claimed.

### Continue — `configured`

Contract: not established. Evidence level: `not-run`.

Authentic fixtures:

- None. Configuration or an inspected vendor contract is not a captured client frame.

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- Documented legacy JSON config shape only; use --print for YAML-only installations. No authentic run is claimed.

### LangGraph — `experimental`

Contract: LangGraph 1.2.25 with LangChain 1.5.2. Evidence level: `not-run`.

Authentic fixtures:

- None. Configuration or an inspected vendor contract is not a captured client frame.

Conformance:

- `session_creation`: not_run
- `event_delivery`: not_run
- `context_request_delivery`: not_run
- `capture`: not_run
- `session_end`: not_run
- `retry_idempotency`: not_run
- `skill_advertisement_activation`: not_run
- `tool_configuration`: not_run
- `cross_session_knowledge_reuse`: not_run
- `persisted_audited_outcomes`: not_run

Known limits:

- Not yet run with a live model. CI runs the example and a two-person handover against a real gateway with a scripted model, which is regression evidence only.
- Unpublished and async only. Tested with LangGraph 1.2.25 and LangChain 1.5.2; requires Python 3.11 or later.
- The application supplies each end user's bearer token and decides who may resume a thread. The adapter does not exchange tokens or check who resumes.
- Checkpoints hold the raw conversation, and tracing tools record the Knowledge given to the model. Protecting both is the application's job.
- Latency is measured only on one local host, with one client and two Knowledge items: the adapter added about 71 ms at p50 to a turn of two model calls and one tool call, nearly all of it waiting on about six gateway calls. Context runs slow as the Knowledge a Session can read grows.
- Remote runs on LangGraph Platform and LangGraph.js are not supported.
