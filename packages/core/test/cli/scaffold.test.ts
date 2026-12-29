import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeProject, scaffoldProject } from '../../src/cli/scaffold/project.js';
import { detectPackageManager } from '../../src/cli/scaffold/prompt.js';
import { PROJECT_TEMPLATES, resolveTemplate } from '../../src/cli/scaffold/templates.js';

const temporary: string[] = [];
afterEach(() => { for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true }); });

function workspace(): string {
  const path = mkdtempSync(join(tmpdir(), 'vx-scaffold-'));
  temporary.push(path);
  return path;
}

describe('VX project scaffolding', () => {
  for (const template of PROJECT_TEMPLATES) {
    it(`creates a complete ${template} project atomically`, () => {
      const cwd = workspace();
      const result = scaffoldProject({ cwd, name: `example-${template}`, template, frameworkVersion: '0.1.0' });
      expect(result.template).toBe(template);
      const manifest = JSON.parse(readFileSync(join(result.root, 'package.json'), 'utf8')) as Record<string, unknown>;
      expect(manifest['name']).toBe(`example-${template}`);
      expect(manifest['packageManager']).toBe('npm@10.8.0');
      expect((manifest['engines'] as Record<string, unknown>)['npm']).toBe('>=10.0.0');
      expect((manifest['engines'] as Record<string, unknown>)['pnpm']).toBeUndefined();
      // A project lists the framework and nothing the framework brings by itself: the `vx` command,
      // the router and the widgets come with `@vx-foundation/core`. A backend also lists the server
      // package its own code imports, and a library asks its host application for the framework.
      const listed = (field: string): string[] => Object.keys((manifest[field] as Record<string, unknown> | undefined) ?? {}).sort();
      const backend = template === 'api' || template === 'fullstack';
      if (template === 'library') {
        expect(listed('peerDependencies')).toEqual(['@vx-foundation/core']);
        expect(listed('dependencies')).toEqual([]);
        expect(listed('devDependencies')).toEqual(['@vx-foundation/core', 'typescript']);
      } else {
        expect(listed('dependencies')).toEqual(backend ? ['@vx-foundation/core', '@vx-foundation/server'] : ['@vx-foundation/core']);
        expect(listed('devDependencies')).toEqual(['typescript']);
        expect(listed('peerDependencies')).toEqual([]);
      }
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
        for (const [name, version] of Object.entries((manifest[field] as Record<string, unknown> | undefined) ?? {})) {
          if (name.startsWith('@vx-foundation/')) expect(version).toBe('^0.1.0');
        }
      }
      // An application is never published by accident; a library is made to be published.
      expect(manifest['private']).toBe(template === 'library' ? undefined : true);
      expect(result.createdFiles).toEqual(expect.arrayContaining([...resolveTemplate(template).requiredFiles]));
    });
  }

  it('detects the invoking package manager and uses npm as the neutral fallback', () => {
    const previous = process.env['npm_config_user_agent'];
    try {
      for (const manager of ['npm', 'pnpm', 'yarn', 'bun'] as const) {
        process.env['npm_config_user_agent'] = `${manager}/1.0.0 node/v22.16.0`;
        expect(detectPackageManager()).toBe(manager);
      }
      delete process.env['npm_config_user_agent'];
      expect(detectPackageManager()).toBe('npm');
    } finally {
      if (previous === undefined) delete process.env['npm_config_user_agent'];
      else process.env['npm_config_user_agent'] = previous;
    }
  });

  it('personalizes application SEO defaults from the generated project name', () => {
    const cwd = workspace();
    const result = scaffoldProject({ cwd, name: 'my-elegant-vx-app', template: 'starter', frameworkVersion: '1.0.0', packageManager: 'npm' });
    const config = readFileSync(join(result.root, 'vx.config.ts'), 'utf8');
    expect(config).toContain('title: "My Elegant VX App"');
    expect(config).toContain('titleTemplate: "{title} · My Elegant VX App"');
    expect(config).toContain('description: "My Elegant VX App is built with VX."');
    expect(config).not.toContain('__VX_PROJECT_');
  });

  it('keeps raw templates package-manager neutral', () => {
    const templateRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates');
    for (const template of PROJECT_TEMPLATES) {
      const manifest = JSON.parse(readFileSync(join(templateRoot, template, 'package.json'), 'utf8')) as Record<string, unknown>;
      expect(manifest['packageManager']).toBeUndefined();
      const engines = manifest['engines'] as Record<string, unknown>;
      expect(engines['node']).toBe('>=22.11.0 <23 || >=24.11.0 <25');
      for (const manager of ['npm', 'pnpm', 'yarn', 'bun']) expect(engines[manager]).toBeUndefined();
      const readme = readFileSync(join(templateRoot, template, 'README.md'), 'utf8');
      expect(readme).toContain('package-manager neutral');
      expect(readme).not.toContain('Run `pnpm install`');
    }
  });

  it('scaffolds projects with explicit package managers (npm, pnpm, yarn, bun)', () => {
    const cwd = workspace();
    const npmResult = scaffoldProject({ cwd, name: 'npm-app', template: 'basic', frameworkVersion: '0.1.0', packageManager: 'npm' });
    const npmManifest = JSON.parse(readFileSync(join(npmResult.root, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(npmManifest['packageManager']).toBe('npm@10.8.0');
    expect((npmManifest['engines'] as Record<string, unknown>)['npm']).toBe('>=10.0.0');
    expect((npmManifest['engines'] as Record<string, unknown>)['pnpm']).toBeUndefined();
    expect(readFileSync(join(npmResult.root, 'README.md'), 'utf8')).toContain('npm install`, then `npm run verify');

    const pnpmResult = scaffoldProject({ cwd, name: 'pnpm-app', template: 'basic', frameworkVersion: '0.1.0', packageManager: 'pnpm' });
    const pnpmManifest = JSON.parse(readFileSync(join(pnpmResult.root, 'package.json'), 'utf8')) as Record<string, unknown>;
    // pnpm 11 refuses to install until the project answers for esbuild; the other managers do not read this file.
    expect(readFileSync(join(pnpmResult.root, 'pnpm-workspace.yaml'), 'utf8')).toContain('allowBuilds:\n  esbuild: false\n');
    expect(existsSync(join(npmResult.root, 'pnpm-workspace.yaml'))).toBe(false);
    // Inside a pnpm workspace the settings belong to its root.
    writeFileSync(join(cwd, 'pnpm-workspace.yaml'), 'packages:\n  - "*"\n');
    const member = scaffoldProject({ cwd, name: 'member-app', template: 'basic', frameworkVersion: '0.1.0', packageManager: 'pnpm' });
    expect(existsSync(join(member.root, 'pnpm-workspace.yaml'))).toBe(false);
    rmSync(join(cwd, 'pnpm-workspace.yaml'));
    expect(pnpmManifest['packageManager']).toBe('pnpm@11.19.0');
    expect((pnpmManifest['engines'] as Record<string, unknown>)['pnpm']).toBe('>=11.19.0 <12');
    expect((pnpmManifest['engines'] as Record<string, unknown>)['npm']).toBeUndefined();
    expect(readFileSync(join(pnpmResult.root, 'README.md'), 'utf8')).toContain('pnpm install`, then `pnpm verify');

    const yarnResult = scaffoldProject({ cwd, name: 'yarn-app', template: 'basic', frameworkVersion: '0.1.0', packageManager: 'yarn' });
    const yarnManifest = JSON.parse(readFileSync(join(yarnResult.root, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(yarnManifest['packageManager']).toBe('yarn@1.22.22');
    expect((yarnManifest['engines'] as Record<string, unknown>)['yarn']).toBe('>=1.22.0');
    expect(readFileSync(join(yarnResult.root, 'README.md'), 'utf8')).toContain('yarn install`, then `yarn verify');

    const bunResult = scaffoldProject({ cwd, name: 'bun-app', template: 'basic', frameworkVersion: '0.1.0', packageManager: 'bun' });
    const bunManifest = JSON.parse(readFileSync(join(bunResult.root, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(bunManifest['packageManager']).toBe('bun@1.1.0');
    expect((bunManifest['engines'] as Record<string, unknown>)['bun']).toBe('>=1.1.0');
    expect(readFileSync(join(bunResult.root, 'README.md'), 'utf8')).toContain('bun install`, then `bun run verify');
  });

  it('rejects unsupported package managers instead of silently falling back', () => {
    const cwd = workspace();
    expect(() => scaffoldProject({ cwd, name: 'invalid-pm', template: 'basic', frameworkVersion: '0.1.0', packageManager: 'other' }))
      .toThrow(/Unsupported package manager/);
  });

  it('rejects traversal and absolute project paths', () => {
    const cwd = workspace();
    expect(() => scaffoldProject({ cwd, name: '../escape', template: 'basic', frameworkVersion: '0.1.0' })).toThrow(/inside|not allowed/);
    expect(() => scaffoldProject({ cwd, name: '/escape', template: 'basic', frameworkVersion: '0.1.0' })).toThrow(/relative/);
  });

  it('rejects non-portable Windows paths on every platform', () => {
    const cwd = workspace();
    for (const name of ['CON', 'nested/AUX.txt', 'trailing.', 'trailing ', 'bad:name', 'C:\\absolute']) {
      expect(() => scaffoldProject({ cwd, name, template: 'basic', frameworkVersion: '0.1.0' })).toThrow(/relative|portable|package name|invalid/i);
    }
  });

  it('does not leave a partial target when creation fails', () => {
    const cwd = workspace();
    expect(() => scaffoldProject({ cwd, name: 'broken', template: 'missing', frameworkVersion: '0.1.0' })).toThrow(/Unknown VX template/);
    expect(() => readFileSync(join(cwd, 'broken', 'package.json'), 'utf8')).toThrow();
  });

  it('requires explicit overwrite and replaces an existing project transactionally', () => {
    const cwd = workspace();
    const target = join(cwd, 'replace-me');
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'sentinel.txt'), 'keep-until-confirmed');
    expect(() => scaffoldProject({ cwd, name: 'replace-me', template: 'basic', frameworkVersion: '0.1.0' })).toThrow(/--overwrite/);
    expect(readFileSync(join(target, 'sentinel.txt'), 'utf8')).toBe('keep-until-confirmed');

    const result = scaffoldProject({ cwd, name: 'replace-me', template: 'basic', frameworkVersion: '0.1.0', overwrite: true });
    expect(readFileSync(join(result.root, 'package.json'), 'utf8')).toContain('replace-me');
    expect(() => readFileSync(join(result.root, 'sentinel.txt'), 'utf8')).toThrow();
  });

  it('rejects an ancestor file that blocks a template directory', () => {
    const root = workspace();
    writeFileSync(join(root, 'src'), 'not-a-directory');
    expect(() => initializeProject({ root, template: 'basic', frameworkVersion: '0.1.0' })).toThrow(/cross existing files/);
    expect(readFileSync(join(root, 'src'), 'utf8')).toBe('not-a-directory');
  });

  it('refuses to overwrite files during init', () => {
    const root = workspace();
    mkdirSync(join(root, 'src', 'pages'), { recursive: true });
    writeFileSync(join(root, 'src', 'pages', 'page.vx'), 'existing');
    expect(() => initializeProject({ root, template: 'basic', frameworkVersion: '0.1.0' })).toThrow(/overwrite/);
    expect(readFileSync(join(root, 'src', 'pages', 'page.vx'), 'utf8')).toBe('existing');
  });
});
