"""LangGraph supervisor: routes each turn to the right agent, with persisted state.

    understand (intake) --eligibility--> eligibility -> ask (intake) -> compose
                        --plan---------> eligibility -> planner -------> compose
                        --documents----> documents ----------------------> compose
                        --explain------> explainer ----------------------> compose

Conversation state is checkpointed per ``session_id`` (LangGraph thread id).
"""

from __future__ import annotations

import operator
from typing import Annotated, Any, TypedDict

from langgraph.graph import END, START, StateGraph

from . import documents, eligibility, explainer, i18n, intake, planner
from .deps import Deps


class AgentState(TypedDict, total=False):
    messages: Annotated[list[dict[str, str]], operator.add]
    language: str
    profile: dict[str, Any]
    held_documents: list[str]
    enrolled_schemes: list[str]
    documents: list[dict[str, Any]]
    results: dict[str, Any] | None
    near_misses: list[dict[str, Any]]
    deadlines: list[dict[str, Any]]
    plan: dict[str, Any] | None
    preflight: dict[str, Any] | None
    explanation: dict[str, Any] | None
    questions: list[dict[str, Any]]
    asked_fields: list[str]
    turn: dict[str, Any]
    parts: list[str]
    reply: str


def _route(state: AgentState) -> str:
    intent = (state.get("turn") or {}).get("intent", "eligibility")
    return {"plan": "plan", "documents": "documents", "explain": "explain", "other": "compose"}.get(
        intent, "eligibility"
    )


def _after_eligibility(state: AgentState) -> str:
    return "planner" if (state.get("turn") or {}).get("intent") == "plan" else "ask"


def build_graph(deps: Deps, checkpointer=None):
    async def understand(state: AgentState) -> dict[str, Any]:
        return await intake.understand(state, deps)

    async def eligibility_node(state: AgentState) -> dict[str, Any]:
        return await eligibility.run(state, deps)

    async def ask(state: AgentState) -> dict[str, Any]:
        return await intake.ask(state, deps)

    async def planner_node(state: AgentState) -> dict[str, Any]:
        return await planner.run(state, deps)

    async def documents_node(state: AgentState) -> dict[str, Any]:
        return await documents.run(state, deps)

    async def explainer_node(state: AgentState) -> dict[str, Any]:
        return await explainer.run(state, deps)

    async def compose(state: AgentState) -> dict[str, Any]:
        lang = state.get("language") or "en"
        intent = (state.get("turn") or {}).get("intent", "eligibility")

        # Handle irrelevant questions
        if intent == "other":
            parts = [i18n.t("irrelevant_question", lang)]
        else:
            parts = state.get("parts") or []

        reply = "\n\n".join(p for p in parts if p)
        reply = (reply + "\n\n" if reply else "") + i18n.t("notice", lang)
        return {"reply": reply, "messages": [{"role": "assistant", "content": reply}]}

    g = StateGraph(AgentState)
    g.add_node("understand", understand)
    g.add_node("eligibility", eligibility_node)
    g.add_node("ask", ask)
    g.add_node("planner", planner_node)
    g.add_node("documents", documents_node)
    g.add_node("explainer", explainer_node)
    g.add_node("compose", compose)

    g.add_edge(START, "understand")
    g.add_conditional_edges(
        "understand",
        _route,
        {
            "eligibility": "eligibility",
            "plan": "eligibility",
            "documents": "documents",
            "explain": "explainer",
            "compose": "compose",  # off-topic: reply without touching the engine
        },
    )
    g.add_conditional_edges("eligibility", _after_eligibility, {"planner": "planner", "ask": "ask"})
    g.add_edge("ask", "compose")
    g.add_edge("planner", "compose")
    g.add_edge("documents", "compose")
    g.add_edge("explainer", "compose")
    g.add_edge("compose", END)
    return g.compile(checkpointer=checkpointer)


def turn_input(
    message: str,
    language: str | None = None,
    answers: dict[str, Any] | None = None,
    restore: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Input for one user turn. Transient per-turn fields are reset here.

    ``restore`` is the profile the browser saved, given when the server has lost the session.
    """
    inp: dict[str, Any] = {
        "messages": [{"role": "user", "content": message}] if message else [],
        "turn": {"message": message, "answers": answers or {}, "language_locked": bool(language)},
        **({"profile": restore} if restore else {}),
        "parts": [],
        "questions": [],
    }
    if language:
        inp["language"] = language
    return inp
