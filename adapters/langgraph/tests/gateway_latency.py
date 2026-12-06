"""Times the LangGraph adapter on a live gateway; driven by the gateway's session_handover test.

Each turn asks one question. The model looks something up and then answers, so a turn makes two
model calls and one tool call. Turns are timed with and without SynvedaMiddleware, and the client
times each gateway call the adapter makes.
"""
import asyncio
import itertools
import json
import math
import os
from dataclasses import dataclass
from time import perf_counter

from gateway_handover import binding
from langchain.agents import create_agent
from langchain_core.messages import AIMessage
from langgraph.checkpoint.memory import MemorySaver
from synveda import Client
from synveda_langgraph import SessionBinding, SynvedaMiddleware
from test_middleware import ScriptedModel
from test_storage import look_up


@dataclass
class GatewayCall:
    operation: str
    seconds: float
    context_run_id: str | None
    failed: bool = False


@dataclass
class TimedThread:
    """Seconds per turn, and how many of them each turn spent waiting on the gateway."""

    turns: list[float]
    gateway_waits: list[float]
    calls: list[GatewayCall]


class GatewayRecorder(Client):
    """Times each gateway call, failed ones too, and notes the context run each create_context_run returns."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.calls: list[GatewayCall] = []

    async def request(self, operation, **kwargs):
        started = perf_counter()
        try:
            response = await super().request(operation, **kwargs)
        except BaseException:
            self.calls.append(GatewayCall(operation, perf_counter() - started, None, failed=True))
            raise
        context_run_id = response.data["id"] if operation == "create_context_run" else None
        self.calls.append(GatewayCall(operation, perf_counter() - started, context_run_id))
        return response


def look_up_then_answer():
    """Two model calls a turn: the first composes the turn's context run and the second replays it."""
    turn = 0
    while True:
        yield AIMessage("", tool_calls=[{"name": "look_up", "args": {}, "id": f"look-{turn}"}])
        yield AIMessage("Noted.")
        turn += 1


async def timed_thread(thread_id: str, turns: int, *, with_adapter: bool = True) -> TimedThread:
    """`turns` questions in a new thread on a new client."""
    alice = binding("ALICE", GatewayRecorder)
    timed = TimedThread([], [], alice.client.calls)
    async with alice.client:
        agent = create_agent(ScriptedModel(messages=look_up_then_answer()), [look_up], context_schema=SessionBinding,
                             checkpointer=MemorySaver(), middleware=[SynvedaMiddleware()] if with_adapter else [])
        thread = {"configurable": {"thread_id": thread_id}}
        for turn in range(turns):
            earlier, started = len(timed.calls), perf_counter()
            await agent.ainvoke({"messages": [("user", f"zephyr question {turn}")]}, thread, context=alice)
            timed.turns.append(perf_counter() - started)
            timed.gateway_waits.append(sum(call.seconds for call in timed.calls[earlier:]))
    return timed


def summary(laps: list[float]) -> dict[str, float | int]:
    """Nearest-rank percentiles in milliseconds, as the eval reports compute them."""
    ordered = sorted(laps)

    def rank(quantile: float) -> float:
        return round(ordered[max(math.ceil(quantile * len(ordered)) - 1, 0)] * 1000, 1)

    return {"n": len(ordered), "p50": rank(0.50), "p95": rank(0.95), "p99": rank(0.99), "max": rank(1.0)}


def p50_by_quarter(laps: list[float]) -> list[float]:
    bounds = [len(laps) * quarter // 4 for quarter in range(5)]
    return [summary(laps[start:end])["p50"] for start, end in itertools.pairwise(bounds) if end > start]


async def main():
    turns, threads = int(os.environ["TURNS"]), int(os.environ["THREADS"])
    warm = await timed_thread("warm", turns)
    # A thread's first turn opens its Session on a new connection, so it is reported apart.
    first_turns, calls = warm.turns[:1], list(warm.calls)
    for thread in range(threads):
        new = await timed_thread(f"new-{thread}", 1)
        first_turns += new.turns
        calls += new.calls
    without_adapter = (await timed_thread("bare", turns, with_adapter=False)).turns
    later, later_gateway_waits = warm.turns[1:], warm.gateway_waits[1:]
    context_runs = [call for call in calls if call.operation == "create_context_run" and not call.failed]
    seen, composed, replayed = set(), [], []
    for call in context_runs:
        (replayed if call.context_run_id in seen else composed).append(call.seconds)
        seen.add(call.context_run_id)
    run_ids = [call.context_run_id for call in context_runs]
    print(json.dumps({
        "failed_gateway_calls": sum(call.failed for call in calls),
        "context_runs": len(seen),
        "replays_reuse_their_run": all(run_ids[i] == run_ids[i + 1] for i in range(0, len(run_ids), 2)),
        "turn": summary(later), "turn_gateway_wait": summary(later_gateway_waits),
        "turn_without_adapter": summary(without_adapter), "first_turn": summary(first_turns),
        "context_run": summary(composed), "context_run_replay": summary(replayed),
        "gateway_calls_per_turn": round(len(calls) / (turns + threads), 1),
        "p50_by_quarter": {"turn": p50_by_quarter(later), "turn_gateway_wait": p50_by_quarter(later_gateway_waits),
                           "turn_without_adapter": p50_by_quarter(without_adapter)},
    }))


if __name__ == "__main__":
    asyncio.run(main())
