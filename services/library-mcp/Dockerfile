FROM ghcr.io/astral-sh/uv:0.9.22 AS uv
FROM python:3.12-slim
COPY --from=uv /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOST=0.0.0.0 PORT=8080
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev
COPY library_mcp ./library_mcp
USER 65532:65532
EXPOSE 8080
CMD ["/app/.venv/bin/python", "-m", "library_mcp.server"]
