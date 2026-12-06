# scheme-compass

Turns "which Indian welfare schemes can I get?" into an ordered action plan, using a
deterministic rule engine over a knowledge graph (not LLM guesses).

> **Seed data is UNVERIFIED.** The three seeded schemes have every rule marked
> `clause: TODO` and `verified: false`. Verify against official sources before relying on them.

(Full documentation is added in later phases.)

## MCP server

`python -m schemegraph.mcp_server` runs a FastMCP server over stdio with these tools:
`list_schemes`, `get_scheme`, `list_fields`, `find_eligible_schemes`, `explain_decision`,
`list_near_misses`, `get_prerequisites`, `plan_application_path`, `preflight_check`,
`explain_with_sources`. Every response includes a `notice` saying the data may be incomplete,
that you should check the `verified` flag, and that you should confirm with the issuing office.

### Claude Desktop config

Add this to `claude_desktop_config.json` (Windows: `%APPDATA%\Claude\claude_desktop_config.json`,
macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`), adjusting paths:

```json
{
  "mcpServers": {
    "scheme-compass": {
      "command": "C:\path\to\scheme-compass\.venv\Scripts\python.exe",
      "args": ["-m", "schemegraph.mcp_server"],
      "env": {
        "SCHEME_DATA_DIR": "C:\path\to\scheme-compass\data",
        "GRAPH_BACKEND": "memory"
      }
    }
  }
}
```

On macOS/Linux use `/path/to/scheme-compass/.venv/bin/python`.
