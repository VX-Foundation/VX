import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileComponentProject } from '../packages/compiler/dist/project.js';
import { createServerApplication } from '../packages/router/dist/server.js';
import { parseRoutePath } from '../packages/router/dist/build/segments.js';

const root = resolve(import.meta.dirname, '..');
const temp = mkdtempSync(join(root, '.tmp-forms-runtime-'));
const vxDependencies = ['forms', 'runtime', 'shared', 'types', 'language', 'seo'];
const vxScope = join(temp, 'node_modules', '@vx-foundation');
mkdirSync(vxScope, { recursive: true });
for (const dependency of vxDependencies) {
  symlinkSync(join(root, 'packages', dependency), join(vxScope, dependency), 'junction');
}
try {
  const sourcePath = join(temp, 'form.vx');
  const source = `#script
  schema Registration {
    name: String | min(2)
    email: Email
  }

  server action register(input: Registration): Any {
    invalidateTags(["users"])
    return { ok: true, status: 200, redirect: "/account" }
  }

  form registration: Registration {
    initial: { name: "", email: "" }
    action: register
    method: "post"
    enhance: true
    focusErrors: true
    authorization: "public"
    csrf: "disabled"
  }
#end script

#view
  Form {
    controller: registration
    ErrorSummary { controller: registration }
    Input {
      field: "name"
      ariaLabel: "Name"
    }
    FieldError { field: "name" }
    Input {
      field: "email"
      ariaLabel: "Email"
    }
    FieldError { field: "email" }
    Button("Create account") { type: "submit" }
  }
#end view
`;
  writeFileSync(sourcePath, source);
  const compilation = compileComponentProject(sourcePath, { rootDir: temp });
  assert.deepEqual(compilation.diagnostics, [], `compiled form diagnostics: ${JSON.stringify(compilation.diagnostics)}`);
  const artifact = [...compilation.artifacts.values()][0];
  assert.ok(artifact?.serverCode, 'compiled form must emit server code');
  const id = artifact.serverCode.match(/registerServerForm\(\{"id":"([^"]+)"/)?.[1];
  assert.ok(id, 'compiled form id missing');
  const modulePath = join(temp, 'page.server.mjs');
  writeFileSync(modulePath, artifact.serverCode);
  const page = await import(`${pathToFileURL(modulePath).href}?t=${Date.now()}`);
  const parsed = parseRoutePath(['form']);
  const route = {
    id: 'form', ...parsed, pagePath: sourcePath, layoutPaths: [], boundaries: {},
    policy: {
      render: 'server', preload: 'none', hydration: 'full', streaming: 'blocking',
      generation: { mode: 'dynamic', entries: [] }, metadata: {}, preserve: { state: false, scroll: true, focus: true }
    },
    queries: [], actions: [], score: parsed.score, loadPage: async () => page, loadLayouts: []
  };
  const application = createServerApplication({ routes: [route] });

  const first = await application.render('https://vx.test/form');
  assert.equal(first.status, 200);
  const firstHtml = await first.text();
  assert.match(firstHtml, /<form[^>]+action="\/_vx\/form\//);
  assert.match(firstHtml, /__vx_return=/);
  assert.match(firstHtml, /name="_vx_return" value="\/form"/);

  const failed = await application.render(`https://vx.test/_vx/form/${encodeURIComponent(id)}?__vx_return=${encodeURIComponent('/form')}`, {
    method: 'POST',
    headers: { accept: 'text/html', origin: 'https://vx.test', 'content-type': 'application/x-www-form-urlencoded', 'referrer-policy': 'no-referrer' },
    body: new URLSearchParams({ name: 'A', email: 'invalid' })
  });
  assert.equal(failed.status, 303);
  assert.equal(failed.headers.get('location'), '/form');
  const cookie = failed.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(cookie, 'failed native form must create flash cookie');

  const restored = await application.render('https://vx.test/form', { headers: { cookie } });
  assert.equal(restored.status, 200);
  const restoredHtml = await restored.text();
  const nameInput = restoredHtml.match(/<input[^>]*name="name"[^>]*>/)?.[0];
  assert.ok(nameInput, 'restored name input missing');
  assert.match(nameInput, /aria-invalid/);
  assert.match(nameInput, /autofocus/);
  assert.match(nameInput, /value="A"/);
  assert.match(restoredHtml, /href="#component-registration-name"|href="#.*registration.*name"/);
  assert.match(restoredHtml, /Must contain at least 2 characters\./);

  const enhanced = await application.render(`https://vx.test/_vx/form/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { accept: 'application/json', origin: 'https://vx.test', 'x-vx-route': '/form', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ name: 'Ada', email: 'ada@example.com' })
  });
  assert.equal(enhanced.status, 200);
  const result = await enhanced.json();
  assert.equal(result.ok, true);
  assert.equal(result.redirect, '/account');
  assert.deepEqual(result.invalidation, { tags: ['users'], queries: [] });

  console.log('VX Forms Progressive Enhancement 1.0 runtime verification passed.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
