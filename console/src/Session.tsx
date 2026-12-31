/**
 * One run (ADR-0077): what it was, how it ended, and everything that
 * happened in it.
 *
 * Its own route rather than an expander inside the listing, because this is
 * the page somebody opens when a run went wrong: it has to survive a refresh,
 * be pasteable into a ticket, and still be there after a Back. The id comes
 * from the URL and from nowhere else.
 *
 * # Three reads, three cache keys
 *
 * The run, its timeline and — when the run names a project — that project's
 * repositories. Separate keys because they change on different clocks and are
 * different sizes: a transcript is the largest thing on this plane, and the
 * repository list exists only to turn an attachment id into something a
 * reader recognises.
 *
 * # What this page will not show you by default
 *
 * Event **payloads**. A timeline says a message was sent and summarises it;
 * the payload is what the person and the agent actually said, byte for byte.
 * Those are different disclosures, so the API prices them differently
 * (`session.diagnostics` against `session.read`) and this page offers the
 * expansion only where the caller's forecast says the plane is theirs — and
 * even then the gateway decides again on the click. A forecast is what to
 * offer; it is never what to allow (ADR-0058 decision 2).
 */

import { useState } from "react";

import { idempotencyKey, request } from "./client.mjs";
import { ForecastNote, useForecasts } from "./Forecast.js";
import type { Forecast } from "./forecast.mjs";
import { invalidate, Loaded, useQuery, useRefresh } from "./Query.js";
import { Link } from "./Router.js";
import { PageHeading, useApp } from "./Shell.js";
import { whenOf } from "./people.mjs";
import { hrefOf } from "./routes.mjs";
import {
  acceptsEvents,
  countSummary,
  checkoutOf,
  deliveryNote,
  durationOf,
  endLine,
  isContextRun,
  isWarning,
  repositoryLine,
  runDescription,
  runStateOf,
  runTitle,
  shortSessionRef,
  statusLabel,
  statusTone,
  warningCount,
} from "./sessions.mjs";
import type {
  CaptureBatchListView,
  CaptureBatchView,
  CaptureCandidateListView,
  CaptureCandidateView,
  MeView,
  RepositoryList,
  SessionEventView,
  SessionView,
  TimelineEntry,
  TimelineView,
} from "./generated/api.js";

/** The action a payload expansion is priced at, server-side. */
const DIAGNOSTICS = "session.diagnostics";
const SESSION_WRITE = "session.write";

export function Session({ sessionId }: { sessionId: string }) {
  const cacheKey = `sessions/one/${sessionId}`;
  const entry = useQuery(cacheKey, () =>
    request("get_session", { path: { session_id: sessionId } }),
  );
  const retry = useRefresh(cacheKey);

  return (
    <>
      <PageHeading route="session" />
      <p>
        <Link href={hrefOf("sessions")}>← All sessions</Link>
      </p>
      <Loaded<SessionView> entry={entry} what="this run" onRetry={retry}>
        {(session) => <SessionBody session={session} />}
      </Loaded>
    </>
  );
}

/**
 * One run, with the payload expansion and capture offered from the caller's
 * forecast at **this run's scope**: a caller may hold the plane in one
 * project and not in another, and a run in an inherited project has no
 * anchor of its own, so the selected-target probe answers there
 * (`forecast.mts`).
 */
function SessionBody({ session }: { session: SessionView }) {
  const forecasts = useForecasts([session.scope_id], [DIAGNOSTICS, SESSION_WRITE]);
  const write = forecasts.at(session.scope_id, SESSION_WRITE);
  return (
    <>
      <Summary session={session} />
      <EndRun session={session} write={write} />
      <Timeline
        session={session}
        diagnostics={forecasts.at(session.scope_id, DIAGNOSTICS)}
        onRetry={forecasts.retry}
      />
      <Capture session={session} write={write} onRetry={forecasts.retry} />
    </>
  );
}

