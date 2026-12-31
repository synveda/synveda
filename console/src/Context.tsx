/**
 * One explainable context plan (ADR-0084).
 *
 * This page renders only the generated detail response. It never follows a
 * Knowledge or source address behind the gateway, and it never derives a
 * denied count from missing rows: exact candidates, selections and evidence
 * have already been freshly decided by the context API. A policy gap is the
 * one aggregate sentence that API permits.
 */

import { useEffect, useState } from "react";

import { idempotencyKey, request, type Answer } from "./client.mjs";
import { ForecastNote, useForecasts } from "./Forecast.js";
import {
  FEEDBACK_TYPES,
  canGiveFeedback,
  candidateForSelection,
  excludedCandidates,
  feedbackBody,
  feedbackLabel,
  reasonLabel,
  retentionDescription,
  revisionOf,
  scorePercent,
  scoresOf,
  selectionState,
  type FeedbackType,
} from "./context.mjs";
import { invalidate, Loaded, useQuery, useRefresh } from "./Query.js";
import { Link } from "./Router.js";
import { PageHeading, useApp } from "./Shell.js";
import { whenOf } from "./people.mjs";
import { hrefOf } from "./routes.mjs";
import { runDescription, runStateOf, runTitle, statusLabel } from "./sessions.mjs";
import type {
  ContextCandidateView,
  ContextHealthEvidence,
  ContextFeedbackView,
  ContextGraphStepView,
  ContextRunDetailView,
  ContextRunListView,
  ContextRunView,
  ContextPreviewView,
  ContextSelectionView,
  KnowledgeSourceView,
  MeView,
  SessionList,
  SessionView,
} from "./generated/api.js";

/** Core Context journey: choose a visible Session, request, then inspect. */
export function Context() {
  const { me, project } = useApp();
  return (
    <>
      <PageHeading route="context" />
      {project ? (
        <ContextWorkbench me={me} projectId={project.id} />
      ) : (
        <section>
          <h2>Select a project</h2>
          <p className="muted">
            Context is requested for a Session in one selected project. Choose a project above;
            no tenant-wide fallback is inferred.
          </p>
        </section>
      )}
    </>
  );
}

function ContextWorkbench({ me, projectId }: { me: MeView; projectId: string }) {
  const sessionsKey = `context/sessions/${projectId}`;
  const runsKey = `context/runs/${projectId}`;
  const sessions = useQuery(sessionsKey, () =>
    request("list_sessions", { query: { project_id: projectId, limit: "50" } }),
  );
  const runs = useQuery(runsKey, () =>
    request("list_context_runs", { query: { project_id: projectId, limit: "12" } }),
  );
  const refreshSessions = useRefresh(sessionsKey);
  const refreshRuns = useRefresh(runsKey);
  const [created, setCreated] = useState<ContextRunView | null>(null);

  return (
    <>
      <section className="workbench-section">
        <h2>Request context</h2>
        <p className="muted">
          Synveda composes policy-visible Knowledge for an existing Session. The governed
          configuration may narrow the requested budget or sensitivity.
        </p>
        <Loaded<SessionList>
          entry={sessions}
          what="sessions available for context"
          onRetry={refreshSessions}
        >
          {(body) => (
            <ContextRequestForm
              key={projectId}
              me={me}
              sessions={body.sessions}
              onCreated={(run) => {
                setCreated(run);
                invalidate(runsKey);
              }}
            />
          )}
        </Loaded>
      </section>

      {created ? (
        <section className="workbench-result" aria-live="polite">
          <div className="result-heading">
            <div>
              <span className="eyebrow">Returned context</span>
              <h2>{created.query ?? "Session context"}</h2>
            </div>
            <span className={`tag ${created.completion_status === "completed" ? "done" : "warn"}`}>
              {created.completion_status}
            </span>
          </div>
          <p className="muted">
            {created.tokens} {created.token_count_kind === "exact_encoding" ? "encoding tokens" : "estimated tokens"} · {created.selection_count} selected revisions · trace {created.trace_retention_mode}
          </p>
          <ContextRunDetail contextRunId={created.id} embedded />
        </section>
      ) : null}

      <section className="workbench-section">
        <h2>Recent context</h2>
        <Loaded<ContextRunListView> entry={runs} what="recent context" onRetry={refreshRuns}>
          {(body) => <ContextRunRows rows={body.runs} />}
        </Loaded>
      </section>
    </>
  );
}

