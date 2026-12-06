# Backend: FastAPI multi-agent app + MCP server (spawned over stdio by the app).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install ".[agents,rag,neo4j]"

COPY data ./data
COPY scripts ./scripts

ENV SCHEME_DATA_DIR=/app/data \
    GRAPH_BACKEND=memory \
    STATE_DB=/app/state/checkpoints.sqlite \
    CHROMA_DIR=/app/state/chroma \
    CORS_ORIGINS=http://localhost:8080

RUN useradd --create-home app && mkdir -p /app/state && chown -R app /app/state
USER app
VOLUME ["/app/state"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"
CMD ["uvicorn", "agents.api:app", "--host", "0.0.0.0", "--port", "8000"]