/** The header block: what this run was, who ran it, and how it ended. */
function Summary({ session }: { session: SessionView }) {
  const { me } = useApp();
  const now = Date.now();
  const duration = durationOf(session, now);
  const ended = endLine(session, now);
  const state = runStateOf(session, now);
  const checkout = checkoutOf(session);
  const project = me.projects.find((candidate) => candidate.id === session.project_id);
  return (
    <section className="run-summary">
      <h2>
        {runTitle(session)}{" "}
        <span className={`tag ${statusTone(state)}`}>{statusLabel(state)}</span>
      </h2>
      {ended ? (
        <div className="banner warn" role="status">
          {ended}
        </div>
      ) : null}
      <dl className="facts">
        <dt>Session ref</dt>
        <dd>{shortSessionRef(session.id)}</dd>
        <dt>Client</dt>
        <dd>{runDescription(session)}</dd>
        <dt>Native conversation</dt>
        <dd>{session.external_session_id ?? "not reported"}</dd>
        <dt>Installation</dt>
        <dd>{session.client_installation_id ?? "not reported"}</dd>
        <dt>Project</dt>
        <dd>{project?.display_name ?? (session.project_id ? "project unavailable" : "not reported")}</dd>
        <dt>Opened by</dt>
        <dd>{session.principal_id}</dd>
        <dt>Started</dt>
        <dd>
          {whenOf(session.started_at)}
          {duration === null ? null : ` · ran for ${duration}`}
        </dd>
        <dt>Ended</dt>
        <dd>{session.ended_at ? whenOf(session.ended_at) : "not yet"}</dd>
        {session.last_observed_at ? (
          <>
            <dt>Last activity</dt>
            <dd>{whenOf(session.last_observed_at)}</dd>
          </>
        ) : null}
        {session.project_id ? <Repository session={session} /> : (
          <><dt>Working on</dt><dd>not reported</dd></>
        )}
        <dt>Checkout</dt>
        <dd>{checkout ? `ref ${checkout.ref} · observed ${whenOf(checkout.observedAt)}` : "not reported"}</dd>
        <dt>Branch</dt>
        <dd>{checkout?.branch ?? session.branch ?? "not reported"}</dd>
        <dt>Commit</dt>
        <dd>{checkout?.commit ?? "not reported"}</dd>
        <dt>Working files</dt>
        <dd>{checkout?.dirty === true ? "uncommitted changes" : checkout?.dirty === false ? "clean at observation" : "not reported"}</dd>
        <dt>Lineage</dt>
        <dd>not reported by this integration</dd>
      </dl>
    </section>
  );
}

/**
 * Ends an open run by hand, for a client that will never say it stopped.
 * Offered from the forecast; the gateway decides again on the click.
 */
function EndRun({ session, write }: { session: SessionView; write: Forecast }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (write !== "allowed" || !acceptsEvents(session)) return null;

  const end = async () => {
    setBusy(true);
    setError(null);
    const answer = await request("end_session", {
      path: { session_id: session.id },
      body: { status: "abandoned", end_reason: "ended from the console" },
    });
    setBusy(false);
    setConfirm(false);
    // A conflict means the run is already closed: re-read it to show how it
    // ended. Not all of `sessions/`: re-reading an open payload writes a new
    // diagnostics audit record.
    if (answer.kind === "ok" || answer.kind === "conflict") {
      invalidate(
        `sessions/one/${session.id}`,
        `sessions/timeline/${session.id}`,
        "sessions/list/",
        "context/sessions/",
        `capture/session/${session.id}/`,
      );
      return;
    }
    setError(
      answer.kind === "unauthenticated"
        ? "Your session expired before the run was ended."
        : answer.message,
    );
  };

  return (
    <section>
      {confirm ? (
        <div className="inline-confirm" role="group" aria-label="Confirm ending this run">
          <span>
            End this run? It cannot be reopened and its client can no longer add events. If
            Capture runs when a session ends, this freezes its evidence now.
          </span>
          <button type="button" className="danger" disabled={busy} onClick={() => void end()}>
            {busy ? "Ending…" : "Confirm end"}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirm(false)}>
            Keep run open
          </button>
        </div>
      ) : (
        <>
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            End this run
          </button>{" "}
          <span className="muted">Records that its client stopped without ending it.</span>
        </>
      )}
      {error ? <div className="banner error" role="alert">{error}</div> : null}
    </section>
  );
}

