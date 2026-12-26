# Acuity Open Library — Digital Librarian Agent (`eve`)

Self-hosted Railway service running the philosophical Digital Librarian chat agent for `/library` routes, powered by `eve`, DeepSeek, the public `acuity-library` MCP, the bundled `library-librarian` + `discovery` skills, and the enriched Library SQLite FTS5 REST API.

## Model: DeepSeek

The agent calls DeepSeek directly, wired the same way as Apollo in [`ejfsensus/Acuity.One`](https://github.com/ejfsensus/Acuity.One) (`services/apollo/agent/agent.ts`): `createOpenAICompatible` from `@ai-sdk/openai-compatible` (pinned to `3.0.84`, the version Apollo uses), pointed at `https://api.deepseek.com`, with the default model `deepseek-flash`.

Because a custom OpenAI-compatible model is not in the AI Gateway catalog, `agent/agent.ts` sets `modelContextWindowTokens` (default `128000`, as Apollo does).

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `LIBRARIAN_AGENT_SECRET` | Yes | Shared secret checked against `x-acuity-librarian-secret` from `acuity-landing`'s `/api/librarian/chat/*` proxy |
| `DEEPSEEK_API_KEY` | Yes | DeepSeek API key. `MODEL_API_KEY` (Apollo's name) is accepted as a fallback |
| `LIBRARIAN_MODEL` | No | Model override. Default: `deepseek-flash` (Apollo's default). `MODEL_ID` is used if `LIBRARIAN_MODEL` is unset |
| `MODEL_BASE_URL` | No | Default: `https://api.deepseek.com` |
| `MODEL_CONTEXT_WINDOW_TOKENS` | No | Default: `128000` |
| `ACUITY_LIBRARY_API_BASE` | No | Default: `https://acuity.institute` (used for `/api/librarian/*` enriched SQL tools) |
| `LIBRARY_MCP_URL` | No | Default: `https://library-mcp.acuity.institute/mcp` |
| `PORT` | No | Default: `8080` |

`ANTHROPIC_API_KEY` / `AI_GATEWAY_API_KEY` are no longer used by this service.

## Deploy on Railway (Project `c1e91880-9c91-49c9-ab3a-6dd52be8edea`)

1. Add a new service in Railway (`acuity-library-librarian`) pointing at root directory `services/library-librarian-agent`.
2. Set `LIBRARIAN_AGENT_SECRET` and `DEEPSEEK_API_KEY`. Optionally set `LIBRARIAN_MODEL` to use a different DeepSeek model.
3. On `acuity-landing`, set:
   - `LIBRARIAN_AGENT_URL` = private or public URL of `acuity-library-librarian` (e.g. `http://acuity-library-librarian.railway.internal:8080`)
   - `LIBRARIAN_AGENT_SECRET` = same shared secret
   - `DEEPGRAM_API_KEY` = rotated Deepgram key (used by `/api/librarian/voice-token`)
   - `VOICE_MAX_CALL_SECONDS=300` (5-minute max call)

### Voice settings on `acuity-landing`

Deepgram handles the live voice conversation separately from Eve text chat. The landing service reads these optional variables when issuing a voice grant. Use public model IDs only, since both values are sent to the browser.

| Setting | Default | Purpose |
| --- | --- | --- |
| `VOICE_TTS_MODEL` | `flux-dennis-en` | Deepgram Flux Dennis (US English). Flux voices use v2 and Aura voices use v1. |
| `VOICE_LLM_MODEL` | `gemini-3.8-flash` | Google Gemini 3.8 Flash for voice replies and tool calls. Gemini IDs select Google and GPT IDs select OpenAI. |

Check the Deepgram project’s supported models before rollout. If it rejects a model, select a supported ID explicitly. Calls do not silently switch providers. Apply changes to the landing service and start a new call. Recognition uses Nova-3. A successful voice connection sets a single flag in local storage for the shorter greeting on later visits to the same origin.

### Eve service build

The Docker image installs from `package-lock.json` with `npm ci --omit=dev` and runs `npm run build` (`eve build`) so `eve start` has a built `.output/` server.

## Local Development

```bash
cd services/library-librarian-agent
npm install
npm run info
npm run typecheck
DEEPSEEK_API_KEY=... npm run dev
```
