import { defineAgent } from 'eve';

export default defineAgent({
  model: process.env.LIBRARIAN_MODEL || 'anthropic/claude-sonnet-4.6',
  // Instructions load automatically from agent/instructions.md
});
