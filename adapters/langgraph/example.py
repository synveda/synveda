"""Holds one conversation and offers what was said for review; see the README."""
import asyncio
import json
import os
import subprocess
import sys
import uuid

from langchain.agents import create_agent
from langchain.chat_models import init_chat_model
from langgraph.checkpoint.memory import InMemorySaver
from synveda import Client
from synveda import operations as api
from synveda_langgraph import SessionBinding, SynvedaMiddleware, recorded_session_id


async def converse(client, project_id, model, message):
    me = (await api.get_me(client)).data
    workspace_id = next(project["workspace_id"] for project in me["projects"] if project["id"] == project_id)
    binding = SessionBinding(client, me["principal"]["subject"], workspace_id, project_id)
    agent = create_agent(model, middleware=[SynvedaMiddleware()], context_schema=SessionBinding,
                         checkpointer=InMemorySaver())
    thread = {"configurable": {"thread_id": str(uuid.uuid4())}}
    result = await agent.ainvoke({"messages": [("user", message)]}, thread, context=binding)

    state = await agent.aget_state(thread)
    session_id = recorded_session_id(state.values, binding.user_id)
    if session_id:
        await api.end_session(client, {"status": "ended"}, path={"session_id": session_id})
    else:
        print("Synveda did not receive the whole conversation, so it was not offered for review.", file=sys.stderr)
    return result["messages"][-1].text


def cli_credentials():
    """What `synveda login` saved, refreshed if it has expired."""
    return json.loads(subprocess.check_output(["synveda", "auth", "token", "--json"]))


async def main():
    project_id, message = sys.argv[1:]

    gateway_url = cli_credentials()["gateway_url"]

    async def bearer(_refresh):
        current = await asyncio.to_thread(cli_credentials)
        if current["gateway_url"] != gateway_url:
            print(f"Signed in to {current['gateway_url']}, not {gateway_url}.", file=sys.stderr)
            raise RuntimeError("gateway changed")
        return current["access_token"]

    async with Client(gateway_url, bearer) as client:
        print(await converse(client, project_id, init_chat_model(os.environ["MODEL"]), message))


if __name__ == "__main__":
    asyncio.run(main())
