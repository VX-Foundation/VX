interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: readonly (string | number)[];
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;
const COMPARATOR = /^(>=|<=|>|<|=)?(.+)$/;

/**
 * Intentionally small, fail-closed semver range grammar used by the VX plugin kernel.
 * Supported: `*`, exact versions, `^x.y.z`, `~x.y.z`, and whitespace-separated
 * comparators such as `>=1.0.0 <2.0.0`. `||`, wildcards and implicit partial
 * versions are rejected so compatibility never broadens silently.
 */
export function satisfiesPluginVersion(version: string, range: string): boolean {
  const parsedVersion = parseSemVer(version, 'version');
  const normalized = range.trim();
  if (!normalized) throw new TypeError('VX plugin version range cannot be empty.');
  if (normalized === '*') return true;
  if (normalized.includes('||')) throw new TypeError(`VX plugin version range '${range}' uses unsupported alternatives.`);
  if (normalized.startsWith('^')) return satisfiesCaret(parsedVersion, parseSemVer(normalized.slice(1), 'caret range'));
  if (normalized.startsWith('~')) return satisfiesTilde(parsedVersion, parseSemVer(normalized.slice(1), 'tilde range'));
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 1 && SEMVER.test(tokens[0]!)) return compare(parsedVersion, parseSemVer(tokens[0]!, 'exact range')) === 0;
  if (tokens.length === 0) throw new TypeError(`VX plugin version range '${range}' is invalid.`);
  return tokens.every((token) => satisfiesComparator(parsedVersion, token));
}

export function validatePluginVersionRange(range: string, label = 'VX plugin version range'): string {
  if (typeof range !== 'string' || range.length > 256 || /[\0\r\n]/.test(range)) throw new TypeError(`${label} is invalid.`);
  satisfiesPluginVersion('1.0.0', range);
  return range;
}

function satisfiesComparator(version: SemVer, token: string): boolean {
  const match = COMPARATOR.exec(token);
  if (!match) throw new TypeError(`Unsupported VX plugin version comparator '${token}'.`);
  const operator = match[1] ?? '=';
  const target = parseSemVer(match[2]!, 'comparator');
  const result = compare(version, target);
  if (operator === '>=') return result >= 0;
  if (operator === '<=') return result <= 0;
  if (operator === '>') return result > 0;
  if (operator === '<') return result < 0;
  return result === 0;
}

function satisfiesCaret(version: SemVer, floor: SemVer): boolean {
  if (compare(version, floor) < 0) return false;
  const ceiling: SemVer = floor.major > 0
    ? { major: floor.major + 1, minor: 0, patch: 0, prerelease: [] }
    : floor.minor > 0
      ? { major: 0, minor: floor.minor + 1, patch: 0, prerelease: [] }
      : { major: 0, minor: 0, patch: floor.patch + 1, prerelease: [] };
  return compare(version, ceiling) < 0;
}

function satisfiesTilde(version: SemVer, floor: SemVer): boolean {
  if (compare(version, floor) < 0) return false;
  return compare(version, { major: floor.major, minor: floor.minor + 1, patch: 0, prerelease: [] }) < 0;
}

function parseSemVer(value: string, label: string): SemVer {
  const match = SEMVER.exec(value);
  if (!match) throw new TypeError(`Invalid ${label} '${value}'. Expected full semantic version x.y.z.`);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: Object.freeze((match[4] ?? '').split('.').filter(Boolean).map((item) => /^\d+$/.test(item) ? Number(item) : item))
  };
}

function compare(left: SemVer, right: SemVer): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0;
  if (left.prerelease.length === 0) return 1;
  if (right.prerelease.length === 0) return -1;
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const a = left.prerelease[index];
    const b = right.prerelease[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    if (a === b) continue;
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : 1;
    if (typeof a === 'number') return -1;
    if (typeof b === 'number') return 1;
    return a < b ? -1 : 1;
  }
  return 0;
}
