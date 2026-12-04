# ADR-0163: Progressive context disclosure — a manifest is a ContextRun, an expansion is a re-authorised delivery, and every refusal looks the same

- **Status**: Accepted, amended 2026-11-16 by friendlier progressive disclosure
  and 2026-12-03 by expansion in another person's Session
- **Date**: 2026-11-09
- **Feature(s)**: Progressive context disclosure, Friendlier progressive disclosure,
  LangGraph memory adapter
- **Deciders**: sujitn

## Amendment (2026-11-16): entries a model can read, expansion that does not miss on an edit

A review of the delivered feature found that a manifest entry cost more tokens
than the body it named: about 108 tokens per entry against about 63 per pulled
body in the recorded LongMemEval comparison. Two UUIDs, a constant `kind` and
`channel`, and JSON keys made up most of each entry. Under the default
deterministic extractor, the title and the summary repeat the body's opening.
A pinned expansion missed after any edit and gave the agent no next step. An
entry's revision id, passed to `expand`, read like a forged id. Nothing told
the agent when to recall or expand. This amendment replaces decisions 2
(entry shape) and 5 (pin), and narrows decision 3's request:

1. **An entry is one plain line.** It reads
   `- <item id> · <type> · <sensitivity> · <title> — <description> · <cost>`.
   The cost reads `~N tokens` for an estimate and `N tokens` for an exact count.
   - The header states the channel once and says when to expand. Entries
     carry no `kind`, revision or channel.
   - When the stored summary begins with the title, the entry shows the
     summary alone, cut to the combined title and description bound. This
     avoids printing the same words twice.
   - The bounds, the no-model and no-clock rendering, and the
     authorised-only truncation are unchanged.
   - The manifest planner versions move to `v5`.
2. **Saved manifests replay by item.** Saved-delivery replay (ADR-0141)
   reads each entry's item id and maps it to the revision recorded in the
   run's private delivery lineage (ADR-0144). Replay refuses, with the
   existing content-free conflict, on:
   - an entry for an item the lineage does not hold;
   - a second entry for the same item;
   - a line that looks like an entry but does not parse.

   Manifests saved in the earlier JSON form refuse the same way and need a new
   idempotency key. That is the existing ADR-0141 outcome for unprovable
   receipts, not a compatibility path.
3. **Expansion serves the current revision and says when it moved.**
   - `resolve` is removed. Every served item is the current head, after the
     same fresh Cedar, lifecycle, validity and scope checks as before, so
     withdrawal, archive, Forget and supersession still read as
     `not_found_at_as_of`.
   - When `manifest_id` names a manifest that offered the item at a
     different revision, the item carries `revised_since_offer: true`.
   - The comparison uses only the revision that manifest offered to this
     Session, read from its private delivery lineage. It reveals nothing a
     reader could not already see: the offered revision was disclosed to
     them, and the head has just passed a fresh allow.
   - Items the manifest did not offer, and requests without a manifest,
     carry no flag.
   - Expansion event identity derives from the manifest and the sorted
     served revisions, and audit no longer records a resolve mode.
   - Historical bytes are still never served. This is the rejected option 4
     ("a distinct `changed` status after a fresh allow"), adopted as a flag
     because a status would hide the body the agent asked for.
4. **The agent is told when, and every miss has a next step.**
   - The MCP server instructions name `recall` and `expand` and give a
     short conditional rule for each.
   - Tool descriptions lead with purpose.
   - Every `not_found_at_as_of` line carries the same fixed recovery
     sentence, so it discloses nothing per item.
   - Text renderings show only the id `expand` accepts.
5. **A project can ask for a manifest.** The Claude Code adapter may send
   `disclosure: "manifest"` from project configuration. This is the request
   narrowing decision 1 already allows; it cannot widen a governed
   `manifest`. The console shows and proposes the governed
   `disclosure_mode`.

Still deferred:
- per-item size-based inlining, since full-mode items are still heavier than
  entries;
- per-manifest short handles, since `hashes_only` and `disabled` runs keep no
  addressable selection;
