import asyncio
import json
import traceback
import unittest
from pathlib import Path

import httpx
from synveda import SDK_VERSION, ApiError, Client, TransportError

PARENT = "00-11111111111111111111111111111111-2222222222222222-01"


class ClientTests(unittest.IsolatedAsyncioTestCase):
    async def test_gateway_response_trace_after_edge_replacement(self):
        server_trace = "abcdef0123456789abcdef0123456789"
        header, status = server_trace, 200
        def handler(request):
            self.assertEqual(request.headers["traceparent"], PARENT)
            return httpx.Response(status, headers={"x-synveda-trace-id": header}, json={"kind": "forbidden"})
        client = await self.client(handler)
        self.assertEqual((await client.request("get_me", traceparent=PARENT)).trace_id, server_trace)
        status = 403
        with self.assertRaises(ApiError) as caught:
            await client.request("get_me", traceparent=PARENT)
        self.assertEqual(caught.exception.trace_id, server_trace)
        status = 200
        for header in ("invalid", "0" * 32, "f" * 33):
            self.assertEqual((await client.request("get_me", traceparent=PARENT)).trace_id, PARENT[3:35])

    async def client(self, handler, token=None, **options):
        async def default_token(_refresh):
            return "synthetic-token"
        client = Client("http://fixture.test", token or default_token, **options)
        await client._http.aclose()
        client._http = httpx.AsyncClient(transport=httpx.MockTransport(handler), follow_redirects=False)
        self.addAsyncCleanup(client.aclose)
        return client

    async def test_shared_wire_fixtures(self):
        fixtures = json.loads((Path(__file__).parents[2] / "fixtures/wire.json").read_text())
        observed = []
        def handler(request):
            fixture = fixtures[len(observed)]
            observed.append(request)
            return httpx.Response(200, json=fixture["response"])
        client = await self.client(handler)
        for fixture in fixtures:
            options = dict(fixture["options"])
            if "idempotencyKey" in options:
                options["idempotency_key"] = options.pop("idempotencyKey")
            result = await client.request(fixture["operation"], **options, traceparent=PARENT)
            self.assertEqual(result.data, fixture["response"])
            self.assertEqual(result.trace_id, PARENT[3:35])
            request = observed[-1]
            self.assertEqual(request.method, fixture["method"])
            self.assertEqual(request.url.raw_path.decode(), fixture["url"])
            self.assertEqual(json.loads(request.content) if request.content else None, fixture["body"])
            self.assertEqual(request.headers["authorization"], "Bearer synthetic-token")
            self.assertEqual(request.headers["x-synveda-client"], f"synveda-python/{SDK_VERSION}")
            self.assertEqual(request.headers.get("idempotency-key"), options.get("idempotency_key"))
            self.assertEqual(request.headers["traceparent"], PARENT)

    async def test_one_client_interleaves_explicit_sessions_without_inheriting_a_task(self):
        seen = []
        async def handler(request):
            seen.append(request.url.path)
            session_id = request.url.path.rsplit("/", 1)[-1]
            if session_id == "denied":
                return httpx.Response(404, json={"kind": "not_found"})
            await asyncio.sleep(0.02 if session_id == "first" else 0)
            return httpx.Response(200, json={"id": session_id})

        client = await self.client(handler)
        results = await asyncio.gather(*(client.request("get_session", path={"session_id": session_id})
                                         for session_id in ("first", "second", "denied")),
                                       return_exceptions=True)
        self.assertEqual(results[0].data["id"], "first")
        self.assertEqual(results[1].data["id"], "second")
        self.assertIsInstance(results[2], ApiError)
        self.assertEqual(results[2].status, 404)
        self.assertEqual(set(seen), {"/v1/sessions/first", "/v1/sessions/second", "/v1/sessions/denied"})

    async def test_bounded_safe_refresh(self):
        refreshes, calls = [], []
        async def token(refresh):
            refreshes.append(refresh)
            return "fresh" if refresh else "expired"
        def handler(request):
            calls.append(request)
            return httpx.Response(200 if request.headers["authorization"] == "Bearer fresh" else 401, json={"kind": "unauthenticated"})
        client = await self.client(handler, token)
        await client.request("get_me")
        self.assertEqual(refreshes, [False, True])
        with self.assertRaises(ApiError):
            await client.request("append_session_events", path={"session_id": "s1"}, body={"events": []})
        self.assertEqual(refreshes, [False, True, False])
        self.assertEqual(len(calls), 3)

    async def test_rate_limit_is_not_silently_retried(self):
        calls = []
        def handler(request):
            calls.append(request)
            return httpx.Response(429, headers={"retry-after": "7"}, json={"kind": "rate_limited"})
        client = await self.client(handler)
        with self.assertRaises(ApiError) as caught:
            await client.request("get_me")
        self.assertEqual(caught.exception.retry_after, "7")
        self.assertEqual(len(calls), 1)

    async def test_redirect_size_and_json(self):
        replies = [httpx.Response(302, headers={"location": "https://foreign.test"}, json={"kind": "redirect"}),
                   httpx.Response(200, content=b"x" * 2048), httpx.Response(200, content=b"not JSON")]
        client = await self.client(lambda _request: replies.pop(0), max_response_bytes=1024)
        with self.assertRaises(ApiError):
            await client.request("get_me")
        for kind in ("response_too_large", "invalid_response"):
            with self.assertRaises(TransportError) as caught:
                await client.request("get_me")
            self.assertEqual(caught.exception.kind, kind)
        self.assertEqual(replies, [])

    async def test_deadline_and_cancellation_include_token_provider(self):
        async def token(_refresh):
            await asyncio.sleep(60)
        client = await self.client(lambda _: self.fail("no request"), token, timeout=0.02)
        with self.assertRaises(TransportError) as caught:
            await client.request("get_me")
        self.assertEqual(caught.exception.kind, "timeout")
        task = asyncio.create_task(client.request("get_me"))
        await asyncio.sleep(0)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task

    async def test_invalid_parameters_fail_before_authentication(self):
        async def token(_refresh):
            self.fail("must not resolve credentials")
        client = await self.client(lambda _: self.fail("no request"), token)
        for operation, options in [("get_session", {}), ("get_session", {"path": {"session_id": ".."}}),
                                   ("get_me", {"query": {"token": "wrong"}}),
                                   ("open_session", {"body": {"workspace_id": "w1", "client_name": "test"}})]:
            with self.assertRaises(ValueError):
                await client.request(operation, **options)

    async def test_idempotent_refresh_preserves_request_and_transient_errors_are_explicit(self):
        calls = []
        async def token(refresh):
            return "fresh" if refresh else "expired"
        def handler(request):
            calls.append(request)
            return httpx.Response(401 if len(calls) == 1 else 503, json={"kind": "unavailable"})
        client = await self.client(handler, token)
        with self.assertRaises(ApiError) as caught:
            await client.request("open_session", body={"workspace_id": "w1", "client_name": "test"}, idempotency_key="stable")
        self.assertEqual(caught.exception.status, 503)
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0].content, calls[1].content)
        for header in ("traceparent", "idempotency-key"):
            self.assertEqual(calls[0].headers[header], calls[1].headers[header])

    async def test_provider_errors_never_include_credentials(self):
        async def token(_refresh):
            raise ValueError("Bearer private-credential")
        client = await self.client(lambda _: self.fail("no request"), token)
        with self.assertRaises(TransportError) as caught:
            await client.request("get_me")
        self.assertNotIn("private-credential", str(caught.exception))
        self.assertEqual(caught.exception.kind, "credential")

    async def test_transport_errors_keep_no_underlying_exception_or_request_frame(self):
        async def failing_provider(_refresh):
            raise ValueError("Bearer private-credential")
        async def slow_provider(_refresh):
            await asyncio.sleep(60)
        def refused(request):
            raise httpx.ConnectError("refused", request=request)
        def stalled(request):
            raise httpx.ReadTimeout("stalled", request=request)
        def malformed(_request):
            return httpx.Response(200, content=b"not JSON")
        cases = [("credential", malformed, failing_provider, {}), ("transport", refused, None, {}),
                 ("timeout", stalled, None, {}), ("timeout", malformed, slow_provider, {"timeout": 0.02}),
                 ("invalid_response", malformed, None, {}),
                 ("response_too_large", malformed, None, {"max_response_bytes": 1})]
        for kind, handler, token, options in cases:
            with self.subTest(kind=kind, handler=handler.__name__):
                client = await self.client(handler, token, **options)
                # `assertRaises` clears the traceback this test reads.
                [error] = await asyncio.gather(client.request("get_me"), return_exceptions=True)
                self.assertIsInstance(error, TransportError)
                self.assertEqual(error.kind, kind)
                self.assertIsNone(error.__cause__)
                self.assertIsNone(error.__context__)
                frames = [frame.f_code.co_name for frame, _ in traceback.walk_tb(error.__traceback__)]
                self.assertEqual(frames[-1], "request")

    async def test_an_unusable_token_is_a_credential_failure(self):
        async def token(_refresh):
            return "not a header value\n"
        client = await self.client(lambda _: self.fail("no request"), token)
        with self.assertRaises(TransportError) as caught:
            await client.request("get_me")
        self.assertEqual(caught.exception.kind, "credential")


if __name__ == "__main__":
    unittest.main()
