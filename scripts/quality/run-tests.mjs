// Runs the tests of every package without asking the machine for more than it has.
//
// Two layers run in parallel: turbo runs several packages at once, and the test runner of each
// package starts several worker processes of its own. Left alone, each layer sizes itself by the
// number of cores, so a 12-core machine ran about 40 test processes at once, each loading the
// TypeScript compiler. Everything then ran 8 to 14 times slower, and the heaviest type-checking
// test went over its 30 second limit on every cold run. Here both layers share the cores:
// packages at once x workers per package <= cores.
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Measured on 12 cores, cold: 6 packages x 2 workers took 1 min 54 s and the heaviest test 8.6 s;
// 4 x 3 took 2 min 38 s and 6.4 s. Unlimited, that test took 34 to 39 s and failed.
const cores = availableParallelism();
const workers = cores >= 4 ? 2 : 1;
const packages = Math.max(1, Math.floor(cores / workers));

{
  const result = spawnSync('pnpm', ['exec', 'turbo', 'run', 'test', '--filter=!@vx-foundation/vx', `--concurrency=${packages}`, ...process.argv.slice(2)], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    // A value the caller set wins: a small CI machine can ask for less.
    env: { ...process.env, VITEST_MAX_WORKERS: process.env.VITEST_MAX_WORKERS ?? String(workers) }
  });
  process.exit(result.status ?? 1);
}
