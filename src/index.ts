#!/usr/bin/env node
import { startServer } from './server.js';
import { MissingApiKeyError } from './config.js';

startServer().catch((err) => {
  if (err instanceof MissingApiKeyError) {
    process.stderr.write(`\n${err.message}\n\n`);
  } else {
    process.stderr.write(`gemini-studio-mcp failed to start: ${err?.message ?? err}\n`);
  }
  process.exit(1);
});