/**
 * The repository row, resolved through the project's own attachment list.
 *
 * Its own component so the extra read only happens for a run that names a
 * project, and so a repository list this caller may not read degrades to the
 * branch alone rather than failing the whole page.
 */
function Repository({ session }: { session: SessionView }) {
  const projectId = session.project_id as string;
  const cacheKey = `projects/${projectId}/repositories`;
  const entry = useQuery(cacheKey, () =>
    request("list_repositories", { path: { project_id: projectId } }),
  );
  // A repository list this caller may not read, or one that has not landed
  // yet, degrades to the branch alone rather than failing the page: what a
  // run was working on is context, and context is not worth a blank screen.
  const repositories =
    entry.status === "ready" && entry.outcome.kind === "ok"
      ? (entry.outcome.body as RepositoryList).repositories
      : [];
  const line = repositoryLine(session, repositories);
  return (
    <>
      <dt>Working on</dt>
      <dd>{line ?? "not reported"}</dd>
    </>
  );
}

/**
 * One run's timeline — the projection over its events and its context runs.
 *
 * Its own cache key, so opening a run is one request for that run rather than
 * a listing that pre-fetched every transcript in the project.
 */
function Timeline({
  session,
  diagnostics,
  onRetry,
}: {
  session: SessionView;
  diagnostics: Forecast;
  onRetry: () => void;
}) {
  const cacheKey = `sessions/timeline/${session.id}`;
  const entry = useQuery(cacheKey, () =>
    request("get_session_timeline", { path: { session_id: session.id } }),
  );
  const retry = useRefresh(cacheKey);

  return (
    <Loaded<TimelineView> entry={entry} what="the timeline" onRetry={retry}>
      {(body) => {
        const warnings = warningCount(body.event_counts);
        return (
          <section className="timeline">
            <h2>Timeline</h2>
            {warnings > 0 ? (
              <div className="banner warn" role="status">
                {warnings === 1
                  ? "This run recorded 1 adapter warning — the client telling you it could not do something."
                  : `This run recorded ${warnings} adapter warnings — the client telling you it could not do something.`}
              </div>
            ) : null}
            <p className="muted">
              {countSummary(body.event_counts)
                .map(({ type, count }) => `${count} ${type}`)
                .join(" · ") || "no events recorded"}
            </p>
            {body.truncated ? (
              <p className="muted">Showing the first entries of a longer run.</p>
            ) : null}
            {diagnostics === "denied" ? (
              // Said once, above the entries, rather than on each of two
              // hundred rows. A reader who cannot expand a payload needs to
              // know which role it takes; they do not need to be told it per
              // line.
              <p className="muted diagnostic-closed">
                Raw event payloads are not shown. Expanding one needs {DIAGNOSTICS} at this
                run&rsquo;s scope.
              </p>
            ) : (
              <ForecastNote state={diagnostics} what="expand raw payloads" onRetry={onRetry} />
            )}
            <ol className="entries">
              {body.entries.map((item) => (
                <Entry
                  key={`${item.kind}-${item.id}`}
                  entry={item}
                  sessionId={session.id}
                  diagnostics={diagnostics === "allowed"}
                />
              ))}
            </ol>
          </section>
        );
      }}
    </Loaded>
  );
}

/**
 * Capture freezes the server-selected eligible evidence set; review happens
 * against the resulting candidates. The public API does not admit a browser
 * supplied event-id list, so this surface never pretends checkboxes are an
 * authority the product does not have.
 */
