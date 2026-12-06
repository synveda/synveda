# @synveda/sdk

A typed client for the [Synveda](https://github.com/synveda/synveda) public API. It covers
Sessions, observations, context runs, approved Skills, Knowledge proposals and expansion, and
audit pages. Request and response types are generated from Synveda's checked OpenAPI contract.
The gateway enforces policy, tenancy and audit; the client only calls it.

Requires Node 22 or later.

```typescript
import { Client } from "@synveda/sdk";

const client = new Client("https://synveda.example.com", getToken); // (refresh, signal) => Promise<string>
const context = await client.request("create_context_run", {
  path: { session_id: sessionId },
  body: { query: "What did we decide about invoice cut-offs?" },
  idempotencyKey: `${turnId}-context`,
});
console.log(context.data.rendered);
```

The bearer callback is yours: an OIDC client, or `synveda auth token --json` after
`synveda login`. `SDK_VERSION`, `API_VERSION` and `OPENAPI_SHA256` identify the build and the
contract it targets. The [SDK guide](https://github.com/synveda/synveda/tree/main/sdks#readme)
lists the server versions each release supports, and covers retries, timeouts and pagination.
Licensed under Apache-2.0.
