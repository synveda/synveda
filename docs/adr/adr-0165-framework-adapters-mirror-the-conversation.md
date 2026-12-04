# ADR-0165: Framework adapters mirror the conversation and keep no governed state

- **Status**: Accepted
- **Date**: 2026-12-03
- **Feature(s)**: LangGraph memory adapter, LlamaIndex memory adapter
- **Deciders**: sujitn

## Context

Agent frameworks such as LangGraph and LlamaIndex call memory from inside the
application process. The shipped adapters do not cover that case: they run as
hooks beside one developer's client, with that developer's login. A framework
application usually serves many users from one process and saves its own
conversation state.

ADR-0057 already makes a framework adapter the owner of Session writes, and
ADR-0106 supplies the base SDKs and explicit Session identity. Neither says what
an adapter may leave in the framework's own storage. Probes of LangGraph 1.2.25
with LangChain 1.5.2 on 2026-12-03 show why that matters:

- A bearer token passed as a string in `config["configurable"]` was saved in
  checkpoint metadata. The same token in runtime context was not.
- Context written to a graph state key was saved in the checkpoint tables. The
  same text added to the model request was not.
- The end-of-run hook did not fire for an interrupted or failed run. The hook
  after a model call could also wait until the run resumed, possibly as another
  user. Wrapping the model call avoided both.
- A thread paused by one user and resumed by another ran its remaining tool and
  model calls as the second user.
- When an error stopped a resumed run before its tool ran, that person's edit to the
  tool call stayed saved. The next person to approve ran the edited call.

A gateway test on the same day, with the standard policy pack, covered that second
user, a workspace member:

- They could append to the first user's Session. Audit named them, and the same
  event sent again by the first user was a duplicate.
- Their own context run in that Session returned their private Knowledge. Reading the
  first user's context run instead listed only the selected items both may read.

LlamaIndex (`llama-index-core` 0.14.26) differs in two ways. Its messages carry no
ID, and a memory block receives messages only when they are flushed from the
short-term buffer, so a short conversation never reaches it.

Governed Knowledge in a checkpoint is out of reach of revocation, erasure and
audit.

## Decision

Each framework gets one thin package over the base SDK. It copies the
conversation to a Synveda Session and supplies context for each model call. The
framework keeps its own execution state, and the adapter puts no credential or
Knowledge in it. Session-store adapters for agent SDKs are outside this decision
and still choose per SDK.

1. **One package per framework.** It lives in `adapters/<framework>` and depends
   on the base SDK and that framework. Framework types stay inside the package,
   and the base SDK gains no lifecycle logic. Adapters share one fixture set
   from the start. Shared code waits for a second adapter to show what is common.
2. **The caller's identity, per run.** The application passes an SDK client
   built with the end user's bearer provider, through a channel the framework
   does not save. The gateway derives the tenant from the token. The adapter
   does not parse tokens, exchange them or fall back to another identity.
3. **One conversation per user is one Session.** The adapter opens it as the
   calling user, with the framework's conversation ID as the external session
   ID. It ends the Session or requests Capture only where the framework exposes a
   real end of conversation. Otherwise the application does. The end of one run
   is not the end of a conversation.
4. **Context lasts for one model call.** It comes from a context run and goes
   into the model request, never into saved state. The same holds for Knowledge
   the adapter's own tools look up. Results from a co-configured MCP server are
   ordinary tool messages, which the framework saves.
5. **Where a framework lets several people run one conversation**, for example to
   approve a paused run, the application decides who may.
   - A message belongs to the user whose question it answers and is recorded in
     that user's Session, whoever runs that step. Cedar decides whether the runner
     may write there, and audit names them. If the runner is refused or cannot be
     checked, their approval or edit is discarded, so whoever resumes next cannot carry
     it out. A message whose question has no known
     sender is not recorded.
   - Someone who resumes another user's turn gets context only from Knowledge
     revisions already selected for that user which they may read too. Someone else's own
     question in the conversation gets none. Otherwise answers drawn from one
     person's Knowledge would be saved where another can read them.
6. **Each message is recorded once, as it appears.** Recording does not wait for
   the run to finish or the buffer to flush. Event IDs come from stable message
   IDs, so a retry or resume that keeps them adds nothing twice. Where the framework has no
   message ID, the adapter assigns one and keeps it with the message.
7. **Failures are visible.** A refused identity or permission fails the run. An
   unreachable gateway means no Synveda context and a warning, with recording
   retried on that person's next turn. A message the gateway refuses for good, such as
   erased content, is left out with a warning while the Session is open. There is no
   local memory fallback.

## Options considered

1. **Mirror the conversation (chosen).** Uses existing public operations and
   leaves resume to the framework.
2. **Implement the framework's key-value store**, such as LangGraph's
   `BaseStore`. Callers expect to read back what they just put, under their own
   key. A Synveda write may wait for review and gets a server ID, so the adapter
   would break that contract or bypass review. A read-only version is possible: in
   LangGraph 1.2.25 a shared store can identify the calling user inside a run. It
   is deferred because it helps only code that already reads the store and never
   writes to it, and the adapter's own query covers new code.
3. **Be the framework's session store.** Redaction means Synveda cannot promise
   to return exactly what was written, which resume needs.
4. **Build a framework-neutral adapter library first.** There is no second
   adapter yet to show what belongs in it.
5. **Record each message under the person who ran that step.** An approval would
   split one exchange across two Sessions, and Capture runs per Session.
6. **A Session handoff to the approver.** It carries task state to a Session that
   lacks the conversation. Here the framework already supplies the conversation.
7. **Rely on MCP tools alone.** They work today, but the model decides whether
   to call them, and a stdio server carries one login.

## Consequences

- Positive: LlamaIndex and later frameworks follow the same identity, storage
  and recording rules, each through its own hooks. No core crate changes.
- Accepted trade-off: code written against a framework's generic store does not
  become governed by swapping the store.
- Accepted trade-off: the framework's checkpoint still holds the raw
  conversation, including material Synveda redacts. Protecting it remains the
  application's job.
- Accepted trade-off: after someone else resumes a run, the model loses Knowledge
  only the original user may read.
- Accepted trade-off: if the original user loses access to an item while a run is paused,
  the resumed turn can still use the revision they were given. The gateway cannot check
  one person's access with another's token.
- Accepted trade-off (2026-12-04): after an outage, whoever resumes a turn also sends the
  original user's unsent messages, so audit names the sender and not the writer. If only
  the writer could send them, some would be recorded out of order, or never if that person
  does not return.
- Accepted trade-off: text an approver types is saved as a tool result in the original
  user's Session. If a reply repeats it, Capture can propose it as the original user's
  preference. It is a candidate first, not Knowledge.
- Accepted trade-off: anyone the application lets into a conversation can read
  answers drawn from the original user's Knowledge, and can reject a pending action.
  The framework saves their comment before the adapter can check them.
- Accepted trade-off: tracing tools record model input, so they hold delivered
  context. Where traces go is also the application's decision.
- Reversal triggers: a named user has code that reads the generic store and can
  accept a store that refuses writes; or people without permission to write to the
  Session must be able to approve.

## Compliance notes

No change to Cedar, RLS, VedaFlow or audit. Every call uses the end user's
bearer through the public API. Session audit already records the external
session ID, so an auditor can trace a run from the framework's conversation ID.
