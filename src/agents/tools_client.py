"""MCP client used by every agent. Agents never import the engine directly.

* :class:`StdioMCPToolClient` spawns ``python -m schemegraph.mcp_server`` and keeps one
  session open (production / FastAPI).
* :class:`InProcessMCPToolClient` connects to the same FastMCP server over MCP's
  in-memory transport (tests; still the full MCP protocol, no subprocess).
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from typing import Any, Protocol

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


class ToolError(RuntimeError):
    pass


class ToolClient(Protocol):
    async def call(self, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]: ...


def _parse(result) -> dict[str, Any]:
    if result.isError:
        text = " ".join(getattr(c, "text", "") for c in result.content)
        raise ToolError(text or "MCP tool error")
    structured = getattr(result, "structuredContent", None)
    if isinstance(structured, dict) and "notice" in structured:
        return structured
    for c in result.content:
        if getattr(c, "type", None) == "text":
            return json.loads(c.text)
    raise ToolError("MCP tool returned no content")


class _SessionClient:
    """Owns an MCP ClientSession inside one dedicated task.

    anyio cancel scopes must be entered and exited by the same task; running the
    session in its own task lets start() and close() be called from anywhere
    (FastAPI lifespan, pytest fixtures, ...).
    """

    _session: ClientSession | None = None
    _task: asyncio.Task | None = None

    def _open(self) -> AbstractAsyncContextManager[ClientSession]:
        raise NotImplementedError

    async def _runner(self, ready: asyncio.Future) -> None:
        try:
            async with self._open() as session:
                self._session = session
                ready.set_result(None)
                await self._stop.wait()
        except BaseException as e:  # noqa: BLE001 - surfaced through `ready`
            if not ready.done():
                ready.set_exception(e)
            else:
                raise
        finally:
            self._session = None

    async def start(self):
        self._stop = asyncio.Event()
        ready: asyncio.Future = asyncio.get_running_loop().create_future()
        self._task = asyncio.create_task(self._runner(ready))
        await ready
        return self

    async def close(self) -> None:
        if self._task is not None:
            self._stop.set()
            try:
                await self._task
            finally:
                self._task = None

    async def __aenter__(self):
        return await self.start()

    async def __aexit__(self, *exc) -> None:
        await self.close()

    async def call(self, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        if self._session is None:
            raise ToolError("MCP client not started")
        return _parse(await self._session.call_tool(name, arguments or {}))

    async def list_tools(self) -> list[str]:
        assert self._session is not None
        return [t.name for t in (await self._session.list_tools()).tools]


class StdioMCPToolClient(_SessionClient):
    def __init__(
        self,
        command: str | None = None,
        args: list[str] | None = None,
        env: dict[str, str] | None = None,
    ):
        self.params = StdioServerParameters(
            command=command or sys.executable,
            args=args or ["-m", "schemegraph.mcp_server"],
            env={**os.environ, **(env or {})},
        )

    @asynccontextmanager
    async def _open(self):
        async with stdio_client(self.params) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                yield session


class InProcessMCPToolClient(_SessionClient):
    @asynccontextmanager
    async def _open(self):
        from mcp.shared.memory import create_connected_server_and_client_session

        from schemegraph.mcp_server import mcp

        async with create_connected_server_and_client_session(mcp._mcp_server) as session:
            yield session
