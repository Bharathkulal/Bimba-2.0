# ============================================================
# Bimba AI 2.0 — FastAPI Backend Dockerfile (Multi-Stage)
# Matches Render production runtime: Python 3.11.9
# Connects to MongoDB Atlas via runtime environment variables.
# ============================================================

# ── Stage 1: Dependency Builder ─────────────────────────────
FROM python:3.11-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /build

# Build tools needed only if a wheel requires native compilation
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends \
        build-essential \
    && rm -rf /var/lib/apt/lists/*

# Create isolated virtual environment
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY requirements.txt .
RUN pip install --upgrade "pip>=25.0" "setuptools>=78.1.1" "wheel>=0.45.1" && pip install -r requirements.txt

# ── Stage 2: Production Runtime ─────────────────────────────
FROM python:3.11-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    ENVIRONMENT=production \
    DEBUG=False \
    ENABLE_TEST_ACCOUNTS=False \
    PORT=8000

# Apply OS security patches and minimal native runtime libraries for PyMuPDF & rapidocr-onnxruntime
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends \
        libglib2.0-0 \
        libgl1 \
        libgomp1 \
        libsm6 \
        libxext6 \
    && rm -rf /var/lib/apt/lists/* \
    && /usr/local/bin/python -m pip install --no-cache-dir --upgrade "pip>=25.0" "setuptools>=78.1.1" "wheel>=0.45.1" \
    && rm -rf /usr/local/lib/python3.11/ensurepip/_bundled

# Create non-root runtime user
RUN groupadd --gid 10001 appgroup \
    && useradd --uid 10001 --gid appgroup --shell /usr/sbin/nologin --create-home appuser

WORKDIR /app

# Copy pre-built virtual environment from builder
COPY --from=builder /opt/venv /opt/venv

# Copy application source code (secrets excluded by backend/.dockerignore)
COPY --chown=appuser:appgroup app ./app

# Writable directory for ephemeral PDF/DOCX exports
RUN mkdir -p /app/generated_docs && chown -R appuser:appgroup /app/generated_docs

USER appuser

EXPOSE 8000

# Verify FastAPI serves HTTP 200 on /api/v1/health without requiring extra tools
HEALTHCHECK --interval=30s --timeout=10s --start-period=25s --retries=3 \
  CMD python -c "import json, urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=8); data = json.loads(r.read().decode()); assert r.status == 200 and 'status' in data" || exit 1

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