function ContextRequestForm({
  me,
  sessions,
  onCreated,
}: {
  me: MeView;
  sessions: SessionView[];
  onCreated: (run: ContextRunView) => void;
}) {
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [budget, setBudget] = useState("");
  const [sensitivity, setSensitivity] = useState("");
  const [tokenizer, setTokenizer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ContextPreviewView | null>(null);
  const selected = sessions.find((session) => session.id === sessionId) ?? null;
  // At the selected run's own scope; an inherited project has no anchor.
  const forecasts = useForecasts(
    sessions.map((session) => session.scope_id),
    ["session.write"],
  );
  const write = forecasts.at(selected?.scope_id, "session.write");
  const mayRequest = write === "allowed";

  useEffect(() => {
    if (!sessions.some((session) => session.id === sessionId)) {
      setSessionId(sessions[0]?.id ?? "");
    }
  }, [sessionId, sessions]);

  if (sessions.length === 0) {
    return (
      <p className="muted">
        No policy-visible Session exists in this project yet. An agent opens Sessions; the
        console does not create a run that never ran.
      </p>
    );
  }

  const requestBody = () => ({
    ...(query.trim() ? { query: query.trim() } : {}),
    ...(budget ? { budget_tokens: Number(budget) } : {}),
    ...(sensitivity ? { max_sensitivity: sensitivity } : {}),
    ...(tokenizer ? { tokenizer_encoding: tokenizer } : {}),
  });

  const previewCurrent = async () => {
    if (!selected || !mayRequest) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    const answer = await request("preview_context", {
      path: { session_id: selected.id },
      body: requestBody(),
    });
    setBusy(false);
    if (answer.kind === "ok") {
      setPreview(answer.body);
    } else {
      setError(answer.kind === "unauthenticated" ? "Your session expired before preview." : answer.message);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !mayRequest) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    const answer = await request("create_context_run", {
      path: { session_id: selected.id },
      body: requestBody(),
      idempotencyKey: idempotencyKey(),
    });
    setBusy(false);
    if (answer.kind === "ok") {
      setPreview(null);
      onCreated(answer.body);
    } else {
      setError(
        answer.kind === "unauthenticated"
          ? "Your session expired before context was requested."
          : answer.message,
      );
    }
  };

  return (
    <form className="context-request" onSubmit={(event) => void submit(event)}>
      <label>
        <span>Session</span>
        <select value={sessionId} disabled={busy} onChange={(event) => { setSessionId(event.target.value); setPreview(null); }}>
          {sessions.map((session) => (
            <option key={session.id} value={session.id}>
              {runTitle(session)} · {statusLabel(runStateOf(session, Date.now()))} · {runDescription(session)}
            </option>
          ))}
        </select>
      </label>
      <label className="wide-field">
        <span>Task or query</span>
        <textarea
          rows={3}
          value={query}
          disabled={busy}
          placeholder="What should the agent know for this task?"
          onChange={(event) => { setQuery(event.target.value); setPreview(null); }}
        />
      </label>
      <label>
        <span>Token budget <span className="muted">(optional)</span></span>
        <input
          type="number"
          min={1}
          max={4294967295}
          step={1}
          inputMode="numeric"
          value={budget}
          disabled={busy}
          placeholder="Governed default"
          onChange={(event) => { setBudget(event.target.value); setPreview(null); }}
        />
      </label>
      <label>
        <span>Text encoding <span className="muted">(optional)</span></span>
        <select value={tokenizer} disabled={busy} onChange={(event) => { setTokenizer(event.target.value); setPreview(null); }}>
          <option value="">Receiving model unknown · estimate</option>
          <option value="o200k_base">o200k_base · exact local text count</option>
        </select>
      </label>
      <label>
        <span>Maximum sensitivity <span className="muted">(optional)</span></span>
        <select value={sensitivity} disabled={busy} onChange={(event) => { setSensitivity(event.target.value); setPreview(null); }}>
          <option value="">Governed default</option>
          <option value="public">Public</option>
          <option value="internal">Internal</option>
          <option value="confidential">Confidential</option>
          <option value="restricted">Restricted</option>
        </select>
      </label>
      <div className="form-actions wide-field">
        <button type="button" disabled={busy || !mayRequest} onClick={() => void previewCurrent()}>
          {busy ? "Planning…" : "Preview context"}
        </button>
        <button type="submit" disabled={busy || !mayRequest}>
          {busy ? "Requesting…" : "Request context"}
        </button>
        {write === "denied" ? (
          <span className="muted">
            Your current capability forecast does not offer session.write at this Session&rsquo;s
            scope. The gateway remains authoritative.
          </span>
        ) : (
          <ForecastNote state={write} what="request context" onRetry={forecasts.retry} />
        )}
      </div>
      {error ? <div className="banner error wide-field" role="alert">{error}</div> : null}
      {preview ? (
        <section className="wide-field" aria-live="polite">
          <h3>Preview only</h3>
          <p className="muted">No ContextRun delivery or provider request was recorded.</p>
          <p>Host allowance: {preview.host_allowance
            ? `${preview.host_allowance.remaining_tokens} remaining encoding tokens · caller reported`
            : "unknown"}</p>
          <p>{preview.optimization_mode} · {preview.tokens} {preview.token_count_kind === "exact_encoding" ? "encoding tokens" : "estimated tokens"} / {preview.budget_tokens} budget · {preview.selected.length} visible selected · {preview.omitted.length} visible omitted</p>
          <p className="muted">{preview.observed_usage_status}. {preview.overhead_note}</p>
          {preview.policy_exclusion_message ? <p className="muted">{preview.policy_exclusion_message}</p> : null}
          <details className="technical-details">
            <summary>Sources, omissions and rendered text</summary>
            <ul>
              {preview.selected.map((source, index) => <li key={`selected-${index}`}>{source.knowledge_revision_id ?? source.capture_candidate_id ?? source.source_content_hash} · {source.reason_codes.includes("excerpt") ? "exact excerpt" : "selected"}{source.required ? " · required" : ""}{source.source_body_byte_span ? ` · bytes ${source.source_body_byte_span.join("–")}` : ""}</li>)}
              {preview.omitted.map((source, index) => <li key={`omitted-${index}`}>{source.knowledge_revision_id ?? source.capture_candidate_id ?? source.source_content_hash} · omitted: {source.omission_reason ?? "reason unavailable"}</li>)}
              {preview.authored_packs.map((pack) => <li key={pack.chunk_id}>Context pack {pack.chunk_id} · {pack.presentation}</li>)}
            </ul>
            <pre className="context-rendered">{preview.rendered}</pre>
          </details>
        </section>
      ) : null}
    </form>
  );
}

function ContextRunRows({ rows }: { rows: ContextRunView[] }) {
  if (rows.length === 0) {
    return <p className="muted">No policy-visible context has been requested for this project.</p>;
  }
  // A listing never carries a run's size, counts or Skills; its zeros are
  // placeholders until the run's own read re-checks them.
  return (
    <>
      <p className="muted">Open a run to see its size and selections, checked against your current access.</p>
      <ul className="sessions compact-list">
        {rows.map((run) => (
          <li key={run.id}>
            <Link href={hrefOf("context-run", { context_run_id: run.id })} className="row">
              <strong>{run.query ?? "Session context"}</strong>{" "}
              <span className={`tag ${run.completion_status === "completed" ? "done" : "warn"}`}>
                {run.completion_status}
              </span>
              <span className="muted">
                {whenOf(run.created_at)} · trace {run.trace_retention_mode.replaceAll("_", " ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ContextInspector({ contextRunId }: { contextRunId: string }) {
  return (
    <>
      <PageHeading route="context-run" />
      <ContextRunDetail contextRunId={contextRunId} />
    </>
  );
}

function ContextRunDetail({
  contextRunId,
  embedded = false,
}: {
  contextRunId: string;
  embedded?: boolean;
}) {
  const cacheKey = `context-runs/${contextRunId}`;
  const entry = useQuery(cacheKey, () =>
    request("get_context_run", { path: { id: contextRunId } }),
  );
  const retry = useRefresh(cacheKey);
  return (
    <Loaded<ContextRunDetailView> entry={entry} what="this context run" onRetry={retry}>
      {(detail) => <Inspector detail={detail} cacheKey={cacheKey} embedded={embedded} />}
    </Loaded>
  );
}

function Inspector({
  detail,
  cacheKey,
  embedded,
}: {
  detail: ContextRunDetailView;
  cacheKey: string;
  embedded: boolean;
}) {
  const { run } = detail;
  const exclusions = excludedCandidates(detail.candidates);
  const policyMessage = detail.policy_exclusion_message ?? run.policy_exclusion_message;
  return (
    <article className="context-inspector">
      <p>
        <Link href={hrefOf("session", { session_id: run.session_id })}>← Session timeline</Link>
      </p>
      {embedded ? null : (
        <header className="context-run-heading">
          <div>
            <span className="eyebrow">Context run {run.id}</span>
            <h2>{run.query ?? "Task text not retained"}</h2>
          </div>
          <span className="tag done">{run.completion_status}</span>
        </header>
      )}

      <div className="banner" role="status">
        {retentionDescription(run.trace_retention_mode)}
      </div>
      {policyMessage ? (
        <div className="banner warning" role="status">
          {policyMessage} No hidden candidate address, title, reason or count is shown.
        </div>
      ) : null}

      <TaskAndRendered run={run} withheld={detail.delivery_withheld} />
      <ContextHealth detail={detail} />
      <Selections
        detail={detail}
        cacheKey={cacheKey}
      />
      <RunFacts run={run} withheld={detail.delivery_withheld} />
      <Exclusions run={run} candidates={exclusions} />
      <FeedbackHistory feedback={detail.feedback} />
    </article>
  );
}

function ContextHealth({ detail }: { detail: ContextRunDetailView }) {
  return (
    <section>
      <h3>Context health</h3>
      <p className="muted">Observed evidence and next actions, assessed {whenOf(detail.health.assessed_at)}. Unknown coverage is explicit.</p>
      <ul>
        {detail.health.findings.map((finding) => {
          const revisionLink = finding.action === "inspect_revision" && finding.knowledge_item_id;
          const destination = revisionLink
            ? `${hrefOf("knowledge-item", { knowledge_id: finding.knowledge_item_id! })}${finding.knowledge_revision_id ? `#revision-${finding.knowledge_revision_id}` : ""}`
            : finding.action === "inspect_candidate"
              ? hrefOf("learnings")
              : finding.action === "request_current_context"
                ? hrefOf("context")
                : hrefOf("session", { session_id: detail.run.session_id });
          return (
            <li key={finding.dimension}>
              <strong>{finding.dimension}</strong>{" "}
              <span className={`tag ${finding.status === "needs_attention" ? "warn" : ""}`}>{finding.status.replaceAll("_", " ")}</span>
              <p>{finding.explanation}</p>
              <p className="muted">Observed {whenOf(finding.observed_at)} · <Link href={destination}>{finding.action.replaceAll("_", " ")}</Link></p>
              {finding.evidence && <HealthEvidence evidence={finding.evidence} />}
            </li>
          );
        })}
      </ul>
      <details>
        <summary>Pipeline observations</summary>
        <dl className="facts">
          {detail.health.pipeline.map((stage) => (
            <div key={stage.stage}>
              <dt>{stage.stage.replaceAll("_", " ")} · {stage.status.replaceAll("_", " ")}</dt>
              <dd>{stage.explanation}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}

function HealthEvidence({ evidence }: { evidence: ContextHealthEvidence }) {
  const [answer, setAnswer] = useState<Answer<unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  async function inspect() {
    setBusy(true);
    let result: Answer<unknown>;
    switch (evidence.kind) {
      case "source": result = await request("get_source", { path: { project_id: evidence.project_id, source_id: evidence.source_id } }); break;
      case "conflict": result = await request("get_knowledge_conflict", { path: { id: evidence.conflict_set_id } }); break;
      case "proposal": result = await request("get_proposal", { path: { id: evidence.proposal_id } }); break;
      case "outcome": result = await request("get_session_event", { path: { session_id: evidence.session_id, event_id: evidence.event_id } }); break;
      case "evaluation": result = await request("get_procedure_evaluation", { path: { attempt_id: evidence.attempt_id } }); break;
    }
    setAnswer(result); setBusy(false);
  }
  return <div>
    <button type="button" disabled={busy} onClick={() => void inspect()}>{busy ? "Reading…" : "Inspect exact evidence"}</button>
    {evidence.kind === "source" && <p className="muted">Complete source observation: {evidence.observed_at ? whenOf(evidence.observed_at) : "unknown"}. Refresh: {evidence.operation_state ?? "unknown"}. Definition: {evidence.definition_matches ? "matches" : "changed"}.</p>}
    {answer && (answer.kind === "ok"
      ? <details open><summary>Currently authorized evidence</summary><pre>{JSON.stringify(answer.body, null, 2)}</pre></details>
      : <p className="banner error">The evidence is unavailable under the current access decision.</p>)}
  </div>;
}

function RunFacts({ run, withheld }: { run: ContextRunView; withheld: boolean }) {
  const requested = run.requested_budget_tokens;
  return (
    <section>
      <h3>Plan facts</h3>
      <dl className="facts">
        <dt>Composed</dt>
        <dd>{whenOf(run.created_at)}</dd>
        <dt>Knowledge as of</dt>
        <dd>{whenOf(run.as_of)}</dd>
        <dt>Token budget</dt>
        <dd>
          {requested === undefined || requested === null
            ? `${run.budget_tokens} governed tokens`
            : `${requested} requested · ${run.budget_tokens} governed`}
          {withheld ? " · use withheld" : ` · ${run.tokens} used`}
        </dd>
        <dt>Host allowance</dt>
        <dd>{withheld
          ? "Withheld"
          : run.host_allowance
            ? `${run.host_allowance.remaining_tokens} remaining encoding tokens · caller reported`
            : "Unknown"}</dd>
        <dt>Optimisation</dt>
        <dd>{run.optimization_mode}</dd>
        <dt>Disclosure</dt>
        <dd>{run.disclosure}</dd>
        <dt>Count evidence</dt>
        <dd>
          {run.token_count_kind === "exact_encoding" ? "Exact rendered-text encoding count" : "Estimated rendered-text count"}
          {run.tokenizer_encoding ? ` · ${run.tokenizer_encoding}` : " · receiving model unknown"}
        </dd>
        <dt>Accounting boundary</dt>
        <dd>Synveda-rendered context, including headers, references and provenance. Host history, other tools and output reservation are outside this count.</dd>
        <dt>Observed provider usage</dt>
        <dd>Unavailable through this context route.</dd>
        <dt>Visible trace</dt>
        <dd>
          {run.selection_count} selected · {run.candidate_count} candidates · {withheld ? "rendered entries withheld" : `${run.entry_count} rendered entries`}
        </dd>
        <dt>Trace retention</dt>
        <dd>{run.trace_retention_mode.replaceAll("_", " ")}</dd>
      </dl>
      <details className="technical-details">
        <summary>Planner versions and integrity evidence</summary>
        <dl className="facts">
          <dt>Retrieval</dt><dd>{run.retrieval_version}</dd>
          <dt>Index</dt><dd>{run.index_version}</dd>
          <dt>Embedding</dt><dd>{run.embedding_model ?? "not run"}</dd>
          <dt>Graph</dt><dd>{run.graph_version ?? "not run"}</dd>
          <dt>Rendered context hash</dt>{withheld ? <dd>Withheld</dd> : <dd className="mono breakable">{run.block_hash}</dd>}
          {run.query_hash ? <><dt>Task hash</dt><dd className="mono breakable">{run.query_hash}</dd></> : null}
        </dl>
      </details>
      {run.degraded.length > 0 ? (
        <div className="banner warning" role="status">
          Degraded retrieval: {run.degraded.join(" · ")}. The planner recorded this fallback; it did not silently claim the missing leg ran.
        </div>
      ) : null}
    </section>
  );
}

function TaskAndRendered({ run, withheld }: { run: ContextRunView; withheld: boolean }) {
  return (
    <section>
      <h3>Delivered context</h3>
      {run.query === undefined || run.query === null ? (
        <p className="muted">The original task is unavailable under this trace-retention mode.</p>
      ) : (
        <p><strong>Original task or query:</strong> {run.query}</p>
      )}
      {withheld ? (
        <p className="muted">The rendered context body is withheld from this read for the reason above.</p>
      ) : run.rendered === undefined || run.rendered === null ? (
        <p className="muted">The rendered context body is unavailable under this trace-retention mode.</p>
      ) : run.rendered.length === 0 ? (
        <p>No context content was delivered.</p>
      ) : (
        <pre className="context-rendered">{run.rendered}</pre>
      )}
    </section>
  );
}

function Selections({ detail, cacheKey }: { detail: ContextRunDetailView; cacheKey: string }) {
  const mode = detail.run.trace_retention_mode;
  return (
    <section>
      <h3>Selected context</h3>
      {mode === "disabled" ? (
        <p className="muted">Selection detail was not retained. This is not a claim that the delivery selected nothing.</p>
      ) : detail.selections.length === 0 ? (
        <p>No policy-visible context selection is available in this trace.</p>
      ) : (
        <ol className="context-selections">
          {detail.selections.map((selection) => (
            <Selection
              key={selection.id}
              selection={selection}
              candidate={candidateForSelection(detail.candidates, selection)}
              feedback={detail.feedback.filter((entry) => entry.context_selection_id === selection.id)}
              runId={detail.run.id}
              mode={mode}
              cacheKey={cacheKey}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function Selection({
  selection,
  candidate,
  feedback,
  runId,
  mode,
  cacheKey,
}: {
  selection: ContextSelectionView;
  candidate: ContextCandidateView | null;
  feedback: ContextFeedbackView[];
  runId: string;
  mode: string;
  cacheKey: string;
}) {
  const revision = revisionOf(selection.revision);
  const excerptDelivered = selection.reason_codes.includes("excerpt");
  const proposal = selection.unreviewed_candidate;
  const scores = scoresOf(candidate?.scores);
  const title = revision?.title ?? proposal?.content.title ?? `Content ${selection.content_hash.slice(0, 16)}…`;
  const state = selectionState(candidate, revision);
  const revisionAddress = selection.knowledge_revision_id ?? revision?.id;
  return (
    <li className="context-selection">
      <header>
        <div>
          <span className="eyebrow">Rank {selection.rank} · {selection.token_count} tokens</span>
          <h4>{title}</h4>
          {excerptDelivered ? <span className="muted">Exact source excerpt delivered; the full authorised revision is shown below.</span> : null}
        </div>
        <span className={`tag ${state.startsWith("current") ? "done" : "warn"}`}>
          {state}
        </span>
      </header>
      <p className="context-reasons">
        {selection.reason_codes.map((reason) => (
          <span className="tag" key={reason}>{reasonLabel(reason)}</span>
        ))}
      </p>
      {proposal ? (
        <>
          <div className="banner warning" role="status">
            Unreviewed capture candidate. This was explicitly admitted by the effective governed configuration and was not published Knowledge at planning time.
          </div>
          <p>{proposal.content.summary}</p>
          <pre className="context-content">{proposal.content.body_markdown}</pre>
          <p className="muted">
            Candidate {proposal.id} · {proposal.knowledge_type} · {proposal.content.sensitivity} · confidence {proposal.content.confidence_permille} / 1000 · state now {proposal.state}
          </p>
          <UnreviewedEvidence candidate={proposal} mode={mode} />
        </>
      ) : revision ? (
        <>
          <p>{revision.summary}</p>
          <pre className="context-content">{revision.body_markdown}</pre>
          <p className="muted">
            Revision {revision.revision_number} · {revision.sensitivity} · confidence {revision.confidence_permille} / 1000 · transaction {whenOf(revision.transaction_time)}
          </p>
        </>
      ) : (
        <p className="muted">Context content was not retained in this {mode} trace.</p>
      )}
      {selection.knowledge_item_id ? (
        <p>
          <Link
            href={`${hrefOf("knowledge-item", { knowledge_id: selection.knowledge_item_id })}${
              revisionAddress ? `#revision-${revisionAddress}` : ""
            }`}
          >
            {revision
              ? `Open selected Knowledge revision ${revision.revision_number}`
              : revisionAddress
                ? "Open selected Knowledge revision"
                : "Open current Knowledge item"}
          </Link>
        </p>
      ) : null}
      <p className="mono muted">Content hash {selection.content_hash}</p>
      <ScoreBreakdown scores={scores} />
      <GraphPath steps={selection.graph_path ?? []} mode={mode} />
      {proposal ? null : <Sources sources={selection.sources ?? []} mode={mode} />}
      <SelectionFeedback
        selection={selection}
        feedback={feedback}
        runId={runId}
        cacheKey={cacheKey}
      />
    </li>
  );
}

function UnreviewedEvidence({
  candidate,
  mode,
}: {
  candidate: NonNullable<ContextSelectionView["unreviewed_candidate"]>;
  mode: string;
}) {
  const evidence = [
    ...candidate.source_event_ids.map((id) => `session event ${id}`),
    ...candidate.source_artifact_ids.map((id) => `import artifact ${id}`),
  ];
  return (
    <section className="context-sources">
      <h5>Source evidence</h5>
      {evidence.length === 0 ? (
        <p className="muted">Source evidence is unavailable in this {mode} trace.</p>
      ) : (
        <ul>{evidence.map((address) => <li key={address}>{address}</li>)}</ul>
      )}
    </section>
  );
}

function ScoreBreakdown({ scores }: { scores: ReturnType<typeof scoresOf> }) {
  if (!scores) {
    return <p className="muted">Score components were not retained for this trace.</p>;
  }
  const rows = [
    ["Keyword", scores.keyword_micros],
    ["Embedding", scores.semantic_micros],
    ["Anchor retrieval", scores.anchor_micros],
    ["Relationship edges", scores.edge_weight_micros],
    ["Hop penalty", -scores.hop_penalty_micros],
    ["Freshness", scores.freshness_micros],
    ["Explicit pin", scores.pin_micros],
    ["Current state", scores.current_state_micros],
    ["Final score", scores.final_micros],
  ] as const;
  return (
    <dl className="context-scores">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{scorePercent(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function GraphPath({ steps, mode }: { steps: ContextGraphStepView[]; mode: string }) {
  return (
    <section className="context-graph-path">
      <h5>Anchor and relationship path</h5>
      {steps.length === 0 ? (
        <p className="muted">Direct lexical, semantic, pinned or recency anchor; no relationship edge contributed.</p>
      ) : (
        <ol>
          {steps.map((step) => {
            const from = step.from_item_id
              ? `Knowledge ${step.from_item_id} @ ${step.from_revision_id}`
              : `content ${step.from_content_hash}`;
            const to = step.to_item_id
              ? `Knowledge ${step.to_item_id} @ ${step.to_revision_id}`
              : `content ${step.to_content_hash}`;
            const kind = step.predicate ? "business link" : "relation";
            const edge = step.predicate ?? step.relation_type?.replaceAll("_", " ");
            const id = step.entity_link_id ?? step.relation_id;
            return (
              <li key={`${step.ordinal}:${step.relation_hash}`}>
                <strong>Hop {step.hop}: {edge}</strong>
                {` · ${step.direction} · ${step.supporting ? scorePercent(step.edge_weight_micros) : "warning only"}`}
                <br />
                <span className="mono">{from} → {to}</span>
                <br />
                <span className="mono">{id ? `${kind} ${id}` : `${mode} ${kind} hash ${step.relation_hash}`}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Sources({ sources, mode }: { sources: KnowledgeSourceView[]; mode: string }) {
  return (
    <section className="context-sources">
      <h5>Source evidence</h5>
      {sources.length === 0 ? (
        <p className="muted">Source evidence is unavailable in this {mode} trace.</p>
      ) : (
        <ul>
          {sources.map((source) => (
            <li key={source.id}>
              <strong>{source.source_type.replaceAll("_", " ")}</strong>
              {source.locator ? ` · ${source.locator}` : ""}
              {source.source_revision ? ` · revision ${source.source_revision}` : ""}
              {source.session_event_id ? ` · session event ${source.session_event_id}` : ""}
              {source.content_hash ? <span className="mono"> · {source.content_hash}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type FeedbackAnswer = Answer<ContextFeedbackView>;

function SelectionFeedback({
  selection,
  feedback,
  runId,
  cacheKey,
}: {
  selection: ContextSelectionView;
  feedback: ContextFeedbackView[];
  runId: string;
  cacheKey: string;
}) {
  const [busy, setBusy] = useState<FeedbackType | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!canGiveFeedback(selection)) {
    return (
      <p className="muted">
        {selection.channel === "unreviewed_candidates"
          ? "Outcome feedback is unavailable until this candidate becomes an immutable published Knowledge revision."
          : "Feedback is unavailable because this trace retained no exact revision address."}
      </p>
    );
  }
  const record = async (feedbackType: FeedbackType): Promise<void> => {
    const body = feedbackBody(selection, feedbackType);
    if (!body) return;
    setBusy(feedbackType);
    setError(null);
    const answer: FeedbackAnswer = await request("create_context_feedback", {
      path: { id: runId },
      body,
      idempotencyKey: idempotencyKey(),
    });
    setBusy(null);
    if (answer.kind === "ok") {
      invalidate(cacheKey);
    } else {
      setError(
        answer.kind === "unauthenticated"
          ? "Your session expired before feedback was recorded."
          : answer.message,
      );
    }
  };

  return (
    <section className="context-feedback">
      <h5>Outcome feedback</h5>
      <p className="muted">Selection alone records no positive outcome. Add only what was actually observed.</p>
      <div className="context-feedback-actions">
        {FEEDBACK_TYPES.map((feedbackType) => (
          <button
            type="button"
            key={feedbackType}
            disabled={busy !== null}
            onClick={() => void record(feedbackType)}
          >
            {busy === feedbackType ? "Recording…" : feedbackLabel(feedbackType)}
          </button>
        ))}
      </div>
      {feedback.length > 0 ? (
        <ul className="context-feedback-history">
          {feedback.map((entry) => (
            <li key={entry.id}>{feedbackLabel(entry.feedback_type)} · {entry.principal_id} · {whenOf(entry.created_at)}</li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </section>
  );
}

function Exclusions({ run, candidates }: { run: ContextRunView; candidates: ContextCandidateView[] }) {
  return (
    <section>
      <h3>Visible exclusions</h3>
      {run.trace_retention_mode === "disabled" ? (
        <p className="muted">Candidate exclusions were not retained.</p>
      ) : candidates.length === 0 ? (
        <p>No visible candidate exclusion is retained.</p>
      ) : (
        <ol className="context-exclusions">
          {candidates.map((candidate) => {
            const revision = revisionOf(candidate.revision);
            const scores = scoresOf(candidate.scores);
            return (
              <li key={candidate.id}>
                <header>
                  <div>
                    <span className="eyebrow">Candidate {candidate.ordinal + 1}</span>
                    <h4>{revision?.title ?? candidate.unreviewed_candidate?.content.title ?? `Content ${candidate.content_hash.slice(0, 16)}…`}</h4>
                  </div>
                  <span className="tag warn">{reasonLabel(candidate.exclusion_reason as string)}</span>
                </header>
                <p>{selectionState(candidate, revision)}</p>
                <p>Excluded because <strong>{reasonLabel(candidate.exclusion_reason as string)}</strong>.</p>
                {candidate.reason_codes.length > 0 ? <p className="muted">Evidence: {candidate.reason_codes.map(reasonLabel).join(" · ")}</p> : null}
                <ScoreBreakdown scores={scores} />
                <GraphPath steps={candidate.graph_path ?? []} mode={run.trace_retention_mode} />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function FeedbackHistory({ feedback }: { feedback: ContextFeedbackView[] }) {
  return (
    <section>
      <h3>Recorded outcomes</h3>
      {feedback.length === 0 ? (
        <p>No feedback has been asserted. Retrieval and selection do not count as helpfulness.</p>
      ) : (
        <ul>
          {feedback.map((entry) => (
            <li key={entry.id}>
              {feedbackLabel(entry.feedback_type)} · revision <span className="mono">{entry.knowledge_revision_id}</span> · selection <span className="mono">{entry.context_selection_id}</span> · {entry.principal_id} · {whenOf(entry.created_at)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
