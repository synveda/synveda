# synveda-sdk

A typed async client for the [Synveda](https://github.com/synveda/synveda) public API. It covers
Sessions, observations, context runs, approved Skills, Knowledge proposals and expansion, and
audit pages. Request and response types are generated from Synveda's checked OpenAPI contract.
The gateway enforces policy, tenancy and audit; the client only calls it.

Requires Python 3.11 or later.

```python
from synveda import Client, operations

async def bearer(refresh: bool) -> str:
    return await get_token(refresh)

async with Client("https://synveda.example.com", bearer) as client:
    context = await operations.create_context_run(
        client, {"query": "What did we decide about invoice cut-offs?"},
        path={"session_id": session_id}, idempotency_key=f"{turn_id}-context")
    print(context.data["rendered"])
```

The bearer callback is yours: an OIDC client, or `synveda auth token --json` after
`synveda login`. `SDK_VERSION`, `API_VERSION` and `OPENAPI_SHA256` identify the build and the
contract it targets. The [SDK guide](https://github.com/synveda/synveda/tree/main/sdks#readme)
lists the server versions each release supports, and covers retries, timeouts and pagination.
Licensed under Apache-2.0.
