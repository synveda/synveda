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

- **Storage.** Checkpoints hold the conversation but no token or Knowledge.
  Tracing tools record model input, which includes the Knowledge.
- **Approvals.** Another person can resume a paused run with their own
  `SessionBinding`. They need permission to write to the original Session, and the
  model then sees only Knowledge both people may read. If Synveda refuses them or cannot
  be reached, the tool does not run and their approval or edit is discarded. A rejection
  or reply they typed stays in the thread, and the model reads it. Your application
  decides who may resume, and must use a checkpointer.
- **A second person's own question** goes to their own Session, without Knowledge.
- **Outages.** The run continues without Knowledge, logs a warning and sends the
  missing events on that person's next turn. Each model or tool call waits up to the
  client's `timeout`, so set a short one.
- **Ending a Session.** `recorded_session_id(state.values, user_id)` returns the
  Session for Capture or for ending it. A thread whose Session has ended is refused.
- **With `synveda mcp`**, use `--writes host` so a turn is not recorded twice.

Run `make langgraph-check`, or `make langgraph-acceptance` for the test against a
real gateway. Both need `SYNVEDA_PYTHON` to name a Python with the pinned versions.
