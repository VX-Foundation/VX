#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const entry = new URL('../dist/cli/cli.js', import.meta.url);
if (!existsSync(fileURLToPath(entry))) {
  console.error('VX CLI has not been built. Run the @vx-foundation/core build script with your selected package manager and try again.');
  process.exitCode = 1;
} else {
  await import(entry.href);
}
