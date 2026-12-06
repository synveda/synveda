"""What SQLite and PostgreSQL checkpointers and a LangSmith tracer keep from a governed conversation."""
import os
import tempfile
import unittest
import uuid
from pathlib import Path

import psycopg

from fake_gateway import TOKEN_PREFIX, FakeGateway
from langchain.agents import create_agent
from langchain.agents.middleware import HumanInTheLoopMiddleware
from langchain.tools import tool
from langchain_core.messages import AIMessage
from langchain_core.tracers.langchain import LangChainTracer
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langsmith import Client as LangSmithClient
from langsmith._internal._serde import dumps_json  # what LangSmith's client uploads runs with
from psycopg import sql
from psycopg.rows import tuple_row
from synveda import ApiError, TransportError
from synveda_langgraph import SessionBinding, SynvedaMiddleware, recall, recorded_session_id
from test_middleware import APPROVE, EDIT, KNOWLEDGE, THREAD, ScriptedModel, pay_call, recall_call

SUPPLIED = ("SHARED cut-off", "ALICE salary", "RECALLED rule")
# An administrator URL for a disposable PostgreSQL server. CI sets it; without it the PostgreSQL scans skip locally.
POSTGRES_ADMIN_URL = os.environ.get("SYNVEDA_LANGGRAPH_POSTGRES")


@tool
async def pay(amount: int) -> str:
    """Pay an invoice."""
    return f"paid {amount}"


@tool
async def look_up() -> str:
    """Look up the cut-off."""
    return "SHARED cut-off"


class UploadRecorder(LangSmithClient):
    """Keeps each run as LangSmith's client would serialise it for upload, and sends nothing."""

    def __init__(self):
        super().__init__(api_url="http://langsmith.invalid", api_key="unused", auto_batch_tracing=False)
        self.uploads = []

    def create_run(self, *args, **kwargs):
        self.uploads.append(dumps_json([args, kwargs]))

    update_run = create_run

    def uploaded(self) -> bytes:
        return b"\n".join(self.uploads)


async def stored_in_sqlite(saver: AsyncSqliteSaver) -> bytes:
    """Every value in every table of the checkpointer's database."""
    tables = await (await saver.conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).fetchall()
    values = []
    for (table,) in tables:
        for row in await (await saver.conn.execute(f'SELECT * FROM "{table}"')).fetchall():
            values += [value if isinstance(value, bytes) else str(value).encode() for value in row]
    return b"\n".join(values)


POSTGRES_COLUMN = {
    # bytea's text form is hex, so read it as stored.
    "bytea": "SELECT {column} FROM {table} WHERE {column} IS NOT NULL",
    # jsonb's text form escapes quotes and newlines, so read every value in it, strings unescaped.
    "jsonb": "SELECT node #>> '{{}}' FROM {table}, jsonb_path_query({column}, 'strict $.**') AS node"
             " WHERE node <> 'null'",
}


async def stored_in_postgres(saver: AsyncPostgresSaver) -> bytes:
    """Every value in every table of the checkpointer's database."""
    async with saver.conn.cursor(row_factory=tuple_row) as cursor:
        await cursor.execute(
            "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'")
        values = []
        for table, column, data_type in await cursor.fetchall():
            query = POSTGRES_COLUMN.get(data_type, "SELECT {column}::text FROM {table} WHERE {column} IS NOT NULL")
            await cursor.execute(sql.SQL(query).format(column=sql.Identifier(column), table=sql.Identifier(table)))
            values += [value if isinstance(value, bytes) else value.encode() for (value,) in await cursor.fetchall()]
    return b"\n".join(values)


def found_in(blob: bytes, *texts: str) -> list[str]:
    """The texts the blob holds, so a failure names them without printing the blob."""
    return [text for text in texts if text.encode() in blob]


