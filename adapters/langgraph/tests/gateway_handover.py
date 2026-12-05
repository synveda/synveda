"""Runs a paused thread past three people on a live gateway; driven by the gateway's session_handover test."""
import asyncio
import json
import os

from langchain.agents import create_agent
from langchain.agents.middleware import HumanInTheLoopMiddleware
from langchain_core.messages import AIMessage
from langgraph.checkpoint.memory import MemorySaver
from synveda import ApiError, Client
from synveda_langgraph import SessionBinding, SynvedaMiddleware, recorded_session_id
from test_middleware import APPROVE, EDIT, ScriptedModel, pay_call

THREAD = {"configurable": {"thread_id": "gateway-thread"}}


def binding(name):
    async def bearer(_refresh):
        return os.environ[f"{name}_TOKEN"]
    return SessionBinding(client=Client(os.environ["GATEWAY"], bearer), user_id=os.environ[f"{name}_ID"],
                          workspace_id=os.environ["WORKSPACE"], project_id=os.environ["PROJECT"])


def approval_agent(model, *tools):
    return create_agent(model, tools, context_schema=SessionBinding, checkpointer=MemorySaver(),
                        middleware=[SynvedaMiddleware(), HumanInTheLoopMiddleware(interrupt_on={"pay": True})])


async def main():
    paid = []

    async def pay(amount: int) -> str:
        """Pay an invoice."""
        paid.append(amount)
        return f"paid {amount}"

    model = ScriptedModel(messages=iter([
        pay_call(), pay_call(), AIMessage("The invoice is paid."), AIMessage("Hello Alice."), AIMessage("Hello Bob.")]))
    agent = approval_agent(model, pay)
    await agent.ainvoke({"messages": [("user", "zephyr")]}, THREAD, context=binding("ALICE"))
    refused = None
    try:
        await agent.ainvoke(EDIT, THREAD, context=binding("MALLORY"))
    except ApiError as error:
        refused = error.detail["kind"]
    await agent.ainvoke(None, THREAD, context=binding("BOB"))
    await agent.ainvoke(APPROVE, THREAD, context=binding("BOB"))
    approver_prompt = model.prompts[-1]
    await agent.ainvoke({"messages": [("user", "hello from alice")]}, THREAD, context=binding("ALICE"))
    await agent.ainvoke({"messages": [("user", "hello from bob")]}, THREAD, context=binding("BOB"))
    state = (await agent.aget_state(THREAD)).values
    print(json.dumps({"session_id": recorded_session_id(state, os.environ["ALICE_ID"]),
                      "second_session_id": recorded_session_id(state, os.environ["BOB_ID"]), "refused": refused,
                      "paid": paid, "owner_prompt": model.prompts[0], "approver_prompt": approver_prompt,
                      "second_question_prompt": model.prompts[-1]}))


if __name__ == "__main__":
    asyncio.run(main())
