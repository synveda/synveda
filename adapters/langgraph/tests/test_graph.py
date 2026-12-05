import unittest

import test_middleware
from langchain_core.messages import ToolMessage
from langgraph.graph import END, START, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition
from langgraph.types import interrupt
from synveda_langgraph import (
    SessionBinding,
    SessionRefusedError,
    SynvedaMessagesState,
    ask_model,
    check_tool_call,
    finish_run,
    record_question,
    record_tool_results,
)


def review(state):
    """Takes the same decisions as the agent tests' approval middleware, in a node of its own
    because a resumed node runs again from the start."""
    message = state["messages"][-1]
    if not any(call["name"] == "pay" for call in message.tool_calls):
        return None
    decision, call = interrupt("approve the payment")["decisions"][0], message.tool_calls[0]
    if decision["type"] == "reject":
        rejection = f"Rejected: {decision['message']}"
        return {"messages": [ToolMessage(rejection, tool_call_id=call["id"], name=call["name"], status="error")]}
    if decision["type"] != "edit":
        return None
    action = decision["edited_action"]
    edited = [{**call, "name": action["name"], "args": action["args"]}]
    return {"messages": [message.model_copy(update={"tool_calls": edited})]}


class GraphTests(test_middleware.MiddlewareTests):
    """The agent tests, run through a graph built by hand from the adapter's steps."""

    records_tool_results = True

    def build(self, tools, others, approves, fails_once):
        if others:
            self.skipTest("agent middleware has no hand-built equivalent")
        returns_directly = {tool.name for tool in tools if tool.return_direct}

        async def model(state, runtime):
            return await ask_model(state, runtime, self.model.ainvoke)

        def after_tools(state):
            if state["messages"][-1].name in returns_directly:
                return "finish"
            return "tool_results" if self.records_tool_results else "model"

        graph = StateGraph(SynvedaMessagesState, context_schema=SessionBinding)
        graph.add_node("question", record_question)
        graph.add_node("model", model)
        graph.add_node("tools", ToolNode(tools, awrap_tool_call=check_tool_call))
        graph.add_node("tool_results", record_tool_results)
        graph.add_node("finish", finish_run)
        graph.add_edge(START, "question")
        graph.add_edge("question", "fails_once" if fails_once else "model")
        if fails_once:
            graph.add_node("fails_once", test_middleware.FailsOnce().abefore_agent)
            graph.add_edge("fails_once", "model")
        graph.add_conditional_edges("model", tools_condition,
                                    {"tools": "review" if approves else "tools", END: "finish"})
        if approves:
            graph.add_node("review", review)
            graph.add_conditional_edges(
                "review", lambda state: "tool_results" if isinstance(state["messages"][-1], ToolMessage) else "tools",
                ["tool_results", "tools"])
        graph.add_conditional_edges("tools", after_tools, ["finish", "tool_results", "model"])
        graph.add_edge("tool_results", "model")
        graph.add_edge("finish", END)
        return graph.compile(checkpointer=self.saver)

    async def test_a_graph_that_skips_recording_tool_results_is_refused(self):
        self.records_tool_results = False
        agent = self.agent(test_middleware.pay_call(), "done")
        with self.assertRaisesRegex(SessionRefusedError, "record_tool_results"):
            await self.ask(agent, "alice", "pay the invoice")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")],
                         ["pay the invoice", '{"amount": 500}'])


if __name__ == "__main__":
    unittest.main()
