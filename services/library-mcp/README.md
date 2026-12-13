# Acuity Open Library MCP

Connect at [library-mcp.acuity.institute/mcp](https://library-mcp.acuity.institute/mcp) over Streamable HTTP with no authentication. The service reads the same verified public catalogue as the [Acuity Open Library](https://acuity.institute/library/).

```bash
codex mcp add acuity-library --url https://library-mcp.acuity.institute/mcp
```

Use `search_library` for filtered catalogue discovery and `get_record` or `get_download_links` for a specific edition. `get_document_info` reports full-text availability. `get_document_outline` and the passage search tools return locators for `read_document` and `get_citation`. `search` and `fetch` provide the ChatGPT compatibility interface.

The service polls the public R2 pointer every five minutes, validates the catalogue's byte count and SHA-256, and swaps in the new catalogue. The last verified snapshot can serve during outages for up to 24 hours. Each successful tool response identifies the release in MCP metadata. Edition grouping and related presentations come from catalogue links.

Full-text retrieval requires a published edition-level `full_text: allowed` statement. The background index works from verified Markdown, plain text, EPUB, PDF and PPTX assets up to 50 MiB. Scanned pages and image-only slides can be found and downloaded, with passage availability reported separately. An operator can exclude records immediately on the next service restart with `DENY_RECORD_IDS`.

## Run locally

```bash
cd services/library-mcp
uv sync --locked
uv run python -m pytest
uv run python -m library_mcp.server
```

Once the catalogue and the James Legge sample edition are indexed, run the smoke check in a second terminal.

```bash
cd services/library-mcp
uv run python tests/smoke.py http://127.0.0.1:8080/mcp
```

## Operate the service

Deploy this directory as the root of a separate Railway service. Railway uses the container's `PORT` and checks `/ready`. `/health` checks the process, `/version` reports the active release, and `/capabilities` reports the tool list and indexed edition count. The default deployment uses a disposable cache. A redeploy rebuilds the passage index in the background while catalogue tools come online.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` locally, `0.0.0.0` in Docker | Interface to bind |
| `PORT` | `8080` | HTTP port |
| `LIBRARY_CACHE_DIR` | `/tmp/acuity-library-mcp` | Writable snapshot and derived SQLite cache directory |
| `CATALOGUE_REFRESH_SECONDS` | `300` | Public release polling interval |
| `DENY_RECORD_IDS` | empty | Comma-separated record or overview IDs to exclude |
| `RATE_LIMIT_PER_MINUTE` | `60` | Requests per client address per service replica |
| `GLOBAL_RATE_LIMIT_PER_MINUTE` | `300` | Aggregate request budget per service replica |
| `LIBRARY_MCP_ALLOWED_HOSTS` | empty | Additional accepted hostnames, comma-separated |
| `MCP_ALLOWED_ORIGINS` | empty | Additional allowed Origin headers, comma-separated |

The anonymous limits apply at the service on both public hostnames. Request logs omit query text. The service needs no R2 credentials or write access. The derived index contains only text from the immutable public assets it verified.