- a session-start map, which needs its own decision;
- per-prompt injection, which [ADR-0041](adr-0041-tiered-injection.md)
  decision 15 rejected; reopening it needs a new decision;
- authored pack entries, which need their own chunk, pin and refusal
  decision;
- a model-chosen, equal-budget evaluation on at least two models and a
  coding-task set, which needs model credentials and approved spend.

## Amendment (2026-12-03): expansion in another person's Session needs both people's access

Someone with `SessionWrite` can expand Knowledge in a Session another person
opened. The LangGraph adapter does this when one person resumes a run another
started (ADR-0165). Only the caller's access was checked, so an item that person
had lost access to could still shape an answer saved in their conversation. This
amendment adds to decision 3, for the expansion route only. A `restart` run still
rechecks recorded expansions for its caller alone, like the rest of its context.

1. **Both people must be able to read the item now.** When the caller did not open
   the Session, an item is served only if Cedar also allows `KnowledgeRead` to the
   person who did. The gateway takes that person from the Session, never from the
   request. It reads their groups, grants and relaxations from storage, as durable
   operations already do, so it needs no token from them.
2. **Doubt refuses.** Nothing is served when that person has no identity, has left,
   or is a service identity, whose token limits cannot be rebuilt. An item whose
   revision carries historical evidence is refused too, because that evidence is
   rechecked only for the caller.
3. **The refusal is the existing `not_found_at_as_of`.** The request, the response
   and expansion in one's own Session do not change.

Options considered:
- A request field naming the second person. It would let a caller ask what anyone
  can read.
- Leaving the check to the adapter. It holds only the caller's token.

Accepted trade-off: a caller who may write to a Session, and may read an item, can
learn whether the person who opened the Session may still read it.

## Context

A session-start ContextRun renders Knowledge bodies until its budget runs out.
`knowledge-query` returns full bodies with no budget, and fetching an exact id
is available only through the `SessionDiagnostics` evaluation lens. Nothing
records which assets an agent pulled after being offered them.

ADR-0041 built an index tier and ids-based recall. ADR-0078 deleted that route,
and ADR-0042's superseded note says `ids` and `as_of` have no successor and that
the ADR "is the specification of what has to come back". This decision is that
return, re-cut over ContextRun and immutable Knowledge.

The feature request was written against vocabulary the product has since
replaced (`inject`, `recall` routes, `observe`, Knowledge channels) and asks for
some outcomes that conflict with accepted decisions:

- Per-item `denied` and `not_found_at_as_of` statuses would distinguish outcomes
  that ADR-0041 decision 6, ADR-0084 decision 5 and ADR-0141 keep uniform. They
  also conflict with the request's own requirement that an unauthorised
  principal sees no trace of an asset, including in error messages.
- Resolving an id "against the manifest instant" would find a retracted asset,
  because it existed at that instant. The request also requires that it not be
  returned.
- Generated descriptions and summaries would add a model call to a read path
  that makes none, or an unreviewed derivative beside an immutable revision.
- Knowledge is not a channel member (technical plan section 2.2), and an
  unreviewed channel opens only through governed Configuration (ADR-0084
  decision 2).

## Decision

1. **A manifest is a ContextRun.** `POST /v1/sessions/{id}/context-runs` accepts
   `disclosure` of `full` or `manifest`. `ContextConfiguration` gains
   `disclosure_mode`, defaulting to `full` in every built-in template. A request
   may narrow `full` to `manifest` and never the reverse. The manifest id is the
   run id and its instant is the run's `as_of`. The existing governed
   `token_budget` and requested `budget_tokens` are the manifest budget; there
   is no second budget (ADR-0041 option 4). Candidate generation, per-candidate
   `KnowledgeRead` and first-fit selection are unchanged, and selections record
   `EntryTier::Index`.
