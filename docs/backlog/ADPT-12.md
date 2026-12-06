# ADPT-12: LangGraph memory adapter

## Problem and evidence

A LangGraph application can reach Synveda today only by loading the `synveda mcp`
tools. Nothing supplies context before the model runs and nothing records the
conversation, so memory depends on the model choosing to call a tool. A stdio
MCP server also carries one login, which does not suit a service with many users.

The public API already has the operations an adapter needs, and the
[Python SDK](ADPT-4.md) exposes them: open a Session, append events, create a
context run, query and expand Knowledge, request Capture and end the Session.

Probes on 2026-12-03 against LangGraph 1.2.25 and LangChain 1.5.2 set the design
constraints in [ADR-0165](../adr/adr-0165-framework-adapters-mirror-the-conversation.md).
They also showed that:

- message IDs are unique and survive later turns when the agent has a
  checkpointer, but change when the caller resends history without one;
- middleware can detect a missing thread ID but not a missing checkpointer;
- `create_react_agent` is deprecated in favour of `langchain.agents.create_agent`,
  whose middleware is the seam to use;
- `synveda-sdk` resolves in one environment with these versions, and with
  `llama-index-core` 0.14.26.

## Scope

1. Add a `synveda-langgraph` package beside the existing client adapters, over
   `synveda-sdk`, for one pinned LangGraph and LangChain release. It is async
   only, like the SDK.
2. Provide agent middleware that does three things:
   - **Name the turn's owner.** Graph state records who asked the question, and the
     question itself. Everything up to the next question belongs to that person, even
     if summarisation rewrites the history. This needs no I/O. The application lists
     this middleware first. Otherwise a failure in another middleware can leave a
     question with no known sender, and it is not recorded.
   - **Supply context.** Before each model call, request a context run for the
     question and add the result to that request. Calls within one turn reuse the
     idempotency key, so they replay one context run. If the gateway says the saved
     delivery is no longer admissible, retry once with a new key.
   - **Record messages.** Around each model call, append new messages to the owner's
     Session. `after_model` can run late when approval middleware pauses the run.
     When the run ends, append what is left, because a tool result can be the last message.
     Graph state keeps the Session ID and the unsent events, because the gateway
     accepts a repeat only if it is identical. An outage's backlog goes out on that
     person's next turn.
3. Expose the same steps as functions for graphs built by hand with `StateGraph`.
4. Provide a read-only `recall` tool over the Session's Knowledge query, for the
   application to add to its agent. Its saved result holds only Knowledge IDs, which the
   middleware expands before each model call for the rest of that turn.
5. Let a different user resume a paused run:
   - **Permission.** Before an approved tool runs, send the recorded question again
     with the second user's token. The gateway answers that it is a duplicate, or
     refuses. A refusal is saved as the tool's result, so the refused approval or edit
     cannot be used by whoever resumes next, and the run then fails. An unreachable
     gateway also counts as a refusal. LangChain saves a typed rejection or reply
     itself, so that text stays in the thread.
   - **Recording.** The rest of the turn goes to the original user's Session, written
     with the second user's token.
   - **Context.** Graph state keeps only the context run's ID. Read with the second
     user's token, that run lists only the selected items they may see. Expand those,
     up to 32 items and the run's token budget. The gateway serves an item only while
     the original user may read it too.
   - **Their own questions** go to their own Session, with no Synveda context or
     `recall`.
6. Refuse a run, with a clear error, when it has no thread ID, when the application
   has ended the owner's Session for that thread, or when a newly opened Session's
   principal is not the user the application named.
7. Return a user's Session ID for a thread, so the application can request Capture or
   end the Session.
8. Ship a runnable example and a registry entry. The registry accepts only
   `plugin` and `mcp` connections, so this needs an ADR-0098 amendment that adds
   a kind for libraries.

The [adapter README](../../adapters/langgraph/README.md) shows the intended use.
`user_id` is the token subject. It names the turn's owner even when the gateway is
unreachable, and is checked against the principal of any Session opened for them. An
approver resumes the thread with their own `SessionBinding`.

## Non-goals

- Replacing LangGraph checkpointers, or implementing `BaseStore` (ADR-0165). The
  owner confirmed on 2026-12-03 that no existing code reads from it.
