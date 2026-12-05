"""In-memory gateway holding the Session rules the adapter depends on."""
import json

import httpx
from synveda import Client

TOKEN_PREFIX = "secret-token-"


class FakeGateway:
    def __init__(self, knowledge):
        self.knowledge = knowledge  # item ID -> (readers, body)
        self.revisions = dict.fromkeys(knowledge, "revision-1")
        self.found_only_by_recall = set()
        self.writers = {"alice", "bob"}
        self.sessions, self.events, self.context_runs = {}, {}, {}
        self.reachable = self.expansion_reachable = True
        self.context_budget_tokens = 100
        self.erased_texts = set()
        self.status = "active"

    def client(self, principal):
        async def bearer(_refresh):
            return f"{TOKEN_PREFIX}{principal}"
        return self.client_with(bearer)

    def client_with(self, token_provider):
        client = Client("http://gateway.test", token_provider)
        client._http = httpx.AsyncClient(transport=httpx.MockTransport(self._respond))
        return client

    def recorded(self, owner):
        """What the owner's Session holds, as (event type, text, who wrote it)."""
        session = next((key for key, value in self.sessions.items() if value["principal_id"] == owner), None)
        return [(event["event_type"], _text(event["payload"]), actor)
                for event, actor in self.events.get(session, {}).values()]

    def _respond(self, request):
        if not self.reachable or (request.url.path.endswith("knowledge-expand") and not self.expansion_reachable):
            raise httpx.ConnectError("down")
        principal = request.headers["authorization"].removeprefix(f"Bearer {TOKEN_PREFIX}")
        body = json.loads(request.content) if request.content else {}
        parts = request.url.path.strip("/").split("/")[1:]
        if principal not in self.writers:
            return httpx.Response(403, json={"kind": "policy_denied"})
        match parts:
            case ["sessions"]:
                session_id = f"{principal}:{body['external_session_id']}"
                self.sessions[session_id] = {"id": session_id, "principal_id": principal}
                return self._session(session_id)
            case ["sessions", session_id]:
                return self._session(session_id)
            case ["sessions", session_id, "events"]:
                return self._append(session_id, principal, body["events"])
            case ["sessions", session_id, "context-runs"]:
                return self._compose(principal, request.headers["idempotency-key"])
            case ["context-runs", run_id]:
                selections = [{"knowledge_item_id": item, "knowledge_revision_id": revision}
                              for item, revision in self.context_runs[run_id].items()
                              if principal in self.knowledge[item][0]] + [{"capture_candidate_id": "candidate"}]
                run = {"budget_tokens": self.context_budget_tokens}
                return httpx.Response(200, json={"selections": selections, "run": run})
            case ["sessions", _, "knowledge-query"]:
                found = [{"id": item, "revision_id": self.revisions[item], "summary": text,
                          "expand_cost_tokens": len(text)}
                         for item, (readers, text) in self.knowledge.items()
                         if principal in readers and body["query"] in text]
                return httpx.Response(200, json={"summaries": found[:body["limit"]]} if found else {})
            case ["sessions", session_id, "knowledge-expand"]:
                people = {principal, self.sessions[session_id]["principal_id"]}
                return httpx.Response(200, json={"items": [self._expand(people, item) for item in body["ids"]]})
        raise AssertionError(f"unexpected request {request.method} {request.url.path}")

    def _session(self, session_id):
        return httpx.Response(200, json={**self.sessions[session_id], "status": self.status})

    def _append(self, session_id, principal, events):
        if self.status != "active" or any(_text(event["payload"]) in self.erased_texts for event in events):
            return httpx.Response(409, json={"kind": "conflict"})
        held = self.events.setdefault(session_id, {})
        for event in events:
            stored, _ = held.setdefault(event["client_event_id"], (event, principal))
            # The gateway answers 409, which the adapter would take for erased content.
            assert stored == event, "one event ID names two different events"
        return httpx.Response(200, json={})

    def _compose(self, principal, key):
        current = {item: self.revisions[item] for item, (readers, _) in self.knowledge.items()
                   if principal in readers and item not in self.found_only_by_recall}
        selected = self.context_runs.setdefault(key, current)
        if not selected.items() <= current.items():
            return httpx.Response(409, json={"kind": "conflict"})
        rendered = "\n".join(self.knowledge[item][1] for item in selected)
        return httpx.Response(200, json={"id": key, "rendered": rendered})

    def _expand(self, people, item):
        readers, body = self.knowledge[item]
        if not people <= set(readers):
            return {"id": item, "status": "not_found_at_as_of"}
        return {"id": item, "status": "served", "tokens": len(body),
                "knowledge": {"current_revision": {"id": self.revisions[item], "title": item, "body_markdown": body}}}


def _text(payload):
    if "text" in payload:
        return payload["text"]
    return payload["calls"][0]["input"] if "calls" in payload else payload["tools"][0]["text"]
