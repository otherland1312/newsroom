FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
# The speech program: its own packages and model, so that they stay in the build cache. Without this part there is only no microphone.
# The model is NVIDIA Parakeet TDT 0.6B v3 (CC BY 4.0) for 25 European languages, in the form of the sherpa-onnx project (Apache 2.0).
COPY deploy/ears.txt /ears/
RUN uv venv -q /ears/venv && uv pip install -q --no-cache --python /ears/venv/bin/python --require-hashes -r /ears/ears.txt && python -c "\
import hashlib, os, tarfile, urllib.request as u; name = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8'; \
u.urlretrieve('https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + name + '.tar.bz2', '/ears/m'); \
assert hashlib.file_digest(open('/ears/m', 'rb'), 'sha256').hexdigest() == '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d'; \
t = tarfile.open('/ears/m'); t.extractall('/ears', [m for m in t if 'test_wavs' not in m.name], filter='data'); os.rename('/ears/' + name, '/ears/model'); os.remove('/ears/m'); \
[os.chmod('/ears/model/' + f, 0o644) for f in os.listdir('/ears/model')]"
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_CACHE=1 PYTHONUNBUFFERED=1 NEWSROOM_ROOT=/app/backend NEWSROOM_WEB=/app/web NEWSROOM_CACHE=/pictures NEWSROOM_EARS=/ears
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
COPY web/ /app/web/
RUN uv sync --frozen --no-dev --no-editable && mkdir /pictures && chown 1000:1000 /pictures
USER 1000:1000
# The build stops here when the speech program does not start for this user.
RUN /ears/venv/bin/python -I newsroom/ears_worker.py /ears/model < /dev/null
ENV PATH=/app/backend/.venv/bin:/usr/bin:/bin
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://localhost:8000/health', timeout=4)"]
CMD ["uvicorn", "newsroom.api:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "2", "--log-level", "warning"]
