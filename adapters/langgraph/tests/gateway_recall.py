"""Looks up Knowledge on a live gateway, then hands the turn over; driven by the gateway's session_handover test."""
import asyncio
import json

from gateway_handover import THREAD, approval_agent, binding
from langchain_core.messages import AIMessage
from synveda_langgraph import recall
from test_middleware import APPROVE, ScriptedModel, pay_call, recall_call


async def pay(amount: int) -> str:
    """Pay an invoice."""
    return f"paid {amount}"


async def main():
    model = ScriptedModel(messages=iter([recall_call("qwyjibo"), recall_call("zephyr"), pay_call(), AIMessage("done")]))
    agent = approval_agent(model, pay, recall)
    await agent.ainvoke({"messages": [("user", "pay the invoice")]}, THREAD, context=binding("ALICE"))
    await agent.ainvoke(APPROVE, THREAD, context=binding("BOB"))
    print(json.dumps({"prompts": model.prompts}))


asyncio.run(main())