function Capture({
  session,
  write,
  onRetry,
}: {
  session: SessionView;
  write: Forecast;
  onRetry: () => void;
}) {
  const mayCapture = write === "allowed";
  const batchesKey = `capture/session/${session.id}/batches`;
  const candidatesKey = `capture/session/${session.id}/candidates`;
  const batches = useQuery(batchesKey, () =>
    request("list_capture_batches", { query: { session_id: session.id, limit: "20" } }),
  );
  const candidates = useQuery(candidatesKey, () =>
    request("list_capture_candidates", { query: { session_id: session.id, limit: "50" } }),
  );
  const refreshBatches = useRefresh(batchesKey);
  const refreshCandidates = useRefresh(candidatesKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const answer = await request("create_capture_batch", {
      path: { session_id: session.id },
      idempotencyKey: idempotencyKey(),
    });
    setBusy(false);
    if (answer.kind === "ok") {
      invalidate(batchesKey, candidatesKey, "learnings");
    } else {
      setError(
        answer.kind === "unauthenticated"
          ? "Your session expired before the evidence snapshot was frozen."
          : answer.message,
      );
    }
  };

  return (
    <section className="capture-panel">
      <div className="section-heading">
        <div>
          <h2>Capture evidence</h2>
          <p className="muted">
            Freeze every currently eligible event in this Session as one exact source-evidence
            snapshot. Candidate review, rather than manual event picking, decides what may become
            Knowledge.
          </p>
        </div>
        {mayCapture ? (
          <button type="button" disabled={busy} onClick={() => void create()}>
            {busy ? "Freezing evidence…" : "Capture this Session"}
          </button>
        ) : null}
      </div>
      {write === "denied" ? (
        <p className="muted">
          Your current capability forecast does not offer {SESSION_WRITE} at this Session&rsquo;s
          scope, so capture is read-only here. The gateway remains authoritative.
        </p>
      ) : (
        <ForecastNote state={write} what="capture this Session" onRetry={onRetry} />
      )}
      {error ? <div className="banner error" role="alert">{error}</div> : null}

      <h3>Evidence snapshots</h3>
      <Loaded<CaptureBatchListView>
        entry={batches}
        what="Capture evidence snapshots"
        onRetry={refreshBatches}
      >
        {(body) => <CaptureBatches rows={body.batches} />}
      </Loaded>

      <h3>Extracted learnings</h3>
      <Loaded<CaptureCandidateListView>
        entry={candidates}
        what="learnings extracted from this Session"
        onRetry={refreshCandidates}
      >
        {(body) => <CaptureCandidates rows={body.candidates} />}
      </Loaded>
    </section>
  );
}

function CaptureBatches({ rows }: { rows: CaptureBatchView[] }) {
  if (rows.length === 0) {
    return <p className="muted">No evidence snapshot has been frozen for this Session.</p>;
  }
  return (
    <ol className="capture-rows">
      {rows.map((batch) => (
        <li key={batch.id}>
          <div className="row-title">
            {batch.event_count} frozen {batch.event_count === 1 ? "event" : "events"}{" "}
            <span className={`tag ${batch.state === "completed" ? "done" : batch.state === "failed" ? "warn" : ""}`}>
              {batch.state}
            </span>
          </div>
          <p className="muted">
            Captured {whenOf(batch.created_at)} · {batch.candidate_count} reviewable {batch.candidate_count === 1 ? "learning" : "learnings"}
            {batch.attempts > 0 ? ` · ${batch.attempts} processing ${batch.attempts === 1 ? "attempt" : "attempts"}` : ""}
            {batch.error_code ? ` · ${batch.error_code}` : ""}
          </p>
          <details className="technical-details">
            <summary>Exact snapshot evidence</summary>
            <dl className="facts">
              <dt>Batch</dt><dd className="mono">{batch.id}</dd>
              <dt>Evidence hash</dt><dd className="mono">{batch.input_hash}</dd>
              <dt>Configuration hash</dt><dd className="mono">{batch.configuration_hash}</dd>
              {batch.extractor_method ? <><dt>Extractor</dt><dd>{batch.extractor_method}</dd></> : null}
              {batch.model_version ? <><dt>Model or ruleset</dt><dd>{batch.model_version}</dd></> : null}
            </dl>
          </details>
        </li>
      ))}
    </ol>
  );
}

