import { describe, expect, it } from 'vitest';
import { VXLanguageService } from '../src/language-service.js';

describe('Frente 6 — Virtual TypeScript Intelligence Bridge (LSP / Editor)', () => {
  it('provides contextual member completions for schemas, forms, and typed props on "." trigger', () => {
    const service = new VXLanguageService();
    const source = `#script
  prop user: { id: String, email: String, active: Bool }
  schema LoginSchema {
    email: String
    password: String
  }
  form loginForm: LoginSchema {
  }
#end script
#view
  View {
    Text(user.)
    Text(loginForm.)
  }
#end view`;
    const uri = 'file:///app/src/pages/login.vx';
    service.open(uri, source, 1);

    const userDotOffset = source.indexOf('user.') + 'user.'.length;
    const userMembers = service.completions(uri, userDotOffset);
    expect(userMembers.map((c) => c.label)).toEqual(['id', 'email', 'active']);

    const formDotOffset = source.indexOf('loginForm.') + 'loginForm.'.length;
    const formMembers = service.completions(uri, formDotOffset);
    expect(formMembers.map((c) => c.label)).toContain('values');
    expect(formMembers.map((c) => c.label)).toContain('errors');
    expect(formMembers.map((c) => c.label)).toContain('email');
    expect(formMembers.map((c) => c.label)).toContain('password');
  });

  it('provides TypeScript-backed hover details, cross-file Go-to-Definition, and auto-import code actions', () => {
    const service = new VXLanguageService();
    const badgeUri = 'file:///app/src/components/StatusBadge.vx';
    const badgeSource = `#script
  prop label: String
#end script
#view
  Text(label)
#end view`;

    const pageUri = 'file:///app/src/pages/dashboard.vx';
    const pageSource = `#script
  import Header from "../components/Header.vx"
  prop title: String
#end script
#view
  View {
    Header { }
    StatusBadge { }
  }
#end view`;

    service.open(badgeUri, badgeSource, 1);
    service.open(pageUri, pageSource, 1);

    // 1. Hover on `title`
    const titleOffset = pageSource.indexOf('title') + 2;
    const hover = service.hover(pageUri, titleOffset);
    expect(hover?.contents).toContain('**prop** `title: String`');

    // 2. Cross-file Go-to-Definition on imported `Header`
    const headerRefOffset = pageSource.indexOf('Header {') + 2;
    const defLocation = service.definitionLocation(pageUri, headerRefOffset);
    expect(defLocation?.uri).toBe('file:///app/src/components/Header.vx');

    // 3. Auto-import CodeAction for unimported `StatusBadge` used in #view
    const codeActions = service.codeActions(pageUri);
    const autoImport = codeActions.find((a) => a.title.includes("Import 'StatusBadge'"));
    expect(autoImport).toBeDefined();
    expect(autoImport?.edits[0]?.newText).toContain('import StatusBadge from "../components/StatusBadge.vx"');
  });
});
