// Runs the tests of every package without asking the machine for more than it has.
//
// Two layers run in parallel: turbo runs several packages at once, and the test runner of each
// package starts several worker processes of its own. Left alone, each layer sizes itself by the
// number of cores, so a 12-core machine ran about 40 test processes at once, each loading the
// TypeScript compiler. Everything then ran 8 to 14 times slower, and the heaviest type-checking
// test went over its 30 second limit on every cold run. Here both layers share the cores:
// packages at once x workers per package <= cores.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { availableParallelism, freemem, totalmem } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Measured on 12 cores, cold: 6 packages x 2 workers took 1 min 54 s and the heaviest test 8.6 s;
// 4 x 3 took 2 min 38 s and 6.4 s. Unlimited, that test took 34 to 39 s and failed.
const cores = availableParallelism();
const workers = cores >= 4 ? 2 : 1;
const packages = Math.max(1, Math.floor(cores / workers));

{
  const startedAt = Date.now();
  const extra = process.argv.slice(2);
  // On CI the output of a package is written as it comes, not held until the package finishes: when a
  // run stops without a word, what was running at that moment is then already in the log of the job.
  const order = process.env.CI && !extra.some((argument) => argument.startsWith('--log-order')) ? ['--log-order=stream'] : [];
  const result = spawnSync('pnpm', ['exec', 'turbo', 'run', 'test', '--filter=!@vx-foundation/vx', `--concurrency=${packages}`, ...order, ...extra], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    // A value the caller set wins: a small CI machine can ask for less.
    env: { ...process.env, VITEST_MAX_WORKERS: process.env.VITEST_MAX_WORKERS ?? String(workers) }
  });
  if (result.status !== 0) reportFailure(result, startedAt);
  process.exit(result.status ?? 1);
}

// A run can end without a word: on the Windows machines of the CI the test run of 0.4.0 stopped
// part of the way, with no failed test and no message, and passed when repeated. Grouped output
// shows a package only when it finishes, so whatever was running at that moment was lost with it.
// This says how the run ended, names the packages that were still running and shows the end of the
// logs written last. The log file of a package is created when its tests start and filled when they
// finish, so an empty one belongs to a package that never finished.
function reportFailure(result, startedAt) {
  const megabytes = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;
  console.error('');
  console.error('VX test run did not pass.');
  console.error(`  exit status: ${result.status ?? 'none'}; signal: ${result.signal ?? 'none'}; error: ${result.error ? `${result.error.code ?? ''} ${result.error.message}`.trim() : 'none'}`);
  console.error(`  after ${Math.round((Date.now() - startedAt) / 1000)} s, with ${packages} packages at once and ${workers} workers each on ${cores} cores`);
  console.error(`  memory free: ${megabytes(freemem())} of ${megabytes(totalmem())}`);
  const logs = [];
  for (const directory of readdirSync(path.join(root, 'packages'))) {
    const file = path.join(root, 'packages', directory, '.turbo', 'turbo-test.log');
    try {
      const { mtimeMs: modified, size } = statSync(file);
      if (modified >= startedAt) logs.push({ directory, file, modified, size });
    } catch {
      // No test log: the package has no tests, or its tests had not started.
    }
  }
  logs.sort((first, second) => second.modified - first.modified);
  const running = logs.filter((log) => log.size === 0).map((log) => `packages/${log.directory}`);
  console.error(`  still running when it ended: ${running.length > 0 ? running.join(', ') : 'none'}`);
  // The newest logs belong to the packages that were running, or that ran last.
  for (const log of logs.filter((entry) => entry.size > 0).slice(0, packages + 1)) {
    const lines = readFileSync(log.file, 'utf8').split(/\r?\n/u);
    console.error('');
    console.error(`  last lines of the test log of packages/${log.directory}, written ${Math.round((Date.now() - log.modified) / 1000)} s before this report:`);
    for (const line of lines.slice(-25)) console.error(`    ${line}`);
  }
}
