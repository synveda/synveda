# Python and TypeScript SDKs

Typed clients for the Synveda API, for an agent, script or tool of your own. You can:

- open a session, record events and end it;
- get context for a session, and search or expand knowledge;
- propose knowledge for review;
- list approved Skills and read their files;
- read audit events and see who you are signed in as.

The SDKs only make the calls. The server checks access, applies policy and writes the
audit log. To record what Claude Code, Codex or Copilot does,
[connect the client](../docs/AGENT_SETUP.md) instead.

Both SDKs are release candidates and cover 17 operations. The
[OpenAPI contract](../docs/api/openapi.json) describes the whole API.

## Install

```sh
npm install @synveda/sdk@next
pip install "synveda-sdk>=0.1.0rc1"
```

They need Node 22 or Python 3.11, or later.

Each candidate is tested against one server release. For an older server, install the
version listed under [Published candidates](#published-candidates).

## Example

This opens a session, asks for context and ends the session. It uses your
`synveda login` sign-in, and sends your token only to the server you signed in to.
Replace `WORKSPACE_ID` and `PROJECT_ID` with your own. After
[`synveda setup`](../docs/AGENT_SETUP.md#3-choose-the-project-for-your-repository), both are
in `.synveda/config.json`; the `get_me` operation also lists them.

```typescript
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { Client } from "@synveda/sdk";

const execFileAsync = promisify(execFile);
const cliCredentials = async () => JSON.parse((await execFileAsync("synveda", ["auth", "token", "--json"])).stdout);
const gatewayUrl = (await cliCredentials()).gateway_url;
const synveda = new Client(gatewayUrl, async () => {
  const current = await cliCredentials();
  if (current.gateway_url !== gatewayUrl) {
    console.error(`Signed in to ${current.gateway_url}, not ${gatewayUrl}.`);
    throw new Error("gateway changed");
  }
  return current.access_token;
});

const runId = randomUUID();
const session = await synveda.request("open_session", {
  body: { workspace_id: WORKSPACE_ID, project_id: PROJECT_ID, client_name: "release-bot" },
  idempotencyKey: `${runId}-session`,
});
const path = { session_id: session.data.id };
const context = await synveda.request("create_context_run", {
  path,
  body: { query: "How should ingestion retries behave?" },
  idempotencyKey: `${runId}-context`,
});
console.log(context.data.rendered);
await synveda.request("end_session", { path, body: { status: "ended" } });
```

<details>
<summary>The same in Python</summary>

```python
import asyncio, json, subprocess, sys, uuid
from synveda import Client, operations

def cli_credentials() -> dict:
    result = subprocess.run(["synveda", "auth", "token", "--json"], capture_output=True, text=True, check=True)
    return json.loads(result.stdout)

async def main() -> None:
    gateway_url = (await asyncio.to_thread(cli_credentials))["gateway_url"]

    async def token(_refresh: bool) -> str:
        current = await asyncio.to_thread(cli_credentials)
        if current["gateway_url"] != gateway_url:
            print(f"Signed in to {current['gateway_url']}, not {gateway_url}.", file=sys.stderr)
            raise RuntimeError("gateway changed")
        return current["access_token"]

    run_id = uuid.uuid4()
    async with Client(gateway_url, token) as synveda:
        session = await operations.open_session(
            synveda,
            {"workspace_id": WORKSPACE_ID, "project_id": PROJECT_ID, "client_name": "release-bot"},
            idempotency_key=f"{run_id}-session",
        )
        path = {"session_id": session.data["id"]}
        context = await operations.create_context_run(
            synveda,
            {"query": "How should ingestion retries behave?"},
            path=path,
            idempotency_key=f"{run_id}-context",
        )
        print(context.data["rendered"])
        await operations.end_session(synveda, {"status": "ended"}, path=path)

asyncio.run(main())
```

</details>

## Using the client

### Sessions

Open one Synveda Session per task and store its ID with your own task state. Pass the
same ID to later SDK and MCP calls. Reconnecting does not start or end a task. Your code
asks Synveda to look for learnings with `create_capture_batch`, and ends the Session with
`end_session`.

### Sign-in

You supply an async function that returns a bearer token. Python passes it
`refresh: bool`; TypeScript passes `refresh: boolean` and an `AbortSignal`. Use your own
OIDC client, or run `synveda auth token --json` after `synveda login`. With CLI
credentials, always connect to the `gateway_url` that command returns. Never take the
address from a repository file, because it would receive your token.

If the function fails, you get only a `TransportError` with kind `credential`; the SDK
does not report the function's own error because it can contain a credential. Print a
safe reason yourself, as the example does, or run
`synveda auth token --json >/dev/null` to see the CLI's error without the token.

### Errors, timeouts and retries

- A refused call raises `ApiError`, with the status and the server's error details. A
  timeout or network failure raises `TransportError`.
- The default deadline is 30 seconds and the maximum is 120. Bodies are limited to 8 MiB
  by default and 64 MiB at most.
- To cancel, use an `AbortSignal` in TypeScript or cancel the task in Python. Your token
  function must also stop when it is cancelled.
- Some calls, such as opening a session or getting context, need an idempotency key. Use a
  new key for each piece of work and reuse it only to retry. A retry returns the first
  result, or a `409` if that result no longer applies.
- After a `401`, the SDK refreshes the token and retries once, but only for `GET` requests and
  calls that need an idempotency key, and only if your function returns a different token.
  Otherwise you get the `401` as an `ApiError`. Knowledge search and expand are not retried.
  Everything else is up to you, including rate limits.
- Appending events uses your `client_event_id` values and is never retried for you.
- Pagination is explicit: pass the returned `after` or cursor value to the next call.

Responses include the status, `Retry-After` and a trace ID to quote when you report a
problem. The SDKs refuse redirects, and never log requests, credentials or content.

### Imports

Python: `Client`, `ApiError` and `TransportError` from `synveda`, and the typed calls in
`synveda.operations`. TypeScript: the same names from `@synveda/sdk`, with
`client.request(operationId, options)`. Both export `SDK_VERSION`, the
SDK's own version, and `API_VERSION` and `OPENAPI_SHA256`, which describe the server it was
built for, not the one you are connected to.

## Published candidates

Install a candidate by its exact version, such as `npm install @synveda/sdk@0.1.0-rc.2` or
`pip install synveda-sdk==0.1.0rc2`. npm's `next` dist-tag names the newest candidate; `latest`
stays on the deprecated placeholder `0.0.0-bootstrap.0` until the first final release. pip
skips prereleases unless a requirement names one, such as `==0.1.0rc2`, or `--pre` is given.

| npm | Python | Built for server |
| --- | --- | --- |
| `0.1.0-rc.2` | `0.1.0rc2` | v0.4.13 |
| `0.1.0-rc.1` | `0.1.0rc1` | v0.4.12 |

Each candidate is tested against that server on Linux AMD64 with Node 22 and Python 3.11.
Its packages are also checked on Node 24 and Python 3.14. Before 1.0, a breaking change gets a new minor version. A defective
version is deprecated or yanked, never replaced. The npm package and the Python files carry
provenance attestations; [Published archives](MAINTAINING.md#published-archives) lists their
digests.

## Build and release

See [Maintaining the SDKs](MAINTAINING.md).
