import unittest

from fake_gateway import FakeGateway
from langchain.agents import create_agent
from langchain.agents.middleware import (
    AgentMiddleware,
    HumanInTheLoopMiddleware,
    ModelCallLimitMiddleware,
    SummarizationMiddleware,
    ToolCallLimitMiddleware,
)
from langchain.tools import tool
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command
from synveda import ApiError, TransportError
from synveda_langgraph import (
    SessionBinding,
    SessionRefusedError,
    SynvedaMiddleware,
    recorded_session_id,
)

THREAD = {"configurable": {"thread_id": "thread-1"}}
APPROVE = Command(resume={"decisions": [{"type": "approve"}]})
EDIT = Command(resume={"decisions": [
    {"type": "edit", "edited_action": {"name": "pay", "args": {"amount": 999}}}]})
KNOWLEDGE = {"shared": ({"alice", "bob"}, "SHARED cut-off"), "hers": ({"alice"}, "ALICE salary"),
             "his": ({"bob"}, "BOB salary")}


class ScriptedModel(GenericFakeChatModel):
    prompts: list = []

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

    def agent(self, *replies, others=(), return_direct=False):
        @tool(return_direct=return_direct)
        async def pay(amount: int) -> str:
            """Pay an invoice."""
            self.paid.append(amount)
            return f"paid {amount}"

        self.model = ScriptedModel(messages=iter([AIMessage(r) if isinstance(r, str) else r for r in replies]))
        self.saver = MemorySaver()
        return create_agent(self.model, [pay], middleware=[SynvedaMiddleware(), *others],
                            context_schema=SessionBinding, checkpointer=self.saver)

    def approval_agent(self, *replies, others=(), **options):
        approval = HumanInTheLoopMiddleware(interrupt_on={"pay": True})
        return self.agent(*replies, others=[approval, *others], **options)

    def binding(self, user, client=None):
        return SessionBinding(client=client or self.gateway.client(user), user_id=user, workspace_id="w")

    async def ask(self, agent, user, text):
        return await agent.ainvoke({"messages": [("user", text)]}, THREAD, context=self.binding(user))

    async def test_a_turn_is_recorded_once_and_knowledge_reaches_only_the_model(self):
        agent = self.agent(pay_call(), "done", "again")
        await self.ask(agent, "alice", "pay the invoice")
        await self.ask(agent, "alice", "and again")
        self.assertEqual(self.gateway.recorded("alice"), [
            ("message.user", "pay the invoice", "alice"), ("tool.invoked", '{"amount": 500}', "alice"),
            ("tool.result", "paid 500", "alice"), ("message.assistant", "done", "alice"),
            ("message.user", "and again", "alice"), ("message.assistant", "again", "alice")])
        self.assertTrue(all("SHARED" in prompt and "ALICE" in prompt for prompt in self.model.prompts))
        saved = repr([*self.saver.storage.items(), *self.saver.blobs.items(), *self.saver.writes.items()])
        self.assertIn("pay the invoice", saved)
        for private in ("SHARED", "ALICE", "secret-token"):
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

    async def test_an_approver_gets_no_text_revised_since_the_owner_asked(self):
        agent = self.approval_agent(pay_call(), "done")
        await self.ask(agent, "alice", "pay the invoice")
        self.gateway.revisions["shared"] = "revision-2"
        await agent.ainvoke(APPROVE, THREAD, context=self.binding("bob"))
        self.assertNotIn("SHARED", self.model.prompts[-1])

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
        agent = self.agent("answer", "later", others=[FailsOnce()])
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
        agent = self.agent(pay_call(), "done", others=[
            summariser, HumanInTheLoopMiddleware(interrupt_on={"pay": True})])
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
        stateless = create_agent(ScriptedModel(messages=iter([AIMessage("never")])), [],
                                 middleware=[SynvedaMiddleware()], context_schema=SessionBinding)
        with self.assertRaisesRegex(SessionRefusedError, "thread_id"):
            await stateless.ainvoke(question, context=self.binding("alice"))
        self.gateway.status = "ended"
        with self.assertRaisesRegex(SessionRefusedError, "ended"):
            await self.ask(self.agent("never"), "alice", "hi")


if __name__ == "__main__":
    unittest.main()
