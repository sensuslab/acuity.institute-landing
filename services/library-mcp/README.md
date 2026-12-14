# Acuity Open Library MCP

Connect at [library-mcp.acuity.institute/mcp](https://library-mcp.acuity.institute/mcp) over Streamable HTTP with no authentication. The service reads the same verified public catalogue as the [Acuity Open Library](https://acuity.institute/library/).

```bash
codex mcp add acuity-library --url https://library-mcp.acuity.institute/mcp
```

Use `search_library` for filtered catalogue discovery and `get_record` or `get_download_links` for a specific edition. `get_document_info` reports full-text availability. `get_document_outline` and the passage search tools return locators for `read_document` and `get_citation`. `search` and `fetch` provide the ChatGPT compatibility interface.

The service polls the public R2 pointer every five minutes, validates the catalogue's byte count and SHA-256, and swaps in the new catalogue. The last verified snapshot can serve during outages for up to 24 hours. Each successful tool response identifies the release in MCP metadata. Edition grouping and related presentations come from catalogue links.

The free, anonymous service supports personal discovery and attributed extracts. The published record must have `rightsMetadata.mcp_use` set to `personal_use` or an existing `full_text` value of `allowed`. Explicit restrictions on either field take precedence. MCP approval leaves copyright, training, redistribution and original licence terms unchanged. Every extract includes `attribution`, `author`, `translator` and `library_card_url`. Clients should display the supplied credit and link with each extract. Companion slides credit their source work separately.

The indexer reads verified Markdown, plain text and PPTX up to 50 MiB, PDF up to 256 MiB and EPUB up to 800 MiB. Binary files stream into temporary storage before the isolated extractor reads them. If pypdf fails or returns no text, the Docker image uses Poppler’s pdftotext to read the existing text layer. Local development needs pdftotext on PATH for this fallback. No OCR runs. The catalogue and downloads remain available for image-only works. An operator can exclude a record on restart with `DENY_RECORD_IDS`.

## Publishing a new edition

1. Follow the Library intake process. Upload the approved original, independently verify its bytes and SHA-256, and register the exact edition ID and file in `content/library-r2-registry.json`. Keep title, author, translator, provenance and original rights in the edition metadata.
2. For personal MCP access, set `mcpUse` to `personal_use` on each reviewed public asset row. Companion assets require their own review. A replacement hash needs its own decision. A missing decision never grants access by default.
3. Run `npm run build` at the repository root. It joins the approved IDs and assets, generates the edition cards, structured rights, catalogue and CSV manifest. Run `node --test tests/library-public-catalogue.test.mjs tests/library-seo.test.mjs` before publication.
4. Include the compiled rights and overview metadata in the new full catalogue, generate the sanitized public projection, and publish the verified R2 release in policy, private pointer, public pointer order. Deploy the corresponding website cards.
5. The MCP refreshes the public catalogue every five minutes and stores plain text by asset hash and extractor version in SQLite with FTS5. Monitor `/capabilities` and `get_document_info`. Check an extract and its card via `read_document`. For image-only works verify the download instead.

For persistence across deployments, mount a private writable volume at `LIBRARY_CACHE_DIR` for the single replica, writable by UID 65532. Keep the SQLite database and its WAL together. Never publish the cache via the asset gateway. The active catalogue controls passage access even when an older file is cached. Rebuild from verified public assets when needed.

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
