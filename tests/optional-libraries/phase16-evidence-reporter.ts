import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

const root = resolve(import.meta.dirname, '..', '..');
const evidencePath = resolve(root, 'artifacts/optional-libraries/phase16-browser-evidence.json');
const matrixPath = resolve(root, 'quality/official-optional-libraries/phase16-compatibility-matrix.json');
const expectedProfiles = ['pure-vx', 'react', 'vue', 'svelte'] as const;
const expectedProjects = ['chromium', 'firefox', 'webkit'] as const;
const requiredScenarios = ['dev-hmr','spa','ssr','external-islands','hydration','lazy-hydration','error-boundary','router-navigation','forms','render-fabric','devtools'] as const;
const scenarioAssertions: Record<string, readonly string[]> = {
  'dev-hmr': ['live development server observed a source edit', 'updated UI became visible without manual reload', 'external component state remained at count 1 after presentation-only edit'],
  spa: ['production preview rendered the requested route in a real browser'],
  ssr: ['server-rendered content was present before client hydration'],
  'external-islands': ['external component island mounted through VX lifecycle'],
  hydration: ['eager external component became interactive after hydration'],
  'lazy-hydration': ['interaction strategy deferred mount until user interaction'],
  'error-boundary': ['external component failure was contained by the VX error boundary'],
  'router-navigation': ['VX Router navigation completed and URL changed to the target route'],
  forms: ['VX Forms mutation completed through the external-framework profile'],
  'render-fabric': ['Render Fabric invalidation propagated through the external-framework profile'],
  devtools: ['DevTools reported the active optional integration without framework-specific core coupling']
};

type RecordEntry = { project: string; profile?: string; title: string; status: string; scenarios: string[] };

export default class Phase16EvidenceReporter implements Reporter {
  private records: RecordEntry[] = [];
  onBegin(_config: FullConfig, _suite: Suite): void { this.records = []; }
  onTestEnd(test: TestCase, result: TestResult): void {
    const title = test.title;
    const profile = expectedProfiles.find((p) => title.startsWith(`${p}:`));
    const scenarios = [...title.matchAll(/\[([a-z-]+)\]/gu)].map((match) => match[1]!).filter((value) => requiredScenarios.includes(value as typeof requiredScenarios[number]));
    const record: RecordEntry = { project: test.parent.project()?.name ?? 'unknown', title, status: result.status, scenarios };
    if (profile) {
      record.profile = profile;
    }
    this.records.push(record);
  }
  onEnd(result: FullResult): void {
    const browserRecords = this.records.filter((item) => expectedProjects.includes(item.project as typeof expectedProjects[number]) && item.profile);
    const cells = expectedProjects.flatMap((project) => expectedProfiles.map((profile) => {
      const matching = browserRecords.filter((item) => item.project === project && item.profile === profile);
      return { project, profile, status: matching.length > 0 && matching.every((item) => item.status === 'passed') ? 'passed' : 'failed' };
    }));
    const scenarioCells = browserRecords.flatMap((item) => item.status === 'passed' ? item.scenarios.map((scenario) => ({
      browser: item.project,
      profile: item.profile,
      scenario,
      status: 'passed',
      assertions: [...(scenarioAssertions[scenario] ?? ['dedicated browser scenario passed'])]
    })) : []);
    const uniqueScenarioKeys = new Set(scenarioCells.map((cell) => `${cell.browser}:${cell.profile}:${cell.scenario}`));
    const expectedScenarioCells = expectedProjects.length * expectedProfiles.length * requiredScenarios.length;
    const complete = result.status === 'passed'
      && cells.every((cell) => cell.status === 'passed')
      && scenarioCells.length === expectedScenarioCells
      && uniqueScenarioKeys.size === expectedScenarioCells;

    mkdirSync(resolve(root, 'artifacts/optional-libraries'), { recursive: true });
    const evidenceCore = {
      schema: 'vx.external-framework-browser-evidence', version: 1, phase: 16,
      generatedAt: new Date().toISOString(), status: complete ? 'passed' : 'blocked',
      sourceRevision: process.env['GITHUB_SHA'] ?? 'local-unbound',
      workflowRunId: process.env['GITHUB_RUN_ID'] ?? 'local-unbound',
      workflowRunAttempt: process.env['GITHUB_RUN_ATTEMPT'] ?? 'local-unbound',
      sourceRepository: process.env['GITHUB_REPOSITORY'] ?? 'local-unbound',
      matrixDigest: sha256(readFileSync(matrixPath, 'utf8')),
      browserEngines: expectedProjects, profiles: expectedProfiles,
      cells, scenarioCells,
      coverage: { requiredScenarioCells: expectedScenarioCells, provenScenarioCells: uniqueScenarioKeys.size }
    };
    writeFileSync(evidencePath, `${JSON.stringify({ ...evidenceCore, evidenceDigest: sha256(JSON.stringify(evidenceCore)) }, null, 2)}\n`);
  }
}

function sha256(value: string): string { return createHash('sha256').update(value).digest('hex'); }