- Deciding who may resume or read a thread. The application does.
- Later enhancements, each needing a named use: approval by someone who may not
  write to the Session, Synveda context for a second user's own questions, and a
  read-only `BaseStore`.
- Token exchange or service-identity switches in the adapter. The application
  supplies the bearer, and the gateway classifies service credentials.
- Tenant or scope arguments. The tenant comes from the token and the scope from
  the workspace and project.
- Reading Knowledge as of a past time. The Session query has no such parameter.
- Client-side filtering, redaction, ranking or embedding.
- LangGraph.js, and remote runs on LangGraph Platform, where a bearer provider
  cannot be passed as an in-process object.

## Architecture seam

The package is a public-API client. LangGraph and LangChain types stop at its
boundary and map to Session events, context runs and Knowledge results. Mapping
and batching are pure functions; only the middleware performs I/O. The adapter
owns Session writes, so a co-configured `synveda mcp` runs with `--writes host`
(ADR-0057). The one core change is the second-person check in Knowledge expansion.

## Acceptance criteria

- A pinned real example records a conversation in one thread. After Capture and
  approval, a later thread receives that Knowledge, with its exact revision, and
  the model calls no tool.
- Two users with different grants ask the same question and receive only what
  each may read.
- A second user approves and resumes a paused run. The original user's Session
  holds the question, the tool call, its result and the answer. Audit names the
  second user for what they wrote. Their model calls receive the Knowledge both may
  read, and nothing private to either.
- An approver who may not write to that Session is refused. The approved tool has
  not run, and a later approver cannot run the refused person's edit of it.
- The bearer token appears in no checkpoint or trace. Delivered context appears
  in no checkpoint. The documentation says that traces include it.
- Interrupted, resumed, failed and restarted runs record each message with a known
  owner exactly once.
- A missing, expired or refused credential fails the run. With the gateway
  unreachable, the run completes within the configured timeout with no Synveda
  context and a visible warning.
- The adapter and `synveda mcp --writes host` together record each turn once.
- The context step's added latency is measured against the local context budget
  in the product direction document and reported with its test conditions.

## Required tests

- Message-to-event mapping, including tool calls and results, the 200-event
  batch limit and the 64 KiB payload limit.
- Shared thread-to-Session fixtures, reusable by the [LlamaIndex](ADPT-6.md)
  and [Microsoft Agent Framework](ADPT-7.md) adapters.
- Checkpoint scans for the token and context text with the SQLite and PostgreSQL
  checkpointers, and trace scans for the token. Each scan has a positive control.
- Interrupt, resume, tool failure, summarisation, restart and cancellation.
- Handover between two users, including a second user's run that fails on their
  credential or in another middleware. LangGraph saves their input before any
  middleware runs, and it must not be recorded as the first user's.
- Secret-bearing messages that the gateway redacts, quarantines or refuses.
- Cross-tenant, revoked-grant and unreadable-item cases in Synveda's existing
  security suites, so a server change that breaks them fails Synveda's CI.
- A database-backed end-to-end run and a real package install.

## Rollout and rollback

Ship context, recording and resume first, then `recall`. Release as experimental
for one pinned version set and promote it after the real example passes under the
support-registry rules in ADR-0098. Rollback withdraws that version from the
support matrix. Recorded Sessions and Knowledge stay governed.

## Dependencies

The [Python SDK](ADPT-4.md) must be published before this package can be. A
second user gets no context when trace retention is disabled, because the context run
then lists no selections.

`adapters/langgraph` implements every scope item, with a hashed dependency lock and a
runnable example. The registry lists it as `experimental` under the 2026-12-05 amendment to
ADR-0098, which defers how a library is promoted until a live-model run exists. The SDK job
in CI runs its tests, again through a hand-built `StateGraph`, and, with a scripted model,
the real-gateway tests and the example. With the fake gateway, SQLite and PostgreSQL
checkpointers and a LangSmith tracer that records uploads without sending them, the tests
scan what each keeps from a turn with context, a lookup, a second person's approval and an
outage, and from runs that fail on a refused or expired credential. No bearer token appears
in any of them. Checkpoints keep no supplied Knowledge; traces keep it, as the README warns.
Every scan finds a token placed in the conversation, and the checkpoint scans also find
Knowledge placed there. CI scans PostgreSQL in a pinned PostgreSQL 17.11 service. Against the
real gateway, the two-person handover keeps its thread in a SQLite checkpointer and traces
every invocation: neither holds any of the three people's real bearer tokens, checkpoints
hold none of the Knowledge supplied, and both hold every question asked.

