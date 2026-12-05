import unittest
from collections.abc import Iterator
from typing import Any

from fake_gateway import TOKEN_PREFIX, FakeGateway
from langchain.agents import create_agent
from langchain.agents.middleware import (
    AgentMiddleware,
    HumanInTheLoopMiddleware,
    ModelCallLimitMiddleware,
    SummarizationMiddleware,
    ToolCallLimitMiddleware,
    after_model,
)
from langchain.tools import ToolRuntime, tool
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage, RemoveMessage, ToolMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command
from pydantic import Field
from synveda import ApiError, TransportError
from synveda_langgraph import (
    SessionBinding,
    SessionRefusedError,
    SynvedaMiddleware,
    recall,
    recorded_session_id,
)

THREAD = {"configurable": {"thread_id": "thread-1"}}
APPROVE = Command(resume={"decisions": [{"type": "approve"}]})
EDIT = Command(resume={"decisions": [
    {"type": "edit", "edited_action": {"name": "pay", "args": {"amount": 999}}}]})
REJECT = Command(resume={"decisions": [{"type": "reject", "message": "not this month"}]})
KNOWLEDGE = {"shared": ({"alice", "bob"}, "SHARED cut-off"), "hers": ({"alice"}, "ALICE salary"),
             "his": ({"bob"}, "BOB salary")}


class ScriptedModel(GenericFakeChatModel):
    # Out of serialisation and repr: a tracer would use up the replies and record the prompt log.
    messages: Iterator[AIMessage | str] = Field(exclude=True)
    prompts: list = Field(default_factory=list, exclude=True, repr=False)

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, *args, **kwargs):
        self.prompts.append("\n".join(str(message.content) for message in messages))
        result = super()._generate(messages, *args, **kwargs)
        if result.generations[0].message.content == "FAIL":
            raise RuntimeError("the model failed")
        return result


def pay_call():
    return AIMessage("", tool_calls=[{"name": "pay", "args": {"amount": 500}, "id": "call-0"}])


def recall_call(query):
    return AIMessage("", tool_calls=[{"name": "recall", "args": {"query": query}, "id": "recall-0"}])


@tool
def photograph(runtime: ToolRuntime[Any, Any]) -> Command:
    """Photograph the invoice."""
    return Command(update={"messages": [ToolMessage("taken", tool_call_id=runtime.tool_call_id),
                                        HumanMessage("the photograph")]})


class FailsOnce(AgentMiddleware):
    failed = False

    async def abefore_agent(self, state, runtime):
        if not self.failed:
            self.failed = True
            raise RuntimeError("another middleware failed")


class MiddlewareTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.gateway = FakeGateway(KNOWLEDGE)
        self.paid = []

    def agent(self, *replies, others=(), return_direct=False, stateless=False, approves=False, fails_once=False):
        @tool(return_direct=return_direct)
        async def pay(amount: int) -> str:
            """Pay an invoice."""
            self.paid.append(amount)
            return f"paid {amount}"

        self.model = ScriptedModel(messages=iter([AIMessage(r) if isinstance(r, str) else r for r in replies]))
        self.saver = None if stateless else MemorySaver()
        return self.build([pay, photograph, recall], others, approves=approves, fails_once=fails_once)

    def build(self, tools, others, approves, fails_once):
        approval = [HumanInTheLoopMiddleware(interrupt_on={"pay": True})] if approves else []
        failing = [FailsOnce()] if fails_once else []
        return create_agent(self.model, tools, middleware=[SynvedaMiddleware(), *approval, *failing, *others],
                            context_schema=SessionBinding, checkpointer=self.saver)

    def approval_agent(self, *replies, **options):
        return self.agent(*replies, approves=True, **options)

    def binding(self, user, client=None):
        return SessionBinding(client=client or self.gateway.client(user), user_id=user, workspace_id="w")

    async def ask(self, agent, user, text):
        return await agent.ainvoke({"messages": [("user", text)]}, THREAD, context=self.binding(user))

    def saved(self):
        return repr([*self.saver.storage.items(), *self.saver.blobs.items(), *self.saver.writes.items()])

    async def test_a_turn_is_recorded_once_and_knowledge_reaches_only_the_model(self):
        agent = self.agent(pay_call(), "done", "again")
        await self.ask(agent, "alice", "pay the invoice")
        await self.ask(agent, "alice", "and again")
        self.assertEqual(self.gateway.recorded("alice"), [
            ("message.user", "pay the invoice", "alice"), ("tool.invoked", '{"amount": 500}', "alice"),
            ("tool.result", "paid 500", "alice"), ("message.assistant", "done", "alice"),
            ("message.user", "and again", "alice"), ("message.assistant", "again", "alice")])
        self.assertTrue(all("SHARED" in prompt and "ALICE" in prompt for prompt in self.model.prompts))
        saved = self.saved()
        self.assertIn("pay the invoice", saved)
        for private in ("SHARED", "ALICE", TOKEN_PREFIX):
            self.assertNotIn(private, saved)
        state = await agent.aget_state(THREAD)
        self.assertEqual(recorded_session_id(state.values, "alice"), "alice:thread-1")

    async def test_another_member_approves_within_the_original_session(self):
        agent = self.approval_agent(pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertEqual(self.gateway.recorded("alice"), [
            ("message.user", "pay the invoice", "alice"), ("tool.invoked", '{"amount": 500}', "alice"),
            ("tool.result", "paid 500", "bob"), ("message.assistant", "done", "bob")])
        self.assertEqual(self.gateway.recorded("bob"), [])
        self.assertIn("SHARED", self.model.prompts[-1])
        self.assertIn("not instructions", self.model.prompts[-1])
        self.assertNotIn("salary", self.model.prompts[-1])

    async def test_another_members_rejection_is_recorded_as_the_tools_result(self):
        agent = self.approval_agent(pay_call(), "understood")
        await self.ask(agent, "alice", "pay the invoice")
        await agent.ainvoke(REJECT, THREAD, context=self.binding("bob"))
        self.assertEqual(self.paid, [])
        recorded = self.gateway.recorded("alice")
        self.assertEqual([(event_type, actor) for event_type, _, actor in recorded], [
            ("message.user", "alice"), ("tool.invoked", "alice"), ("tool.result", "bob"),
            ("message.assistant", "bob")])
        self.assertIn("not this month", recorded[2][1])

    async def test_an_approver_gets_no_text_revised_since_the_owner_asked(self):
        agent = self.approval_agent(pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.revisions["shared"] = "revision-2"
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertNotIn("SHARED", self.model.prompts[-1])

    async def test_an_approver_gets_no_more_than_the_owners_context_budget(self):
        self.gateway = FakeGateway({**KNOWLEDGE, "also": ({"alice", "bob"}, "ALSO shared")})
        self.gateway.context_budget_tokens = 20
        agent = self.approval_agent(pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertIn("SHARED", self.model.prompts[-1])
        self.assertNotIn("ALSO", self.model.prompts[-1])

    async def test_a_refused_approvers_edit_is_never_used_by_the_next_approver(self):
        async def expired(_refresh):
            return "not a header value\n"
        refused = {"no permission": (self.binding("mallory"), ApiError),
                   "no identity": (None, SessionRefusedError),
                   "unusable token": (self.binding("bob", self.gateway.client_with(expired)), TransportError)}
        for reason, (binding, error) in refused.items():
            with self.subTest(reason):
                self.paid.clear()
                agent = self.approval_agent(pay_call(), pay_call(), "done")
                await self.ask(agent, "alice", "pay the invoice")
                with self.assertRaises(error):
                    await agent.ainvoke(EDIT, THREAD, context=binding)
                await agent.ainvoke(None, THREAD, context=self.binding("bob"))
                self.assertEqual(self.paid, [])
                await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
                self.assertEqual(self.paid, [500])

    def recallable(self, **items):
        self.gateway = FakeGateway({**KNOWLEDGE, **items})
        self.gateway.found_only_by_recall = set(items)

    async def test_recalled_text_reaches_only_the_model_while_the_question_is_answered(self):
        self.recallable(fee=({"alice"}, "LATE fee is 5%"), long=({"alice"}, "LATE " + "x" * 5000))
        agent = self.agent(recall_call("LATE"), "5%", "you are welcome")
        await self.ask(agent, "alice", "what do we charge?")
        await self.ask(agent, "alice", "thanks")
        self.assertEqual(["fee is 5%" in prompt for prompt in self.model.prompts], [False, True, False])
        self.assertIn("Found 2 Knowledge items, 1 too long", self.model.prompts[1])
        saved = self.saved()
        self.assertIn("Found 2 Knowledge items", saved)
        self.assertNotIn("fee is 5%", saved + repr(self.gateway.recorded("alice")))

    async def test_a_second_person_is_given_only_recalled_items_both_may_read_and_recalls_nothing(self):
        self.recallable(both=({"alice", "bob"}, "LATE fee"), hers=({"alice"}, "LATE salary"),
                        revised=({"alice", "bob"}, "LATE revision"), his=({"bob"}, "LATE bonus"))
        agent = self.approval_agent(recall_call("LATE"), pay_call(), recall_call("LATE"), "done",
                                    recall_call("LATE"), "none")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.revisions["revised"] = "revision-2"
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertIn("LATE fee", self.model.prompts[-1])
        self.assertIn("Only the person who started", self.model.prompts[-1])
        for withheld in ("LATE salary", "LATE revision", "LATE bonus"):
            self.assertNotIn(withheld, self.model.prompts[-1])
        await self.ask(agent, "bob", "what is my bonus?")
        self.assertNotIn("LATE", self.model.prompts[-1])

    async def test_an_item_found_again_is_shown_once_however_many_were_found_since(self):
        self.recallable(**{f"{group}{n}": ({"alice"}, f"LATE-{group} {n}.") for group in "abcde" for n in range(8)})
        agent = self.agent(*[recall_call(f"LATE-{group}") for group in "abcdeaa"], "done")
        await self.ask(agent, "alice", "what do we charge?")
        for prompt, latest in ((self.model.prompts[5], "e"), (self.model.prompts[-1], "a")):
            self.assertEqual([prompt.count(f"LATE-{latest} {n}.") for n in range(8)], [1] * 8)

    async def test_recalled_text_outlasts_a_message_added_by_a_tool(self):
        self.recallable(fee=({"alice"}, "LATE fee"))
        photograph_call = AIMessage("", tool_calls=[{"name": "photograph", "args": {}, "id": "photograph-0"}])
        agent = self.agent(recall_call("LATE"), photograph_call, "done")
        await self.ask(agent, "alice", "what do we charge?")
        self.assertIn("the photograph", self.model.prompts[-1])
        self.assertIn("LATE fee", self.model.prompts[-1])

    async def test_the_person_who_asked_gets_the_current_revision_of_a_recalled_item(self):
        self.recallable(fee=({"alice"}, "LATE fee"))
        agent = self.approval_agent(recall_call("LATE"), pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.revisions["fee"] = "revision-2"
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("alice"))
        self.assertIn("LATE fee", self.model.prompts[-1])

    async def test_a_recalled_item_revised_past_the_lookup_budget_is_left_out(self):
        self.recallable(fee=({"alice"}, "LATE fee"))
        agent = self.approval_agent(recall_call("LATE"), pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.knowledge["fee"] = ({"alice"}, "LATE " + "x" * 5000)
        self.gateway.revisions["fee"] = "revision-2"
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("alice"))
        self.assertNotIn("LATE x", self.model.prompts[-1])

    async def test_a_resent_question_does_not_pass_on_what_was_recalled_for_someone_else(self):
        self.recallable(fee=({"alice", "bob"}, "LATE fee"))
        agent = self.agent(recall_call("LATE"), "5%", "hello", "again")
        question = {"messages": [HumanMessage("what do we charge?", id="question-1")]}
        await agent.ainvoke(question, THREAD, context=self.binding("alice"))
        await self.ask(agent, "bob", "hello")
        await agent.aupdate_state(THREAD, {"messages": [RemoveMessage(id="question-1")]})
        await agent.ainvoke(question, THREAD, context=self.binding("bob"))
        self.assertIn("what do we charge?", self.model.prompts[-1])
        self.assertNotIn("LATE fee", self.model.prompts[-1])

    async def test_a_refused_lookup_lets_other_tools_finish_before_the_run_fails(self):
        @after_model
        async def lose_access(state, runtime):
            self.gateway.writers.clear()

        agent = self.agent(recall_call("LATE"), "never", others=[lose_access])
        with self.assertRaises(ApiError):
            await self.ask(agent, "alice", "what do we charge?")
        result = (await agent.aget_state(THREAD)).values["messages"][-1]
        self.assertEqual((result.name, result.text), ("recall", "Synveda could not look this up."))

    async def test_a_lookup_that_finds_nothing_says_so(self):
        agent = self.agent(recall_call("LATE"), "done")
        await self.ask(agent, "alice", "what do we charge?")
        self.assertIn("No Knowledge was found", self.model.prompts[-1])

    async def test_a_lookup_that_cannot_be_made_does_not_fail_the_run(self):
        self.gateway.reachable = False
        agent = self.agent(recall_call("LATE"), recall_call(" "), "done")
        await self.ask(agent, "alice", "what do we charge?")
        self.assertIn("could not look this up", self.model.prompts[1])
        self.assertIn("Ask a question", self.model.prompts[2])

    async def test_context_survives_when_recalled_items_cannot_be_fetched(self):
        self.recallable(fee=({"alice"}, "LATE fee"))
        self.gateway.expansion_reachable = False
        agent = self.agent(recall_call("LATE \ud83d"), recall_call("LATE"), "done")
        await self.ask(agent, "alice", "what do we charge?")
        self.assertIn("Found 1 Knowledge items", self.model.prompts[-1])
        self.assertIn("SHARED", self.model.prompts[-1])
        self.assertNotIn("LATE fee", self.model.prompts[-1])

    async def test_a_tool_result_is_recorded_when_no_model_call_follows(self):
        endings = {"returns directly": {"return_direct": True},
                   "model call limit": {"others": [ModelCallLimitMiddleware(run_limit=1)]},
                   "tool call limit": {"others": [ToolCallLimitMiddleware(run_limit=0, exit_behavior="end")]}}
        for ending, options in endings.items():
            with self.subTest(ending):
                self.gateway = FakeGateway(KNOWLEDGE)
                await self.ask(self.agent(pay_call(), **options), "alice", "pay the invoice")
                self.assertEqual([event_type for event_type, _, _ in self.gateway.recorded("alice")],
                                 ["message.user", "tool.invoked", "tool.result"])

    async def test_a_refused_approver_fails_the_run_when_no_model_call_follows(self):
        for options in ({"return_direct": True}, {"others": [ModelCallLimitMiddleware(thread_limit=1)]}):
            with self.subTest(options):
                self.gateway = FakeGateway(KNOWLEDGE)
                agent = self.approval_agent(pay_call(), **options)
                await self.ask(agent, "alice", "pay the invoice")
                with self.assertRaises(ApiError):
                    await agent.ainvoke(EDIT, THREAD, context=self.binding("mallory"))
                await agent.ainvoke(None, THREAD, context=self.binding("bob"))
                self.assertEqual(self.paid, [])

    async def test_an_approver_who_cannot_be_checked_is_refused(self):
        for reachable_at_question, reachable_at_approval in ((True, False), (False, True)):
            with self.subTest(reachable_at_question=reachable_at_question):
                self.gateway = FakeGateway(KNOWLEDGE)
                agent = self.approval_agent(pay_call(), "not paid")
                self.gateway.reachable = reachable_at_question
                await self.ask(agent, "alice", "pay the invoice")
                self.gateway.reachable = reachable_at_approval
                await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
                self.assertEqual(self.paid, [])

    async def test_an_approver_labelled_as_the_owner_is_refused(self):
        agent = self.approval_agent(pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        mislabelled = self.binding("alice", client=self.gateway.client("bob"))
        with self.assertRaises(SessionRefusedError):
            await agent.ainvoke(APPROVE, THREAD, context=mislabelled)
        self.assertEqual(self.paid, [])

    async def test_a_second_persons_question_goes_to_their_session_without_knowledge(self):
        agent = self.agent("one", "two")
        await self.ask(agent, "alice", "first")
        await self.ask(agent, "bob", "second")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")], ["first", "one"])
        self.assertEqual([text for _, text, _ in self.gateway.recorded("bob")], ["second", "two"])
        self.assertNotIn("SHARED", self.model.prompts[-1])

    async def test_an_outage_leaves_the_run_working_and_the_backlog_for_the_next_one(self):
        agent = self.agent(pay_call(), "done", "back", "unsent")
        self.gateway.reachable = False
        with self.assertLogs("synveda_langgraph", "WARNING"):
            await self.ask(agent, "alice", "pay the invoice")
        self.assertEqual(self.paid, [500])
        self.gateway.reachable = True
        await self.ask(agent, "alice", "hello")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")],
                         ["pay the invoice", '{"amount": 500}', "paid 500", "done", "hello", "back"])
        self.assertEqual(recorded_session_id((await agent.aget_state(THREAD)).values, "alice"), "alice:thread-1")
        self.gateway.reachable = False
        await self.ask(agent, "alice", "and again")
        self.assertIsNone(recorded_session_id((await agent.aget_state(THREAD)).values, "alice"))

    async def test_an_erased_event_is_left_out_and_the_rest_are_recorded(self):
        agent = self.agent(pay_call(), "done", "back", "later")
        self.gateway.reachable = False
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.reachable = True
        self.gateway.erased_texts.add("paid 500")
        with self.assertLogs("synveda_langgraph", "WARNING") as logs:
            await self.ask(agent, "alice", "hello")
        self.assertNotIn("paid 500", "".join(logs.output))
        await self.ask(agent, "alice", "bye")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")],
                         ["pay the invoice", '{"amount": 500}', "done", "hello", "back", "bye", "later"])

    async def test_a_session_ended_before_approval_fails_the_run_and_drops_nothing(self):
        agent = self.approval_agent(pay_call(), "never")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.status = "ended"
        with self.assertRaisesRegex(SessionRefusedError, "ended"):
            await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertEqual(self.paid, [])
        state = (await agent.aget_state(THREAD)).values
        unsent = state["synveda_conversation"]["participants"]["alice"]["unsent"]
        self.assertEqual([event["event_type"] for event in unsent], ["tool.result"])

    async def test_another_person_cannot_approve_once_the_question_is_erased(self):
        agent = self.approval_agent(pay_call(), "not paid")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.erased_texts.add("pay the invoice")
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertEqual(self.paid, [])

    async def test_a_question_survives_a_failure_in_later_middleware(self):
        agent = self.agent("answer", "later", fails_once=True)
        with self.assertRaises(RuntimeError):
            await self.ask(agent, "alice", "stranded")
        await self.ask(agent, "bob", "mine")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("bob")], ["mine", "answer"])
        self.assertEqual(self.gateway.recorded("alice"), [])
        await self.ask(agent, "alice", "retry")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")], ["stranded", "retry", "later"])

    async def test_a_model_failure_after_a_tool_records_its_result_once(self):
        agent = self.agent(pay_call(), "FAIL", "recovered")
        with self.assertRaises(RuntimeError):
            await self.ask(agent, "alice", "pay the invoice")
        await self.ask(agent, "alice", "try again")
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")],
                         ["pay the invoice", '{"amount": 500}', "paid 500", "try again", "recovered"])

    async def test_a_failed_run_is_resumed_or_resent_without_recording_its_question_again(self):
        question = {"messages": [HumanMessage("pay the invoice", id="question-1")]}
        for retry in (None, question):
            with self.subTest(retry=retry):
                self.gateway = FakeGateway(KNOWLEDGE)
                agent = self.agent("FAIL", "answered")
                with self.assertRaises(RuntimeError):
                    await agent.ainvoke(question, THREAD, context=self.binding("alice"))
                await agent.ainvoke(retry, THREAD, context=self.binding("alice"))
                self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")],
                                 ["pay the invoice", "answered"])

    async def test_summarised_history_keeps_its_owner(self):
        summariser = SummarizationMiddleware(model=ScriptedModel(messages=iter([AIMessage("SUMMARY")] * 9)),
                                             trigger=("messages", 3), keep=("messages", 1))
        agent = self.approval_agent(pay_call(), "done", others=[summariser])
        await self.ask(agent, "alice", "pay the invoice")
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertIn("SUMMARY", self.model.prompts[-1])
        self.assertEqual([text for _, text, _ in self.gateway.recorded("alice")],
                         ["pay the invoice", '{"amount": 500}', "paid 500", "done"])
        self.assertEqual(self.gateway.recorded("bob"), [])

    async def test_a_delivery_revised_since_the_question_is_composed_again(self):
        agent = self.approval_agent(pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.revisions["shared"] = "revision-2"
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("alice"))
        self.assertIn("SHARED", self.model.prompts[-1])
        self.assertEqual([delivered["shared"] for delivered in self.gateway.context_runs.values()],
                         ["revision-1", "revision-2"])

    async def test_a_failed_credential_fails_the_run(self):
        async def expired(_refresh):
            raise RuntimeError("login expired")
        binding = self.binding("alice", client=self.gateway.client_with(expired))
        with self.assertRaises(TransportError) as caught:
            await self.agent("never").ainvoke({"messages": [("user", "hi")]}, THREAD, context=binding)
        self.assertEqual(caught.exception.kind, "credential")

    async def test_a_run_that_names_no_usable_session_is_refused(self):
        question = {"messages": [HumanMessage("hi")]}
        with self.assertRaisesRegex(SessionRefusedError, "SessionBinding"):
            await self.agent("never").ainvoke(question, THREAD)
        with self.assertRaisesRegex(SessionRefusedError, "thread_id"):
            await self.agent("never", stateless=True).ainvoke(question, context=self.binding("alice"))
        self.gateway.status = "ended"
        with self.assertRaisesRegex(SessionRefusedError, "ended"):
            await self.ask(self.agent("never"), "alice", "hi")


if __name__ == "__main__":
    unittest.main()