2. **An entry is stored revision fields rendered shallow.** It carries the item
   and revision ids, Knowledge type, title and summary cut to fixed character bounds at a
   character boundary, channel label, sensitivity marker, and the body's cost
   under the run's counter, labelled as an estimate unless the encoding is exact.
   There is no model call and no clock read. A denied candidate leaves no entry,
   count or marker. `truncated` and the pointer to recall are computed only from
   authorised candidates, and the manifest exposes no policy-filtering flag.
   Caller-required revisions and restart evidence remain verbatim because the
   caller or the compaction contract asked for them. Authored pack bodies stay in
   the shared allowance and are not expandable; bringing them into the manifest
   needs its own decision. `manifest` ignores `optimization_mode` because an entry
   has no body to extract from, so `conservative` still applies to `full` runs,
   and an entry's cost is always the whole body's count.
3. **Expansion is a delivery.** `POST /v1/sessions/{session_id}/knowledge-expand`
   takes 1–32 unique `ids`, an optional `manifest_id` and `resolve`. It requires
   `SessionWrite` because it appends a Session event (decision 9), then a fresh
   `KnowledgeRead` per item and independently authorised sources. A full-depth
   recall appends nothing and so stays under `SessionRead`. Items return in
   request order. The response
   is capped at 512 KiB, filled first-fit in request order. The evaluation lens
   stays diagnostic. Knowledge has no attached files, so linked resources mean
   provenance, which is always returned, and there is no `include_resources`.
4. **There is one refusal.** Each item is `served`, `not_found_at_as_of` or
   `over_budget`. A missing, foreign-tenant, denied, above-tier, withdrawn,
   archived, erased, superseded or changed id gets the identical
   `not_found_at_as_of`, with no reason field. `over_budget` is emitted only
   after a fresh allow, so it discloses nothing new. An unknown manifest, or one
   belonging to another tenant or Session, is the same 404 as an unknown Session.
5. **A pin never resurrects content.** `resolve` is `pinned`, the default when a
   manifest is named, or `current`, the only mode without one. Pinned serves an
   item only when the revision the existing as-known read returns for the run's
   recorded creation instant is still the current head and
   that head is active and valid now. This is ADR-0141's saved-delivery rule. No
   historical bytes are
   served, so withdrawal, Forget and supersession always win. `current` serves
   the head after the same checks. Tool guidance tells agents to pass
   `manifest_id` only for ids taken from that manifest.
6. **Recall gains depth and stays current.** `knowledge-query` accepts `depth` of
   `summary` (default) or `full`. `summary` returns stored title, summary, type,
   sensitivity, revision address and authorised provenance. `full` is today's
   shape under the 512 KiB cap with an explicit `truncated`. There is no
   compatibility path for the changed default. Recall answers against current
   heads with its own `as_of`; it does not rewind to the manifest instant.
7. **Redaction happens once, at admission.** Every tier renders admitted revision
   text, so no read-time redactor or `redacted` status exists. Knowledge admission
   previously refused only `Secret` findings and stored PII. Every Knowledge
   command now applies the effective policy pack's redaction ladder (ADR-0021,
   ADR-0050), as packs and Session events do, across title, summary, body, tags,
   verification and revision metadata, source locators, revisions and metadata,
   and the reason a lifecycle command carries, because provenance is returned at
   L1 and L2 and a reason is retained in the governed change: `redact` scrubs before
   validation and hashing, and `quarantine` or `deny` refuses with rule
   identifiers only. Knowledge has always refused credentials, and the `standard`
   and `open-collaboration` packs set secrets to `redact`, so for Knowledge a
   pack's `redact` is raised to `quarantine` for `Secret` findings: a credential
   is refused on every pack and never scrubbed into a stored revision. Strings in metadata and source references that are wholly a
   UUID or RFC 3339 timestamp are not scanned, because the scanner misreads their
   digit groups as payment cards or phone numbers (the rule the Procedure and task
   state scanners already apply). A title and summary belong to one revision and
   one VedaFlow change, so they inherit its review and need no separate promotion
   or regeneration.
8. **Channels keep their existing meaning.** The universe is the existing
   `ConfigurationContextChannel` selection, and each entry carries that label. A
   request cannot widen it. Unreviewed candidates keep their unreviewed rendering
   and, having no revision to pin, are not expandable.
