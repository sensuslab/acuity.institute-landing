# Acuity Open Library — Digital Librarian Agent (`eve`)

Self-hosted Railway service running the philosophical Digital Librarian chat agent for `/library` routes, powered by `eve`, the public `acuity-library` MCP, the bundled `library-librarian` + `discovery` skills, and the enriched Library SQLite FTS5 REST API.

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `LIBRARIAN_AGENT_SECRET` | Yes | Shared secret checked against `x-acuity-librarian-secret` from `acuity-landing`'s `/api/librarian/chat/*` proxy |
| `LIBRARIAN_MODEL` | No | Default: `anthropic/claude-sonnet-4.6` |
| `ANTHROPIC_API_KEY` / `AI_GATEWAY_API_KEY` | Yes | Model provider credential for `eve` |
| `ACUITY_LIBRARY_API_BASE` | No | Default: `https://acuity.institute` (used for `/api/librarian/*` enriched SQL tools) |
| `LIBRARY_MCP_URL` | No | Default: `https://library-mcp.acuity.institute/mcp` |
| `PORT` | No | Default: `8080` |

## Deploy on Railway (Project `c1e91880-9c91-49c9-ab3a-6dd52be8edea`)

1. Add a new service in Railway (`acuity-library-librarian`) pointing at root directory `services/library-librarian-agent`.
2. Set `LIBRARIAN_AGENT_SECRET` and your model key (`AI_GATEWAY_API_KEY` or `ANTHROPIC_API_KEY`).
3. On `acuity-landing`, set:
   - `LIBRARIAN_AGENT_URL` = private or public URL of `acuity-library-librarian` (e.g. `http://acuity-library-librarian.railway.internal:8080`)
   - `LIBRARIAN_AGENT_SECRET` = same shared secret
   - `DEEPGRAM_API_KEY` = rotated Deepgram key (used by `/api/librarian/voice-token`)
   - `VOICE_MAX_CALL_SECONDS=300` (5-minute max call)

## Local Development

```bash
cd services/library-librarian-agent
npm install
npm run info
npm run dev
```
