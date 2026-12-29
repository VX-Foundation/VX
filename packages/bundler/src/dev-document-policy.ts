import { randomBytes } from 'node:crypto';

const POLICY_HEADERS = ['content-security-policy', 'content-security-policy-report-only'] as const;
const TAG_KINDS = ['script', 'style'] as const;

/**
 * The development server adds its own tags to every document: the live-update client, a framework's
 * refresh prelude, styles it swaps in place. A page that sends a content security policy would have
 * the browser refuse the inline ones, and the page would render without ever becoming interactive.
 *
 * Each document therefore gets a fresh nonce: the tags the development server wrote carry it, and the
 * policy the application sent is widened by that nonce alone. Nothing else in the policy changes, and
 * none of this exists in a production build.
 */
export interface DevelopmentDocumentPolicy {
  /** The value handed to the development server so it marks the tags it writes. */
  readonly placeholder: string;
  /** Gives one document its nonce and returns the document and headers to send. */
  apply(html: string, headers: Record<string, string | string[]>): string;
}

export function createDevelopmentDocumentPolicy(createNonce: () => string = () => randomBytes(18).toString('base64')): DevelopmentDocumentPolicy {
  // Unique to this server, so a page can never contain it by accident.
  const placeholder = `vx-dev-nonce-${randomBytes(12).toString('hex')}`;
  return Object.freeze({
    placeholder,
    apply(html: string, headers: Record<string, string | string[]>): string {
      if (!html.includes(placeholder)) return html;
      const nonce = createNonce();
      for (const name of POLICY_HEADERS) {
        const value = headers[name];
        if (typeof value === 'string') headers[name] = allowNonce(value, nonce);
        else if (Array.isArray(value)) headers[name] = value.map((policy) => allowNonce(policy, nonce));
      }
      return html.replaceAll(placeholder, nonce);
    }
  });
}

/** Widens one policy so that script and style tags carrying the nonce are accepted. */
export function allowNonce(policy: string, nonce: string): string {
  const directives = policy.split(';').map((directive) => directive.trim()).filter(Boolean).map((directive) => directive.split(/\s+/u));
  const find = (name: string) => directives.find((directive) => directive[0]!.toLowerCase() === name);
  const source = `'nonce-${nonce}'`;
  const fallback = find('default-src');
  for (const kind of TAG_KINDS) {
    const declared = [find(`${kind}-src`), find(`${kind}-src-elem`)].filter((directive) => directive !== undefined);
    // Without a directive of its own the kind follows `default-src`; without that either, nothing restricts it.
    if (declared.length === 0 && fallback) {
      const inherited = [`${kind}-src`, ...fallback.slice(1)];
      directives.push(inherited);
      declared.push(inherited);
    }
    for (const directive of declared) {
      const none = directive.findIndex((entry, index) => index > 0 && entry.toLowerCase() === "'none'");
      if (none > 0) directive.splice(none, 1);
      directive.push(source);
    }
  }
  return directives.map((directive) => directive.join(' ')).join('; ');
}
