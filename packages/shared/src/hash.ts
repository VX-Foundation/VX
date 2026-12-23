function fnv1a(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function hashContent(content: string, length = 8): string {
  if (length <= 0) {
    throw new RangeError('Hash length must be at least one character.');
  }

  try {
    // `require` does not exist in an ES module, so the built-in is taken from the process itself.
    const host = typeof process !== 'undefined' && process.versions?.node
      ? (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule
      : undefined;
    const cryptoModule = host?.(['node', 'crypto'].join(':')) as { createHash?: (algorithm: string) => { update(data: string): { digest(encoding: 'hex'): string } } } | undefined;
    if (cryptoModule && typeof cryptoModule.createHash === 'function') {
      return cryptoModule.createHash('sha256').update(content).digest('hex').slice(0, length);
    }
  } catch {
    // Browser fallback
  }

  // Each block hashes the content under a different salt, so a longer hash carries more bits instead of a repeated block.
  let output = '';
  for (let block = 0; output.length < length; block += 1) output += fnv1a(block === 0 ? content : `${block}:${content}`);
  return output.slice(0, length);
}
