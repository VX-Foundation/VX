#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const entry = new URL('../dist/index.js', import.meta.url);
if (!existsSync(fileURLToPath(entry))) {
  console.error('create-vx has not been built. Reinstall the package, or build @vx-foundation/create-vx in the VX workspace, and try again.');
  process.exitCode = 1;
} else {
  await import(entry.href);
}
