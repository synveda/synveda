"""Runs the example once with a scripted model; driven by the gateway's session_handover test."""
import asyncio
import json
import os

from example import converse
from langchain_core.messages import AIMessage
from synveda import Client
from test_middleware import ScriptedModel


async def main():
    async def bearer(_refresh):
        return os.environ["ALICE_TOKEN"]

    model = ScriptedModel(messages=iter([AIMessage("Noted.")]))
    async with Client(os.environ["GATEWAY"], bearer) as client:
        await converse(client, os.environ["PROJECT"], model, os.environ["MESSAGE"])
    print(json.dumps({"prompt": model.prompts[0]}))


asyncio.run(main())
