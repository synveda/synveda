# LangGraph adapter

Gives a LangGraph agent Synveda context and records its conversation in a
Synveda Session. It is experimental and unpublished, and is tested with
LangChain 1.5.2 and LangGraph 1.2.25. It is async only.

```python
agent = create_agent(
    model, tools,
    middleware=[SynvedaMiddleware(), ...],  # list it first
    context_schema=SessionBinding,
    checkpointer=checkpointer,
)
await agent.ainvoke(
    {"messages": [("user", "What is our FX settlement cut-off?")]},
    {"configurable": {"thread_id": "t-123"}},
    context=SessionBinding(client=user_client, user_id=user_id, workspace_id=workspace_id),
)
```

`user_client` is a `synveda.Client` with the end user's bearer provider, and
`user_id` is that token's subject. Create a `SessionBinding` for each run.

- **Storage.** Checkpoints hold the conversation, but no token and none of the Knowledge
  this adapter supplies. They do hold `synveda mcp` tool results, like any tool message,
  so protect them. Tracing tools record model input, which includes the Knowledge. Tests find
  no bearer token in the SQLite or PostgreSQL checkpointer, or in LangSmith's traces. Against
  a real gateway, SQLite checkpoints and traces hold none of the real tokens.
- **Looking things up.** Add `recall` to the agent's tools to let the model search
  Knowledge itself. It works only for the person who started the thread. The thread keeps
  the IDs of what was found, and the model sees the text of the 32 items found most
  recently until the question is answered.
- **Retries.** Use a checkpointer, and resume a failed run with `None` as its input. If
  you send the question again instead, give it the same message ID. Otherwise it is
  recorded as a new question.
- **Approvals.** Another person can resume a paused run with their own
  `SessionBinding`. They need permission to write to the original Session, and the
  model then sees only Knowledge already given to the person who asked, and only while
  both of them may read it. If Synveda refuses them or cannot be reached, the tool does not run and
  their approval or edit is discarded. A rejection or reply they typed stays in the
  thread, and the model reads it. Your application decides who may resume.
- **A second person's own question** goes to their own Session, without Knowledge.
- **Outages.** The run continues without Knowledge, logs a warning and sends the
  missing events on that person's next turn. If someone else resumes the turn first, the
  events go out with their token, and audit names them. Each model or tool call, and the
  end of the run, waits up to the client's `timeout`, so set a short one.
- **Erased content.** A message the gateway refuses because it was erased is left out
  with a warning. If it is the question being answered, only the person who asked can
  approve that turn's tools.
- **Ending a Session.** `recorded_session_id(state.values, user_id)` returns the
  Session for Capture or for ending it, or `None` while some of that person's messages are
  unsent. A thread whose Session has ended is refused.
- **With `synveda mcp`**, use `--writes host` so a turn is not recorded twice, and leave
  out this adapter's `recall`. Both tools have that name.

## Graphs built with `StateGraph`

The middleware's steps are also functions. Use `SynvedaMessagesState`, or your own state
derived from it, and run the graph with a `SessionBinding` and a thread ID as above.

```python
llm_with_tools = llm.bind_tools(tools)

async def model(state: SynvedaMessagesState, runtime: Runtime[SessionBinding]):
    return await ask_model(state, runtime, llm_with_tools.ainvoke)

graph = StateGraph(SynvedaMessagesState, context_schema=SessionBinding)
graph.add_node("question", record_question)          # first
graph.add_node("model", model)
graph.add_node("tools", ToolNode(tools, awrap_tool_call=check_tool_call))
graph.add_node("tool_results", record_tool_results)  # after the tools, before the model
graph.add_node("finish", finish_run)                 # last
graph.add_edge(START, "question")
graph.add_edge("question", "model")
graph.add_conditional_edges("model", tools_condition, {"tools": "tools", END: "finish"})
graph.add_edge("tools", "tool_results")
graph.add_edge("tool_results", "model")
graph.add_edge("finish", END)
agent = graph.compile(checkpointer=checkpointer)
```

Without `record_question` first, nothing is recorded and the model gets no Synveda context.
Put an approval's `interrupt()` in a node of its own between the model and the tools.
LangGraph runs an interrupted node again from the start, so in the model node it would call
the model twice. A node that answers a tool call itself, for example with a rejection, leads
to `record_tool_results`. `ask_model` refuses to run while a tool result is unrecorded.

## Example

`example.py` holds one conversation, then offers what was said for review. Run it from the
repository root after `synveda login`, with the virtual environment below and your model
provider's LangChain package installed in it.

```sh
export PYTHONPATH=sdks/python:adapters/langgraph
export MODEL=provider:model   # as LangChain's init_chat_model takes it
synveda setup                 # lists your projects
adapters/langgraph/.venv/bin/python adapters/langgraph/example.py PROJECT_ID \
  "We decided that the FX settlement cut-off is 16:00 London time."
```

Accept the decision in **New Learnings** in the console. Then run it again, as a new
conversation, with "When is our FX settlement cut-off?". The model is given the decision
without calling a tool.

## Tests

From the repository root:

```sh
python3 -m venv adapters/langgraph/.venv
adapters/langgraph/.venv/bin/python -m pip install --require-hashes -r adapters/langgraph/requirements.lock
make langgraph-check SYNVEDA_PYTHON="$PWD/adapters/langgraph/.venv/bin/python"
```

The PostgreSQL scans need a disposable server: set `SYNVEDA_LANGGRAPH_POSTGRES` to its
administrator URL, and each test creates and drops its own database. Without it they are
skipped, except in CI, where they fail.

```sh
docker run -d --rm --name langgraph-checkpoints -e POSTGRES_PASSWORD=checkpoints \
  -p 127.0.0.1:55432:5432 postgres:17.11-bookworm
docker exec langgraph-checkpoints timeout 60 sh -c 'until pg_isready -q -h 127.0.0.1; do sleep 1; done'
SYNVEDA_LANGGRAPH_POSTGRES=postgresql://postgres:checkpoints@127.0.0.1:55432/postgres \
  make langgraph-check SYNVEDA_PYTHON="$PWD/adapters/langgraph/.venv/bin/python"
docker stop langgraph-checkpoints
```

`make langgraph-acceptance`, with the same `SYNVEDA_PYTHON`, tests against a real gateway. It
also times the adapter on a small sample. To print a larger one, set
`SYNVEDA_LATENCY_TURNS` and `SYNVEDA_LATENCY_THREADS` and run:

```sh
SYNVEDA_PYTHON="$PWD/adapters/langgraph/.venv/bin/python" bash scripts/db-test.sh \
  --profile ingest-load -p synveda-gateway --test session_handover -- \
  --include-ignored --nocapture the_langgraph_adapter
```
