"""Thin LLM wrapper used ONLY for extraction and explanation, never for eligibility.

* ``complete``      - free text (explanations), via langchain-anthropic ``ChatAnthropic``.
* ``complete_json`` - strict JSON validated against a pydantic model, via the Anthropic
  SDK's structured outputs (``messages.parse``). Forced tool-choice is not used because
  current models reject it.

Model: env ``LLM_MODEL`` (default ``claude-sonnet-5-5``). Credentials: ``ANTHROPIC_API_KEY``.
Tests inject a fake implementing the same two methods, so no key is needed to run them.
"""

from __future__ import annotations

import os
import threading
import time
from typing import Protocol, TypeVar

from pydantic import BaseModel

DEFAULT_MODEL = "claude-sonnet-5-5"
T = TypeVar("T", bound=BaseModel)


class LLM(Protocol):
    def complete(
        self, system: str, messages: list[dict[str, str]], max_tokens: int = 2048
    ) -> str: ...

    def complete_json(self, system: str, messages: list[dict[str, str]], schema: type[T]) -> T: ...


class LLMUnavailable(RuntimeError):
    pass


class DailyBudget:
    """Caps model calls per UTC day, so a public deployment cannot run up a surprise bill.

    ``LLM_DAILY_LIMIT`` = calls per day (unset or 0 = no cap). Counted per process.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._day = -1
        self._used = 0

    def spend(self) -> None:
        limit = int(os.environ.get("LLM_DAILY_LIMIT") or 0)
        if limit <= 0:
            return
        day = int(time.time() // 86400)
        with self._lock:
            if day != self._day:
                self._day, self._used = day, 0
            if self._used >= limit:
                raise LLMUnavailable("The AI limit for today is used up. Everything else works.")
            self._used += 1


BUDGET = DailyBudget()


def model_name() -> str:
    return os.environ.get("LLM_MODEL") or DEFAULT_MODEL


class AnthropicLLM:
    def __init__(self, model: str | None = None):
        try:
            import anthropic
            from langchain_anthropic import ChatAnthropic
        except ImportError as e:  # pragma: no cover - depends on extras
            raise LLMUnavailable(f"install the 'agents' extra: {e}") from e
        self.model = model or model_name()
        self._client = anthropic.Anthropic()
        self._chat_cls = ChatAnthropic
        self._api_error = anthropic.AnthropicError

    def complete(self, system: str, messages: list[dict[str, str]], max_tokens: int = 2048) -> str:
        from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

        BUDGET.spend()
        chat = self._chat_cls(model=self.model, max_tokens=max_tokens)
        lc = [SystemMessage(content=system)] + [
            HumanMessage(content=m["content"])
            if m["role"] == "user"
            else AIMessage(content=m["content"])
            for m in messages
        ]
        try:
            out = chat.invoke(lc)
        except self._api_error as e:
            raise LLMUnavailable(f"model call failed: {type(e).__name__}") from e
        content = out.content
        if isinstance(content, list):  # content blocks (text + thinking)
            content = "".join(
                b.get("text", "")
                for b in content
                if isinstance(b, dict) and b.get("type") == "text"
            )
        return str(content).strip()

    def complete_json(self, system: str, messages: list[dict[str, str]], schema: type[T]) -> T:
        BUDGET.spend()
        try:
            resp = self._client.messages.parse(
                model=self.model,
                max_tokens=4096,
                system=system,
                messages=messages,
                output_format=schema,
            )
        except self._api_error as e:
            raise LLMUnavailable(f"model call failed: {type(e).__name__}") from e
        if resp.stop_reason == "refusal" or resp.parsed_output is None:
            raise LLMUnavailable(
                f"model returned no structured output (stop_reason={resp.stop_reason})"
            )
        return resp.parsed_output


def get_llm() -> LLM | None:
    """The configured LLM, or None when no API key is set (callers must degrade gracefully)."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        return None
    try:
        return AnthropicLLM()
    except LLMUnavailable:
        return None