9. **Expansion evidence is a server-derived Session event.** Each expansion with
   a served item appends one immutable `context.knowledge_expanded` event naming
   the manifest, exact served items, revisions, hashes and tokens, never content.
   Its identity derives from the run and sorted revisions, so retries converge.
   Timeline reads apply the trace-retention mode a context run for the reader
   would record: the narrower of its home policy pack and the Configuration.
   Compaction needs no new hook or
   payload, because the Session ledger already holds what was expanded. A
   `restart` run reads recorded expansions newest first, bounded, re-reads at
   most 32 distinct expanded items, applies decisions
   3–5 under fresh Cedar and renders survivors verbatim inside the shared
   allowance.
   Feedback is not used: ADR-0084 decision 6 says retrieval creates no positive
   feedback, and `hashes_only` runs have no addressable selection. A full-depth
   recall is a query, so it appends no event and is outside the offered-versus-
   expanded ratio; its audit event records the depth, and the evaluation harness
   reports the full-depth recalls it issued beside that ratio.
10. **Audit is content-free and per act.** `session.context.composed` carries
    entry count, tier and addresses subject to retention. Expansion and recall
    record principal, tenant, depth or resolve mode, status counts and tokens
    returned, and served addresses only where that same effective retention is
    `full` or `redacted`. Refused ids are never listed
    (ADR-0041 decision 8).
11. **One new MCP tool.** `synveda mcp` advertises `expand` beside `recall` in
    both `--writes` modes, and `recall` gains `depth`. Expansion is a scoped
    Knowledge read by id, so it stays within ADR-0057's primitives. The block's
    legend describes the expansion marker without containing it (ADR-0041
    decision 12).
12. **Ranking is unchanged.** Expansion-derived inputs are deferred. Per-principal
    expansion frequency would be a cross-session behavioural profile; if adopted
    later it requires an explicit tenant Configuration opt-in.

## Options considered

1. **Extend ContextRun and add one expansion route (chosen).** It reuses the
   planner, Cedar seam, delivery record, event ledger and retention contract.
2. **A new manifest aggregate and session-start route.** It creates a second plan
   store and a second delivery surface to authorise and retain.
3. **Distinct `denied` and retraction statuses, as requested.** Agent ergonomics
   improve, but the status becomes an existence and access oracle.
4. **A distinct `changed` status after a fresh allow.** It leaks nothing but adds
   wire surface to save one retry in a rare case. Revisit if pinned misses matter.
5. **Serve the bytes known at the manifest instant.** This is literal snapshot
   consistency, and it would serve withdrawn or forgotten content.
6. **Model-written descriptions.** Rejected on the read path, and at write time
   they would be unreviewed text beside a reviewed revision.
7. **A read-time redactor on every tier.** It adds hot-path CPU and a second
   scrubbing outcome for one immutable revision.
8. **`referenced_by_agent` feedback or adapter-tracked expansions.** Feedback
   contradicts ADR-0084, and hooks cannot observe `synveda mcp` tool calls.

## Consequences

- Positive: session start can name more than it could carry, each tier is
  independently authorised, and the product gains a real offered-versus-pulled
  signal without new client state.
- Negative / accepted: `recall` defaults to summaries, which changes existing
  callers and evaluations. Manual Knowledge containing PII will be scrubbed or
  refused according to the effective policy pack. A pinned expansion misses after any edit
  until retried with `current`. An agent cannot tell why an id was refused.
  Response uniformity makes no timing claim. Revisions admitted before this
  change are not rescanned. Pack bodies remain in the shared allowance until
  authored assets become expandable.
- Reversal triggers: measured task quality falls against `full` on the same
  fixtures; pinned misses are a material share of expansions; authored packs
  dominate manifest budgets.

## Compliance notes

Cedar decides every tier afresh and no tier trusts an earlier one; ids are names,
never capabilities (ADR-0041 decision 5). All reads run in forced-RLS tenant
transactions. The new Session event type needs one additive migration and pinned
head; the feature adds no table. Knowledge admission is a protected-path change
inside the existing typed VedaFlow command. Configuration can narrow disclosure
and cannot bypass the PDP, RLS or audit. Audit and telemetry carry identifiers,
hashes, counts and closed vocabularies only.