function CaptureCandidates({ rows }: { rows: CaptureCandidateView[] }) {
  if (rows.length === 0) {
    return (
      <p className="muted">
        No policy-visible learning has been extracted yet. Pending work will appear here when the
        worker completes it.
      </p>
    );
  }
  return (
    <>
      <ul className="capture-rows">
        {rows.map((candidate) => (
          <li key={candidate.id}>
            <div className="row-title">
              {candidate.content_erased ? "Content erased" : candidate.content.title}{" "}
              <span className={`tag ${candidate.state === "accepted" || candidate.state === "edited_and_accepted" || candidate.state === "merged" || candidate.state === "replaced" ? "done" : candidate.state === "failed" ? "warn" : ""}`}>
                {candidate.state.replaceAll("_", " ")}
              </span>
            </div>
            {candidate.content_erased ? null : <p>{candidate.content.summary}</p>}
            <p className="muted">
              {candidate.knowledge_type.replaceAll("_", " ")} · source evidence {candidate.source_event_ids.length} exact {candidate.source_event_ids.length === 1 ? "event" : "events"}
              {candidate.resulting_outcome ? ` · ${candidate.resulting_outcome.replaceAll("_", " ")}` : ""}
            </p>
            <details className="technical-details">
              <summary>Source event addresses</summary>
              {candidate.source_event_ids.length > 0 ? (
                <ul className="plain mono">
                  {candidate.source_event_ids.map((id) => <li key={id}>{id}</li>)}
                </ul>
              ) : (
                <p className="muted">No source event address is visible.</p>
              )}
            </details>
          </li>
        ))}
      </ul>
      <p><Link href={hrefOf("learnings")}>Review all new Learnings →</Link></p>
    </>
  );
}

/**
 * One timeline entry.
 *
 * Both instants are shown and they are labelled, because the reader this page
 * is for is one asking "did that actually happen when it says?" — and a
 * delayed entry is marked in place rather than only counted at the top, since
 * a transcript with one recovered hour in the middle of it reads perfectly
 * plausibly until somebody notices.
 */
function Entry({
  entry,
  sessionId,
  diagnostics,
}: {
  entry: TimelineEntry;
  sessionId: string;
  diagnostics: boolean;
}) {
  const classes = ["entry"];
  if (isContextRun(entry)) classes.push("context");
  if (isWarning(entry)) classes.push("warning");
  if (entry.delayed) classes.push("late");
  const note = deliveryNote(entry);

  return (
    <li className={classes.join(" ")}>
      <div>
        <span className="muted">occurred {whenOf(entry.at)}</span>{" "}
        {entry.received_at ? (
          <span className="muted">· received {whenOf(entry.received_at)}</span>
        ) : null}{" "}
        {isWarning(entry) ? <span className="tag warn">warning</span> : null}
        {isContextRun(entry) ? <span className="tag done">context</span> : null}
      </div>
      <div>
        {isContextRun(entry) ? (
          <Link href={hrefOf("context-run", { context_run_id: entry.id })}>{entry.summary}</Link>
        ) : (
          entry.summary
        )}
      </div>
      {note ? <div className="late-note">{note}</div> : null}
      {diagnostics && !isContextRun(entry) ? (
        <Payload eventId={entry.id} sessionId={sessionId} />
      ) : null}
    </li>
  );
}

/**
 * The diagnostic expansion for one event.
 *
 * Closed until asked for, and the request only happens on the first open —
 * an eagerly-fetched payload would be exactly the disclosure this action
 * exists to gate, taken on everybody's behalf without anybody asking.
 *
 * Rendered only where the forecast offers the plane; the sentence explaining
 * what it takes is said once by {@link Timeline}, not per row.
 */
function Payload({ eventId, sessionId }: { eventId: string; sessionId: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <p>
        <button type="button" className="link" onClick={() => setOpen(true)}>
          Show raw payload
        </button>
      </p>
    );
  }
  return <PayloadBody eventId={eventId} sessionId={sessionId} />;
}

/** The read itself, mounted only once somebody has asked for it. */
function PayloadBody({ eventId, sessionId }: { eventId: string; sessionId: string }) {
  const cacheKey = `sessions/event/${sessionId}/${eventId}`;
  const entry = useQuery(cacheKey, () =>
    request("get_session_event", { path: { session_id: sessionId, event_id: eventId } }),
  );
  const retry = useRefresh(cacheKey);
  return (
    <Loaded<SessionEventView> entry={entry} what="the payload" onRetry={retry}>
      {(event) => (
        <div className="diagnostic">
          <p className="muted">
            {event.client_event_id} · sequence {event.sequence} · schema v
            {event.event_schema_version} · payload hash <code>{event.payload_hash}</code>
          </p>
          <pre>{JSON.stringify(event.payload, null, 2)}</pre>
        </div>
      )}
    </Loaded>
  );
}
