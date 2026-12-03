"""In-memory gateway holding the Session rules the adapter depends on."""
import json

import httpx
from synveda import Client


class FakeGateway:
    def __init__(self, knowledge):
        self.knowledge = knowledge  # item ID -> (readers, body)
        self.revisions = dict.fromkeys(knowledge, "revision-1")
        self.writers = {"alice", "bob"}
        self.sessions, self.events, self.context_runs = {}, {}, {}
        self.reachable = True
        self.inadmissible_keys, self.erased_texts = set(), set()
        self.status = "active"

    def client(self, principal):
        async def bearer(_refresh):
            return f"secret-token-{principal}"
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
        if not self.reachable:
            raise httpx.ConnectError("down")
        principal = request.headers["authorization"].removeprefix("Bearer secret-token-")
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
                return httpx.Response(200, json={"selections": selections, "run": {"budget_tokens": 100}})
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
        if key in self.inadmissible_keys:
            return httpx.Response(409, json={"kind": "conflict"})
        selected = {item: self.revisions[item] for item, (readers, _) in self.knowledge.items() if principal in readers}
        self.context_runs[key] = selected
        rendered = "\n".join(self.knowledge[item][1] for item in selected)
        return httpx.Response(200, json={"id": key, "rendered": rendered})

    def _expand(self, people, item):
        readers, body = self.knowledge[item]
        if not people <= set(readers):
            return {"id": item, "status": "not_found_at_as_of"}
        return {"id": item, "status": "served", "tokens": 10,
                "knowledge": {"current_revision": {"id": self.revisions[item], "title": item, "body_markdown": body}}}


def _text(payload):
    if "text" in payload:
        return payload["text"]
    return payload["calls"][0]["input"] if "calls" in payload else payload["tools"][0]["text"]