The adapter was timed on 2026-12-06 with turns that each ask one question: the model looks
something up and then answers, so a turn makes two model calls and one tool call. Conditions:
the gateway router in-process over loopback, built with the optimised `ingest-load` profile
(with symbol stripping off, because the stripped build of a macro library failed to load on
this host); PostgreSQL 17.11 with pgvector 0.8.7 in the database fixture's container; the
deterministic embedder; two Knowledge items; one client asking in sequence from Python 3.11
with LangGraph 1.2.25 and LangChain 1.5.2; an Apple M5 Max (18 cores, 36 GB) on AC power,
with OrbStack at 18 vCPU and 16 GiB. Nearest-rank percentiles in milliseconds, with a p99
only from 100 samples or more:

| Timed | n | p50 | p95 | p99 | max |
| --- | --- | --- | --- | --- | --- |
| A later turn in one thread, with the adapter | 299 | 85.1 | 119.0 | 141.4 | 151.9 |
| Of that turn, waiting on the gateway | 299 | 72.7 | 102.2 | 111.0 | 129.2 |
| A turn without the adapter | 300 | 7.7 | 13.3 | 41.4 | 44.0 |
| The first turn in a new thread, on a new client | 31 | 86.6 | 125.9 | — | 138.3 |
| A context-run call that composes the run | 330 | 28.5 | 39.3 | 47.0 | 52.0 |
| A context-run call that replays it | 330 | 18.2 | 27.6 | 37.4 | 46.0 |

The adapter adds about 77 ms to a turn at p50. Nearly all of it is waiting on about six
gateway calls, made one after another; the rest is a few milliseconds of work in the process.
An earlier run of the same size had a turn p99 of 177 ms and a maximum of 325 ms, so the tail
is not stable at this size. Over 300 turns on one thread the median turn rose from 76 to 92 ms.
About half of that is LangGraph's own: without the adapter its turn rose from 3 to 12 ms as the
checkpointer saved the longer conversation. The gateway wait rose from 70 to 75 ms, and the
adapter scans every message for looked-up items at each model call. All 330 questions
composed distinct context runs, and each turn's second call replayed its own.

The context-run calls stayed within the ContextRun budget (p99 below 150 ms), but with one
client, no other load and two Knowledge items. Under the 1x load in
[capacity](../CAPACITY.md), small corpora had a ContextRun p99 of 179 ms, and a tenant of 1,000
shared items has a ContextRun p50 near 0.7 s. The test runs a small sample in CI and asserts
only its shape. Next:

1. Run the example with a live model. On 2026-12-05 this environment had no model credential
   and no running gateway. The run needs a provider and key for `MODEL`, approved spend, a
   current `synveda` CLI signed in to a gateway, and someone to accept the decision in the
   console between the two conversations. Then decide what the run leaves as registry
   evidence.
2. Bound the unsent backlog, let the application send it without another turn, and wait out
   an outage once per run instead of at each call.
3. Limit the total text that several lookups can add while one question is answered, and
   leave out what the context run already supplied.
4. Decide whether a turn must wait for each of its six gateway calls, and stop scanning every
   message for looked-up items at each model call.

Two gateway changes would remove workarounds in the adapter: an outcome per event for
erased content, and a rendered, budgeted block from Knowledge expansion. In the adapter,
timing a tool result when the tool returns, not when it is collected, would let a
hand-built graph drop the `record_tool_results` node.

The owner decided on 2026-12-03 that another person can resume a paused run, that
their part may use Knowledge both people may read, and that they must be able to write
to the original user's Session. The standard pack refuses viewers and reviewers. On
2026-12-04 the owner accepted that, after an outage, whoever resumes a turn also sends the
original user's unsent messages. Still to decide:

- whether async only and Python 3.11+, both inherited from the SDK, are enough;
- whether a supervisor with worker agents requests context once or per worker;
- whether remote LangGraph Platform runs matter enough for a later slice.