class Scans:
    """The scans each checkpointer's tests run. A subclass provides `checkpointer` and `stored`."""

    async def asyncSetUp(self):
        self.gateway = FakeGateway({**KNOWLEDGE, "rule": ({"alice", "bob"}, "RECALLED rule")})
        self.gateway.found_only_by_recall = {"rule"}
        self.saver = await self.checkpointer()
        self.langsmith = UploadRecorder()
        self.config = {**THREAD, "callbacks": [LangChainTracer(client=self.langsmith)]}

    def agent(self, *replies):
        self.model = ScriptedModel(messages=iter([AIMessage(r) if isinstance(r, str) else r for r in replies]))
        return create_agent(self.model, [pay, recall, look_up], context_schema=SessionBinding, checkpointer=self.saver,
                            middleware=[SynvedaMiddleware(), HumanInTheLoopMiddleware(interrupt_on={"pay": True})])

    def binding(self, user):
        return SessionBinding(client=self.gateway.client(user), user_id=user, workspace_id="w")

    async def ask(self, agent, user, text):
        return await agent.ainvoke({"messages": [("user", text)]}, self.config, context=self.binding(user))

    async def test_neither_keeps_the_token_and_only_traces_keep_the_knowledge(self):
        agent = self.agent(recall_call("RECALLED"), pay_call(), "done", "offline")
        await self.ask(agent, "alice", "pay the invoice")
        await agent.ainvoke(APPROVE, self.config, context=self.binding("bob"))
        self.gateway.reachable = False
        with self.assertLogs("synveda_langgraph", "WARNING"):
            await self.ask(agent, "alice", "are you there?")
        self.assertIsNone(recorded_session_id((await agent.aget_state(THREAD)).values, "alice"))

        checkpoints, traces = await self.stored(), self.langsmith.uploaded()
        self.assertEqual(found_in("\n".join(self.model.prompts).encode(), *SUPPLIED), list(SUPPLIED))
        self.assertEqual(found_in(checkpoints, *SUPPLIED, TOKEN_PREFIX), [])
        asked = ["pay the invoice", "are you there?"]
        self.assertEqual(found_in(checkpoints, *asked), asked)
        self.assertEqual(found_in(traces, *SUPPLIED, TOKEN_PREFIX), list(SUPPLIED))

    async def test_a_refused_or_expired_credential_leaves_no_token_and_no_checkpointed_knowledge(self):
        agent = self.agent(pay_call(), "never")
        await self.ask(agent, "alice", "pay the invoice")
        with self.assertRaises(ApiError), self.assertLogs("synveda_langgraph", "WARNING"):
            await agent.ainvoke(EDIT, self.config, context=self.binding("mallory"))

        async def expired(_refresh):
            raise RuntimeError("login expired")
        bob = SessionBinding(client=self.gateway.client_with(expired), user_id="bob", workspace_id="w")
        with self.assertRaises(TransportError):
            await agent.ainvoke(APPROVE, self.config, context=bob)

        given = ["SHARED cut-off", "ALICE salary"]  # what alice's turn supplied; nothing was looked up
        failures = ["policy_denied", "failed (credential)"]
        self.assertEqual(found_in(await self.stored(), *given, TOKEN_PREFIX), [])
        self.assertEqual(found_in(self.langsmith.uploaded(), TOKEN_PREFIX, *given, *failures), given + failures)

    async def test_the_scans_find_a_token_or_knowledge_put_in_the_conversation(self):
        agent = self.agent(AIMessage("", tool_calls=[{"name": "look_up", "args": {}, "id": "look-0"}]), "noted")
        await self.ask(agent, "alice", f"my token is {TOKEN_PREFIX}alice")
        planted = ["SHARED cut-off", TOKEN_PREFIX]
        self.assertEqual(found_in(await self.stored(), *planted), planted)
        self.assertEqual(found_in(self.langsmith.uploaded(), TOKEN_PREFIX), [TOKEN_PREFIX])


class SqliteStorageTests(Scans, unittest.IsolatedAsyncioTestCase):
    async def checkpointer(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        return await self.enterAsyncContext(AsyncSqliteSaver.from_conn_string(str(Path(folder, "threads.db"))))

    async def stored(self) -> bytes:
        return await stored_in_sqlite(self.saver)


class PostgresStorageTests(Scans, unittest.IsolatedAsyncioTestCase):
    async def checkpointer(self):
        if not POSTGRES_ADMIN_URL:
            if os.environ.get("CI"):
                self.fail("CI must set SYNVEDA_LANGGRAPH_POSTGRES")
            self.skipTest("SYNVEDA_LANGGRAPH_POSTGRES names no disposable PostgreSQL server")
        database = f"checkpoints_{uuid.uuid4().hex}"
        await administer(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database)))
        self.addAsyncCleanup(administer, sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(database)))
        url = psycopg.conninfo.make_conninfo(POSTGRES_ADMIN_URL, dbname=database)
        saver = await self.enterAsyncContext(AsyncPostgresSaver.from_conn_string(url))
        await saver.setup()
        return saver

    async def stored(self) -> bytes:
        return await stored_in_postgres(self.saver)


async def administer(statement: sql.Composable) -> None:
    async with await psycopg.AsyncConnection.connect(POSTGRES_ADMIN_URL, autocommit=True) as admin:
        await admin.execute(statement)
