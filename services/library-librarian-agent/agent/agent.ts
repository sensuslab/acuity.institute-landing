import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { defineAgent } from 'eve';

// DeepSeek, wired the same way as Apollo in ejfsensus/Acuity.One (services/apollo/agent/agent.ts):
// an OpenAI-compatible provider pointed at https://api.deepseek.com.
const provider = createOpenAICompatible({
  name: 'acuity-model',
  baseURL: process.env.MODEL_BASE_URL ?? 'https://api.deepseek.com',
  // DEEPSEEK_API_KEY is the Library service's name for the key; MODEL_API_KEY matches Apollo.
  apiKey: process.env.DEEPSEEK_API_KEY ?? process.env.MODEL_API_KEY,
  includeUsage: true,
});

export default defineAgent({
  // LIBRARIAN_MODEL overrides the model; MODEL_ID matches Apollo's override name.
  model: provider(process.env.LIBRARIAN_MODEL || process.env.MODEL_ID || 'deepseek-flash'),
  // A custom OpenAI-compatible model is not in the AI Gateway catalog, so set its context window.
  modelContextWindowTokens: Number(process.env.MODEL_CONTEXT_WINDOW_TOKENS ?? 128_000),
  // Instructions load automatically from agent/instructions.md
});
