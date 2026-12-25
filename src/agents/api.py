"""FastAPI app serving the multi-agent assistant to the frontend.

    uvicorn agents.api:app --reload --port 8000

Env: SCHEME_DATA_DIR, GRAPH_BACKEND, ANTHROPIC_API_KEY, LLM_MODEL,
     MCP_TRANSPORT (stdio | inprocess, default stdio), STATE_DB (default .langgraph_state/checkpoints.sqlite),
     ACCOUNTS_DB (default .langgraph_state/accounts.sqlite),
     CORS_ORIGINS (comma separated, default http://localhost:5173).
Deployment (see docs/DEPLOY.md): STATIC_DIR, RATE_LIMIT_PER_MINUTE, AI_RATE_LIMIT_PER_MINUTE,
     LLM_DAILY_LIMIT, TRUST_PROXY.
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from schemegraph.llm import LLMUnavailable, get_llm, model_name

from . import ai
from . import documents as document_agent
from .accounts import accounts_router
from .deps import Deps
from .fields import apply_updates
from .graph import build_graph, turn_input
from .hosting import RateLimit, StripApiPrefix, mount_frontend, sources_indexed
from .tools_client import InProcessMCPToolClient, StdioMCPToolClient, ToolError

Lang = Literal["en", "hi", "kn"]


class ChatRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=128)
    message: str = Field(default="", max_length=8000)
    language: Lang | None = None
    answers: dict[str, Any] = Field(
        default_factory=dict, description="Direct answers {field: value} from the UI"
    )
    saved_profile: dict[str, Any] = Field(
        default_factory=dict,
        max_length=100,
        description="Answers the browser already has; used only if the server lost this session",
    )


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    language: str
    profile: dict[str, Any]
    held_documents: list[str]
    questions: list[dict[str, Any]]
    results: dict[str, Any] | None = None
    near_misses: list[dict[str, Any]] = Field(default_factory=list)
    deadlines: list[dict[str, Any]] = Field(default_factory=list)
    plan: dict[str, Any] | None = None
    preflight: dict[str, Any] | None = None
    explanation: dict[str, Any] | None = None
    notice: str


class DocIn(BaseModel):
    doc_type: str | None = None
    subject: str | None = None
    text: str | None = Field(default=None, max_length=20000)
    fields: dict[str, Any] | None = None


class PreflightRequest(BaseModel):
    documents: list[DocIn] = Field(min_length=1, max_length=10)
    scheme_ids: list[str] = Field(default_factory=list)


class EligibilityRequest(BaseModel):
    profile: dict[str, Any] = Field(default_factory=dict)
    held_documents: list[str] = Field(default_factory=list)


class HouseholdRequest(BaseModel):
    household: dict[str, Any]


class DiagnoseRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    scheme_id: str | None = None
    language: Lang = "en"


class ScamRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Lang = "en"


class UnderstandRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Lang = "en"
    pending: list[str] = Field(default_factory=list, max_length=10)


class PlainRequest(BaseModel):
    scheme_id: str = Field(min_length=1, max_length=64)
    profile: dict[str, Any] = Field(default_factory=dict)
    held_documents: list[str] = Field(default_factory=list)
    language: Lang = "en"


class AskRequest(BaseModel):
    scheme_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=2, max_length=500)
    language: Lang = "en"


class ScanRequest(BaseModel):
    image_base64: str = Field(min_length=100, max_length=7_000_000)  # ~5 MB image
    media_type: str = "image/jpeg"
    doc_type: str | None = None


class PlanRequest(BaseModel):
    scheme_ids: list[str] = Field(min_length=1)
    held_documents: list[str] = Field(default_factory=list)
    enrolled_schemes: list[str] = Field(default_factory=list)


_UNSET: Any = object()


def create_app(llm: Any = _UNSET, transport: str | None = None, checkpointer=None) -> FastAPI:
    """App factory. Tests pass a fake ``llm``, ``transport="inprocess"`` and an in-memory checkpointer.

    The MCP client is started inside the lifespan so it lives on the server's event loop.
    """

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        mode = transport or os.environ.get("MCP_TRANSPORT", "stdio")
        client = InProcessMCPToolClient() if mode == "inprocess" else StdioMCPToolClient()
        await client.start()
        d = Deps(tools=client, llm=get_llm() if llm is _UNSET else llm)
        cp = checkpointer
        saver_cm = None
        if cp is None:
            from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

            db = Path(os.environ.get("STATE_DB", ".langgraph_state/checkpoints.sqlite"))
            db.parent.mkdir(parents=True, exist_ok=True)
            saver_cm = AsyncSqliteSaver.from_conn_string(str(db))
            cp = await saver_cm.__aenter__()
        app.state.deps = d
        app.state.graph = build_graph(d, cp)
        try:
            yield
        finally:
            if saver_cm is not None:
                await saver_cm.__aexit__(None, None, None)
            await client.close()

    app = FastAPI(title="scheme-compass", version="0.1.0", lifespan=lifespan)
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(
        ","
    )
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"]
    )
    app.add_middleware(RateLimit)
    app.add_middleware(StripApiPrefix)  # added last = runs first: "/api/chat" -> "/chat"

    @app.get("/health")
    async def health():
        d: Deps = app.state.deps
        try:
            await d.tools.call("list_schemes", {})
            mcp_ok = True
        except Exception:  # noqa: BLE001
            mcp_ok = False
        return {
            "status": "ok" if mcp_ok else "degraded",
            "mcp": mcp_ok,
            "llm_configured": d.llm is not None,
            "llm_model": model_name() if d.llm is not None else None,
            "sources_indexed": sources_indexed(),
            "graph_backend": os.environ.get("GRAPH_BACKEND", "memory"),
        }

    @app.get("/schemes")
    async def schemes():
        return await app.state.deps.tools.call("list_schemes", {})

    @app.get("/fields")
    async def fields():
        return await app.state.deps.tools.call("list_fields", {})

    @app.get("/documents")
    async def documents_list():
        return await app.state.deps.tools.call("list_documents", {})

    @app.post("/chat", response_model=ChatResponse)
    async def chat(req: ChatRequest):
        config = {"configurable": {"thread_id": req.session_id}}
        restore: dict[str, Any] = {}
        if req.saved_profile:
            # Free hosts restart and lose their disk: carry on from the browser's copy
            # instead of asking everything again. A live session always wins.
            known = (await app.state.graph.aget_state(config)).values.get("profile")
            if not known:
                restore, _ = apply_updates(await app.state.deps.fields(), {}, req.saved_profile)
        try:
            state = await app.state.graph.ainvoke(
                turn_input(req.message, req.language, req.answers, restore), config
            )
        except LLMUnavailable as e:
            raise HTTPException(429, str(e)) from e
        except ToolError as e:
            raise HTTPException(502, f"MCP tool error: {e}") from e
        notice = (await app.state.deps.tools.call("list_schemes", {}))["notice"]
        return ChatResponse(
            session_id=req.session_id,
            reply=state.get("reply", ""),
            language=state.get("language") or "en",
            profile=state.get("profile") or {},
            held_documents=state.get("held_documents") or [],
            questions=state.get("questions") or [],
            results=state.get("results"),
            near_misses=state.get("near_misses") or [],
            deadlines=state.get("deadlines") or [],
            plan=state.get("plan"),
            preflight=state.get("preflight"),
            explanation=state.get("explanation"),
            notice=notice,
        )

    @app.delete("/chat/{session_id}")
    async def forget(session_id: str):
        """Delete the server's copy of a conversation ("Delete everything" in the app)."""
        await app.state.graph.checkpointer.adelete_thread(session_id)
        return {"deleted": True}

    @app.post("/eligibility")
    async def eligibility(req: EligibilityRequest):
        return await app.state.deps.tools.call(
            "find_eligible_schemes", {"profile": req.profile, "held_documents": req.held_documents}
        )

    @app.post("/plan")
    async def plan(req: PlanRequest):
        return await app.state.deps.tools.call("plan_application_path", req.model_dump())

    @app.post("/household")
    async def household(req: HouseholdRequest):
        res = await app.state.deps.tools.call(
            "check_household_eligibility", {"household": req.household}
        )
        if "error" in res:
            raise HTTPException(422, res["error"])
        return res

    @app.post("/diagnose")
    async def diagnose(req: DiagnoseRequest):
        res = await app.state.deps.tools.call("diagnose_problem", req.model_dump())
        if "error" in res:
            raise HTTPException(422, res["error"])
        return res

    @app.post("/scam-check")
    async def scam_check(req: ScamRequest):
        res = await app.state.deps.tools.call("check_message_for_scam", req.model_dump())
        if "error" in res:
            raise HTTPException(422, res["error"])
        return res

    @app.get("/channels")
    async def channels(use_for: str | None = None, language: Lang = "en"):
        return await app.state.deps.tools.call(
            "list_report_channels", {"use_for": use_for, "language": language}
        )

    @app.get("/offline/bundle")
    async def offline_bundle():
        return await app.state.deps.tools.call("get_offline_bundle", {})

    @app.get("/failures")
    async def failures(language: Lang = "en"):
        return await app.state.deps.tools.call("list_failure_causes", {"language": language})

    # ---- AI features: the LLM reads and explains; the rule engine decides.

    async def _ai(coro):
        try:
            return await coro
        except (ai.AIUnavailable, LLMUnavailable) as e:
            raise HTTPException(503, str(e)) from e
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        except ToolError as e:
            raise HTTPException(502, f"MCP tool error: {e}") from e

    @app.post("/ai/understand")
    async def ai_understand(req: UnderstandRequest):
        return await _ai(ai.preview_answers(app.state.deps, req.message, req.language, req.pending))

    @app.post("/ai/explain")
    async def ai_explain(req: PlainRequest):
        return await _ai(
            ai.plain_explanation(
                app.state.deps, req.scheme_id, req.profile, req.language, req.held_documents
            )
        )

    @app.post("/ai/ask")
    async def ai_ask(req: AskRequest):
        return await _ai(ai.ask(app.state.deps, req.scheme_id, req.question, req.language))

    @app.post("/ai/scan")
    async def ai_scan(req: ScanRequest):
        return await _ai(
            ai.scan_document(app.state.deps, req.image_base64, req.media_type, req.doc_type)
        )

    @app.post("/documents/preflight")
    async def documents_preflight(req: PreflightRequest):
        d: Deps = app.state.deps
        docs = [x.model_dump(exclude_none=True) for x in req.documents]
        if d.llm is None and any(x.get("text") and not x.get("fields") for x in docs):
            raise HTTPException(
                422,
                "Reading document text needs an LLM (set ANTHROPIC_API_KEY); or send extracted `fields`.",
            )
        try:
            return await document_agent.check(d, docs, req.scheme_ids)
        except ToolError as e:
            raise HTTPException(502, f"MCP tool error: {e}") from e

    app.include_router(accounts_router())
    mount_frontend(app)
    return app


app = create_app()
