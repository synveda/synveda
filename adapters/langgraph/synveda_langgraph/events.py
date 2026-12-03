"""Maps LangChain messages to Session events."""
from __future__ import annotations

import hashlib
import json
from typing import Any, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolCall, ToolMessage

# The gateway refuses payloads over 64 KiB; the rest is room for the fields around the text.
MAX_TEXT_BYTES = 60 * 1024
TRUNCATION_MARKER = "\n…[truncated by the Synveda adapter]"


class SessionEvent(TypedDict):
    event_type: str
    client_event_id: str
    occurred_at: str
    payload: dict[str, Any]


def stable_id(*parts: str) -> str:
    return hashlib.sha256("\0".join(parts).encode("utf-8", "replace")).hexdigest()


def question_event(message: HumanMessage, occurred_at: str) -> SessionEvent:
    return _event("message.user", message, {"text": _bounded(message.text)}, occurred_at)


def reply_events(message: AIMessage, occurred_at: str) -> list[SessionEvent]:
    events = []
    if message.text.strip():
        events.append(_event("message.assistant", message, {"text": _bounded(message.text)}, occurred_at))
    events.extend(_event("tool.invoked", message, {"calls": [_call(call)]}, occurred_at)
                  for call in message.tool_calls)
    return events


def tool_result_event(message: ToolMessage, occurred_at: str) -> SessionEvent:
    result = {"tool_use_id": message.tool_call_id, "is_error": message.status == "error",
              "text": _bounded(message.text)}
    return _event("tool.result", message, {"tools": [result]}, occurred_at)


def _call(call: ToolCall) -> dict[str, str | None]:
    arguments = json.dumps(call["args"], ensure_ascii=False, default=str)
    return {"tool_use_id": call["id"], "name": call["name"], "input": _bounded(arguments)}


def _event(event_type: str, message: AnyMessage, payload: dict[str, Any], occurred_at: str) -> SessionEvent:
    content = json.dumps(payload, sort_keys=True)
    return {"event_type": event_type, "client_event_id": stable_id(message.id, event_type, content),
            "occurred_at": occurred_at, "payload": payload}


def _bounded(text: str) -> str:
    # PostgreSQL JSON holds neither NUL nor unpaired surrogates.
    text = text.replace("\0", "").encode("utf-8", "replace").decode()
    if _json_bytes(text) <= MAX_TEXT_BYTES:
        return text
    while _json_bytes(text) > MAX_TEXT_BYTES:
        text = text[: len(text) // 2]
    return text + TRUNCATION_MARKER


def _json_bytes(text: str) -> int:
    return len(json.dumps(text, ensure_ascii=False).encode())
