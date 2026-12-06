"""Shared dependencies for the agents: an MCP tool client, an optional LLM, cached vocabularies."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any

from schemegraph.llm import LLM

from .tools_client import ToolClient


@dataclass
class Deps:
    tools: ToolClient
    llm: LLM | None = None
    _fields: dict[str, dict[str, Any]] | None = field(default=None, repr=False)
    _schemes: list[dict[str, Any]] | None = field(default=None, repr=False)
    _documents: list[dict[str, Any]] | None = field(default=None, repr=False)

    async def fields(self) -> dict[str, dict[str, Any]]:
        if self._fields is None:
            res = await self.tools.call("list_fields", {})
            self._fields = {f["id"]: f for f in res["fields"]}
        return self._fields

    async def schemes(self) -> list[dict[str, Any]]:
        if self._schemes is None:
            self._schemes = (await self.tools.call("list_schemes", {}))["schemes"]
        return self._schemes

    async def documents(self) -> list[dict[str, Any]]:
        if self._documents is None:
            self._documents = (await self.tools.call("list_documents", {}))["documents"]
        return self._documents

    async def llm_json(self, system: str, messages: list[dict[str, str]], schema):
        assert self.llm is not None
        return await asyncio.to_thread(self.llm.complete_json, system, messages, schema)

    async def llm_text(
        self, system: str, messages: list[dict[str, str]], max_tokens: int = 1024
    ) -> str:
        assert self.llm is not None
        return await asyncio.to_thread(self.llm.complete, system, messages, max_tokens)
