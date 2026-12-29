import { describe, expect, it } from 'vitest';
import { allowNonce, createDevelopmentDocumentPolicy } from '../src/dev-document-policy.js';

describe('development document policy', () => {
  it('lets tags carrying the nonce through a policy that only declares a default', () => {
    expect(allowNonce("default-src 'self'; object-src 'none'", 'abc')).toBe(
      "default-src 'self'; object-src 'none'; script-src 'self' 'nonce-abc'; style-src 'self' 'nonce-abc'"
    );
  });

  it('widens the directives a policy already declares and leaves the others alone', () => {
    expect(allowNonce("default-src 'self'; script-src 'self'; style-src 'self'; style-src-elem 'self'; img-src 'self' data:", 'abc')).toBe(
      "default-src 'self'; script-src 'self' 'nonce-abc'; style-src 'self' 'nonce-abc'; style-src-elem 'self' 'nonce-abc'; img-src 'self' data:"
    );
  });

  it("replaces 'none', which would cancel the nonce", () => {
    expect(allowNonce("script-src 'none'", 'abc')).toBe("script-src 'nonce-abc'");
  });

  it('adds nothing to a policy that restricts neither scripts nor styles', () => {
    expect(allowNonce("frame-ancestors 'none'", 'abc')).toBe("frame-ancestors 'none'");
  });

  it('gives each document its own nonce, in the document and in its policy', () => {
    let count = 0;
    const policy = createDevelopmentDocumentPolicy(() => `nonce${++count}`);
    const headers: Record<string, string | string[]> = { 'content-security-policy': "default-src 'self'" };
    const html = policy.apply(`<script nonce="${policy.placeholder}"></script>`, headers);
    expect(html).toBe('<script nonce="nonce1"></script>');
    expect(headers['content-security-policy']).toBe("default-src 'self'; script-src 'self' 'nonce-nonce1'; style-src 'self' 'nonce-nonce1'");
    expect(policy.apply(`<script nonce="${policy.placeholder}"></script>`, {})).toBe('<script nonce="nonce2"></script>');
  });

  it('leaves a document the development server did not mark untouched', () => {
    const policy = createDevelopmentDocumentPolicy(() => 'unused');
    const headers: Record<string, string | string[]> = { 'content-security-policy': "default-src 'self'" };
    expect(policy.apply('<p>plain</p>', headers)).toBe('<p>plain</p>');
    expect(headers['content-security-policy']).toBe("default-src 'self'");
  });
});
