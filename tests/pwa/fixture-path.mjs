import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const testsRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const key = createHash('sha256').update(testsRoot).digest('hex').slice(0, 12);

export const pwaFixtureRoot = join(tmpdir(), `vx-pwa-stable-e2e-${key}`);
export const pwaFixturePort = Number(process.env['VX_PWA_E2E_PORT'] ?? '4187');
export const pwaFixtureOrigin = `http://127.0.0.1:${pwaFixturePort}`;
