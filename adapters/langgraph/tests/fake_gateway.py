"""In-memory gateway holding the Session rules the adapter depends on."""
import json

import httpx
from synveda import Client


class FakeGateway:
    def __init__(self, knowledge):
        self.knowledge = knowledge  # item ID -> (readers, body)
        self.writers = {"alice", "bob"}
        self.sessions, self.events, self.context_runs = {}, {}, {}
        self.reachable = True
        self.inadmissible_keys = set()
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
                session = {"id": session_id, "principal_id": principal, "status": self.status}
                return httpx.Response(200, json=self.sessions.setdefault(session_id, session))
            case ["sessions", session_id, "events"]:
                return self._append(session_id, principal, body["events"])
            case ["sessions", session_id, "context-runs"]:
                return self._compose(principal, request.headers["idempotency-key"], body)
            case ["context-runs", run_id]:
                selections = [{"knowledge_item_id": item} for item in self.context_runs[run_id]
                              if principal in self.knowledge[item][0]] + [{"capture_candidate_id": "candidate"}]
                return httpx.Response(200, json={"selections": selections, "run": {"budget_tokens": 100}})
            case ["sessions", _, "knowledge-expand"]:
                return httpx.Response(200, json={"items": [self._expand(principal, item) for item in body["ids"]]})
        raise AssertionError(f"unexpected request {request.method} {request.url.path}")

    def _append(self, session_id, principal, events):
        held = self.events.setdefault(session_id, {})
        for event in events:
            stored, _ = held.setdefault(event["client_event_id"], (event, principal))
            if stored != event:
                return httpx.Response(409, json={"kind": "conflict"})
        return httpx.Response(200, json={})

    def _compose(self, principal, key, body):
        if key in self.inadmissible_keys:
            return httpx.Response(409, json={"kind": "conflict"})
        selected = [item for item, (readers, _) in self.knowledge.items() if principal in readers]
        self.context_runs[key] = selected
        rendered = "\n".join(self.knowledge[item][1] for item in selected)
        return httpx.Response(200, json={"id": key, "rendered": rendered, "query": body.get("query")})

    def _expand(self, principal, item):
        readers, body = self.knowledge[item]
        if principal not in readers:
            return {"id": item, "status": "not_found_at_as_of"}
        return {"id": item, "status": "served", "tokens": 10,
                "knowledge": {"current_revision": {"title": item, "body_markdown": body}}}


def _text(payload):
    if "text" in payload:
        return payload["text"]
    return payload["calls"][0]["input"] if "calls" in payload else payload["tools"][0]["text"]
