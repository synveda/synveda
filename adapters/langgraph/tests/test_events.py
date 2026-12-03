import json
import unittest

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from synveda_langgraph.events import MAX_TEXT_BYTES, question_event, reply_events, tool_result_event

AT = "2026-12-03T10:00:00+00:00"


class EventTests(unittest.TestCase):
    def test_a_reply_becomes_its_text_and_one_event_per_tool_call(self):
        calls = [{"name": "pay", "args": {"amount": n}, "id": f"call-{n}"} for n in (1, 2)]
        events = reply_events(AIMessage("paying", id="m", tool_calls=calls), AT)
        self.assertEqual([event["event_type"] for event in events],
                         ["message.assistant", "tool.invoked", "tool.invoked"])
        self.assertEqual(events[1]["payload"],
                         {"calls": [{"tool_use_id": "call-1", "name": "pay", "input": '{"amount": 1}'}]})
        self.assertEqual(len({event["client_event_id"] for event in events}), 3)

    def test_a_failed_tool_is_recorded_as_an_error(self):
        event = tool_result_event(ToolMessage("boom", id="m", tool_call_id="call-1", status="error"), AT)
        self.assertEqual(event["payload"], {"tools": [{"tool_use_id": "call-1", "is_error": True, "text": "boom"}]})

    def test_the_same_message_maps_to_the_same_event_and_an_edit_to_another(self):
        first = question_event(HumanMessage("a", id="m"), AT)
        self.assertEqual(first, question_event(HumanMessage("a", id="m"), AT))
        self.assertNotEqual(first["client_event_id"], question_event(HumanMessage("b", id="m"), AT)["client_event_id"])

    def test_text_the_gateway_would_refuse_is_bounded(self):
        for text in ("é" * 200_000, '"\n' * 100_000, "\x01" * 100_000, "nul \0 and \ud800 surrogate"):
            payload = question_event(HumanMessage(text, id="m"), AT)["payload"]
            self.assertLess(len(json.dumps(payload, ensure_ascii=False).encode()), MAX_TEXT_BYTES + 1024)
            self.assertNotIn("\0", payload["text"])


if __name__ == "__main__":
    unittest.main()
