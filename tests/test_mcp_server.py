"""Exercise the MCP server through a real stdio MCP client session."""

from __future__ import annotations

import json
import os
import sys

import pytest
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from schemegraph.mcp_server import NOTICE, TOOL_NAMES

from .conftest import FIXTURE_KB


def _payload(result) -> dict:
    assert not result.isError, result
    return json.loads(result.content[0].text)


@pytest.fixture
def server_params():
    env = {**os.environ, "SCHEME_DATA_DIR": str(FIXTURE_KB), "GRAPH_BACKEND": "memory"}
    return StdioServerParameters(
        command=sys.executable, args=["-m", "schemegraph.mcp_server"], env=env
    )


async def test_lists_tools_and_plans_over_stdio(server_params):
    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = await session.list_tools()
            names = {t.name for t in tools.tools}
            assert names == set(TOOL_NAMES)

            result = await session.call_tool(
                "plan_application_path",
                {"scheme_ids": ["farmer_scheme"], "held_documents": ["id_card"]},
            )
            data = _payload(result)
            assert data["notice"] == NOTICE
            steps = data["plan"]["steps"]
            assert [s["target_id"] for s in steps] == [
                "bank_account",
                "land_paper",
                "base_scheme",
                "bank_scheme",
                "farmer_scheme",
            ]
            assert data["plan"]["skipped_documents"] == ["id_card"]

            elig = _payload(
                await session.call_tool(
                    "find_eligible_schemes", {"profile": {"age": 30, "has_bank": True}}
                )
            )
            assert {d["scheme_id"] for d in elig["eligible"]} == {"base_scheme", "bank_scheme"}
            assert {f["id"] for f in elig["missing_fields"]} == {
                "income",
                "category",
                "farmer",
                "state",
            }
            assert "notice" in elig

            err = _payload(await session.call_tool("get_scheme", {"scheme_id": "nope"}))
            assert "error" in err and err["notice"] == NOTICE
