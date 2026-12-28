/**
 * Loads a first-party package that an application installs only when it uses the matching feature.
 * When the package is absent the returned namespace is a stand-in: every member is a function that
 * throws an actionable error, so a feature that needs the package fails closed instead of being skipped.
 */
const available = new WeakSet<object>();

export async function optionalPackage<T extends object>(specifier: string, feature: string): Promise<T> {
  try {
    const loaded = (await import(specifier)) as T;
    available.add(loaded);
    return loaded;
  } catch (cause) {
    if (!isMissingPackage(cause, specifier)) throw cause;
    return missingPackage<T>(specifier, feature);
  }
}

/** True when the namespace is the real package and not the stand-in. */
export function isPackageAvailable(namespace: object): boolean {
  return available.has(namespace);
}

function isMissingPackage(cause: unknown, specifier: string): boolean {
  if (!cause || typeof cause !== 'object') return false;
  const error = cause as { code?: unknown; message?: unknown };
  const message = typeof error.message === 'string' ? error.message : '';
  if (!message.includes(`'${specifier}'`) && !message.includes(`"${specifier}"`)) return false;
  return error.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find (package|module)|Failed to (load|resolve)/u.test(message);
}

function missingPackage<T extends object>(specifier: string, feature: string): T {
  const fail = function missingOptionalPackage(): never {
    throw new Error(`VX_OPTIONAL_PACKAGE_REQUIRED: '${specifier}' is not installed and is needed for: ${feature}. Add it to the project dependencies and run the command again.`);
  };
  return new Proxy({}, {
    // `then` must stay undefined so the stand-in is not mistaken for a promise when awaited.
    get: (_target, key) => (typeof key === 'symbol' || key === 'then' ? undefined : fail),
    has: () => true
  }) as T;
}
