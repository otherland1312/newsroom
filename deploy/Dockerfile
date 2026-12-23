FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_CACHE=1 PYTHONUNBUFFERED=1 NEWSROOM_ROOT=/app/backend NEWSROOM_WEB=/app/web NEWSROOM_CACHE=/pictures
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
COPY web/ /app/web/
RUN uv sync --frozen --no-dev --no-editable && mkdir /pictures && chown 1000:1000 /pictures
USER 1000:1000
ENV PATH=/app/backend/.venv/bin:/usr/bin:/bin
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://localhost:8000/health', timeout=4)"]
CMD ["uvicorn", "newsroom.api:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "2", "--log-level", "warning"]
