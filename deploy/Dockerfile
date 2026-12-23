FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
# The speech program: its own packages and model (Whisper small, MIT), so that they stay in the build cache. Without this part there is only no microphone.
COPY deploy/ears.txt /ears/
RUN uv venv -q /ears/venv && uv pip install -q --no-cache --python /ears/venv/bin/python --require-hashes -r /ears/ears.txt && python -c "\
import hashlib, os, urllib.request as u; os.mkdir('/ears/model'); \
[u.urlretrieve('https://huggingface.co/Systran/faster-whisper-small/resolve/536b0662742c02347bc0e980a01041f333bce120/' + f, '/ears/model/' + f) for f in ('config.json', 'tokenizer.json', 'vocabulary.txt', 'model.bin')]; \
assert hashlib.file_digest(open('/ears/model/model.bin', 'rb'), 'sha256').hexdigest() == '3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671'"
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_CACHE=1 PYTHONUNBUFFERED=1 NEWSROOM_ROOT=/app/backend NEWSROOM_WEB=/app/web NEWSROOM_CACHE=/pictures NEWSROOM_EARS=/ears
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
COPY web/ /app/web/
RUN uv sync --frozen --no-dev --no-editable && mkdir /pictures && chown 1000:1000 /pictures
USER 1000:1000
ENV PATH=/app/backend/.venv/bin:/usr/bin:/bin
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://localhost:8000/health', timeout=4)"]
CMD ["uvicorn", "newsroom.api:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "2", "--log-level", "warning"]
