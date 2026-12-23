import type { FullConfig, FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const matrixPath = resolve(repoRoot, 'quality/pwa-stable-test-matrix.json');
const outputPath = resolve(repoRoot, 'artifacts/pwa/phase14-browser-evidence.json');
const matrix = JSON.parse(readFileSync(matrixPath, 'utf8')) as {
  schema: string;
  version: number;
  browsers: string[];
  scenarios: string[];
  environmentExpectations: Array<{ javascript: string; network: string; installation: string; expected: string }>;
};

const scenarioByTitle: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/fresh install activates a verified VX worker and precache/u, ['install']],
  [/update available stays waiting until exact revision activation/u, ['update', 'service-worker-replacement']],
  [/offline navigation serves a verified cached public route/u, ['offline', 'navigation']],
  [/network recovery returns from fallback to live navigation/u, ['recovery']],
  [/runtime image cache remains available offline/u, ['cache']],
  [/uncached navigation falls back offline and critical assets still load from precache/u, ['assets']],
  [/enhanced form duplicate delivery commits one mutation/u, ['forms']],
  [/authenticated private document is never persisted/u, ['auth']],
  [/managed storage grows only after real cached resources/u, ['storage']],
  [/multiple tabs converge on the replacement worker/u, ['multiple-tabs']],
  [/corrupted document cache is rejected/u, ['corrupted-cache']],
  [/network timeout falls back to the cached route/u, ['network-timeout']],
  [/slow network below the configured timeout/u, ['slow-network']],
  [/reload during update preserves the current worker/u, ['reload-during-update']],
  [/uninstall and reinstall creates a fresh registration/u, ['uninstall-reinstall']]
];

function browserName(projectName: string): string | undefined {
  const match = /^pwa-(chromium|firefox|webkit)$/u.exec(projectName);
  return match?.[1];
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export default class PwaEvidenceReporter implements Reporter {
  private scenarioResults = new Map<string, { browser: string; scenario: string; title: string; status: string }>();
  private environmentResults = new Map<string, { browser: string; javascript: string; network: string; installation: string; expected: string; title: string; status: string }>();

  onBegin(_config: FullConfig): void {
    mkdirSync(dirname(outputPath), { recursive: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const browser = browserName(test.parent.project()?.name ?? '');
    if (!browser) return;
    const title = test.title;
    const status = result.status === 'passed' ? 'passed' : 'failed';

    for (const [pattern, scenarios] of scenarioByTitle) {
      if (!pattern.test(title)) continue;
      for (const scenario of scenarios) {
        this.scenarioResults.set(`${browser}:${scenario}`, { browser, scenario, title, status });
      }
    }

    const env = /^javascript=(on|off) network=(online|offline|flaky) install=(fresh|existing|update-available)$/u.exec(title);
    if (env) {
      const [, javascript, network, installation] = env;
      const expectation = matrix.environmentExpectations.find((cell) =>
        cell.javascript === javascript! && cell.network === network! && cell.installation === installation!
      );
      if (expectation) {
        this.environmentResults.set(`${browser}:${javascript!}:${network!}:${installation!}`, {
          browser, javascript: javascript!, network: network!, installation: installation!, expected: expectation.expected, title, status
        });
      }
    }
  }

  onEnd(result: FullResult): void {
    const scenarioCells = matrix.browsers.flatMap((browser) => matrix.scenarios.map((scenario) => {
      const cell = this.scenarioResults.get(`${browser}:${scenario}`);
      return cell ?? { browser, scenario, title: '', status: 'missing' };
    }));
    const environmentCells = matrix.browsers.flatMap((browser) => matrix.environmentExpectations.map((expected) => {
      const cell = this.environmentResults.get(`${browser}:${expected.javascript}:${expected.network}:${expected.installation}`);
      return cell ?? { browser, ...expected, title: '', status: 'missing' };
    }));
    const complete = result.status === 'passed'
      && scenarioCells.every((cell) => cell.status === 'passed' && cell.title.length > 0)
      && environmentCells.every((cell) => cell.status === 'passed' && cell.title.length > 0);
    const evidenceCore = {
      schema: 'vx.pwa-browser-evidence',
      version: 1,
      phase: 14,
      status: complete ? 'passed' : 'blocked',
      sourceRevision: process.env['GITHUB_SHA'] ?? 'local-unbound',
      workflowRunId: process.env['GITHUB_RUN_ID'] ?? 'local-unbound',
      workflowRunAttempt: process.env['GITHUB_RUN_ATTEMPT'] ?? 'local-unbound',
      sourceRepository: process.env['GITHUB_REPOSITORY'] ?? 'local-unbound',
      matrixDigest: sha256(readFileSync(matrixPath, 'utf8')),
      browsers: matrix.browsers,
      scenarioCells,
      environmentCells
    };
    const evidence = { ...evidenceCore, evidenceDigest: sha256(JSON.stringify(evidenceCore)) };
    writeFileSync(outputPath, `${JSON.stringify(evidence, null, 2)}\n`);
  }
}
