# One container for the whole app: the web app, the API and the MCP server it talks to.
#   docker build -t scheme-compass . && docker run -p 8000:8000 scheme-compass
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install ".[agents,rag,neo4j]"

COPY data ./data
COPY scripts ./scripts
COPY --from=web /web/dist ./web

ENV SCHEME_DATA_DIR=/app/data \
    GRAPH_BACKEND=memory \
    STATE_DB=/app/state/checkpoints.sqlite \
    ACCOUNTS_DB=/app/state/accounts.sqlite \
    CHROMA_DIR=/app/index \
    STATIC_DIR=/app/web \
    PORT=8000

RUN useradd --create-home app && mkdir -p /app/state /app/index && chown -R app /app/state /app/index
USER app

# Index the official documents for "Ask about a scheme". Government sites sometimes refuse
# foreign or automated clients; the app then hides that feature and everything else works.
RUN python scripts/ingest.py || echo "WARNING: some official documents could not be fetched"

VOLUME ["/app/state"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://localhost:{os.environ[\"PORT\"]}/health')"
CMD ["sh", "-c", "exec uvicorn agents.api:app --host 0.0.0.0 --port ${PORT}"]
