"""Runs a paused thread past three people on a live gateway; driven by the gateway's session_handover test.

The thread is kept in a SQLite checkpointer and traced, and both are scanned for the real bearer tokens.
"""
import asyncio
import json
import os
import tempfile
from pathlib import Path

from langchain.agents import create_agent
from langchain.agents.middleware import HumanInTheLoopMiddleware
from langchain_core.messages import AIMessage
from langchain_core.tracers.langchain import LangChainTracer
from langgraph.checkpoint.memory import MemorySaver
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from synveda import ApiError, Client
from synveda_langgraph import SessionBinding, SynvedaMiddleware, recorded_session_id
from test_middleware import APPROVE, EDIT, ScriptedModel, pay_call
from test_storage import UploadRecorder, found_in, stored_in_sqlite

THREAD = {"configurable": {"thread_id": "gateway-thread"}}


def binding(name, client_class=Client):
    async def bearer(_refresh):
        return os.environ[f"{name}_TOKEN"]
    return SessionBinding(client=client_class(os.environ["GATEWAY"], bearer), user_id=os.environ[f"{name}_ID"],
                          workspace_id=os.environ["WORKSPACE"], project_id=os.environ["PROJECT"])


def approval_agent(model, *tools, checkpointer=None):
    return create_agent(model, tools, context_schema=SessionBinding, checkpointer=checkpointer or MemorySaver(),
                        middleware=[SynvedaMiddleware(), HumanInTheLoopMiddleware(interrupt_on={"pay": True})])


async def main():
    paid = []

    async def pay(amount: int) -> str:
        """Pay an invoice."""
        paid.append(amount)
        return f"paid {amount}"

    model = ScriptedModel(messages=iter([
        pay_call(), pay_call(), AIMessage("The invoice is paid."), AIMessage("Hello Alice."), AIMessage("Hello Bob.")]))
    langsmith = UploadRecorder()
    config = {**THREAD, "callbacks": [LangChainTracer(client=langsmith)]}
    with tempfile.TemporaryDirectory() as folder:
        async with AsyncSqliteSaver.from_conn_string(str(Path(folder, "threads.db"))) as saver:
            agent = approval_agent(model, pay, checkpointer=saver)
            await agent.ainvoke({"messages": [("user", "zephyr")]}, config, context=binding("ALICE"))
            refused = None
            try:
                await agent.ainvoke(EDIT, config, context=binding("MALLORY"))
            except ApiError as error:
                refused = error.detail["kind"]
            await agent.ainvoke(None, config, context=binding("BOB"))
            await agent.ainvoke(APPROVE, config, context=binding("BOB"))
            approver_prompt = model.prompts[-1]
            await agent.ainvoke({"messages": [("user", "hello from alice")]}, config, context=binding("ALICE"))
            await agent.ainvoke({"messages": [("user", "hello from bob")]}, config, context=binding("BOB"))
            state = (await agent.aget_state(THREAD)).values
            checkpoints = await stored_in_sqlite(saver)
    traces = langsmith.uploaded()
    # Names, never the tokens: the test's output must not carry a credential either.
    tokens = {name: os.environ[f"{name}_TOKEN"].encode() for name in ("ALICE", "BOB", "MALLORY")}
    asked = ["zephyr", "hello from alice", "hello from bob"]
    print(json.dumps({"session_id": recorded_session_id(state, os.environ["ALICE_ID"]),
                      "second_session_id": recorded_session_id(state, os.environ["BOB_ID"]), "refused": refused,
                      "paid": paid, "owner_prompt": model.prompts[0], "approver_prompt": approver_prompt,
                      "second_question_prompt": model.prompts[-1],
                      "tokens_in_checkpoints": [name for name, token in tokens.items() if token in checkpoints],
                      "tokens_in_traces": [name for name, token in tokens.items() if token in traces],
                      "knowledge_in_checkpoints": found_in(checkpoints, "SHAREDBODY", "ALICEPRIVATE", "BOBPRIVATE"),
                      "asked_in_checkpoints": found_in(checkpoints, *asked), "asked_in_traces": found_in(traces, *asked)}))


if __name__ == "__main__":
    asyncio.run(main())
