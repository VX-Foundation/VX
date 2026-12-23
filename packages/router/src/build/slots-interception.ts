/**
 * Discovery, resolution, and runtime matching for VX Parallel Slots (@slot)
 * and Route Interception ((.), (..), (..)(..), (...)).
 */
import type {
  RouteActionDeclaration,
  RouteDataDeclaration,
  RouteDiagnostic,
  RouteInterceptionConvention,
  RouteInterceptionRecord,
  RouteRecord,
  RouteSlotRecord
} from '../types.js';
import { compareRouteSpecificity, parseRoutePath } from './segments.js';
import { executeRouteMatch } from '../runtime/matcher.js';

const SLOT_DIR_PATTERN = /^@([A-Za-z_][A-Za-z0-9_-]*)$/;
const INTERCEPT_PREFIX_PATTERN = /^(\(\.\.\)\(\.\.\)|\(\.\.\.\)|\(\.\.\)|\(\.\))(.+)$/;

export function isSlotDirectory(name: string): boolean {
  return SLOT_DIR_PATTERN.test(name);
}

export function extractSlotName(name: string): string | undefined {
  const match = SLOT_DIR_PATTERN.exec(name);
  return match ? match[1] : undefined;
}

export interface ParsedInterceptSegment {
  readonly convention: RouteInterceptionConvention;
  readonly remainder: string;
}

export function parseInterceptPrefix(name: string): ParsedInterceptSegment | undefined {
  const match = INTERCEPT_PREFIX_PATTERN.exec(name);
  if (!match) return undefined;
  return {
    convention: match[1] as RouteInterceptionConvention,
    remainder: match[2]!
  };
}

/**
 * Computes the target route parts for an intercepted route relative to the
 * source route parts where the interceptor was declared.
 */
export function resolveInterceptTargetParts(
  sourceRouteParts: readonly string[],
  convention: RouteInterceptionConvention,
  interceptParts: readonly string[]
): string[] | undefined {
  if (convention === '(...)') {
    return [...interceptParts];
  }
  if (convention === '(.)') {
    return [...sourceRouteParts, ...interceptParts];
  }
  if (convention === '(..)') {
    if (sourceRouteParts.length < 1) return undefined;
    return [...sourceRouteParts.slice(0, -1), ...interceptParts];
  }
  if (convention === '(..)(..)') {
    if (sourceRouteParts.length < 2) return undefined;
    return [...sourceRouteParts.slice(0, -2), ...interceptParts];
  }
  return undefined;
}

export interface DiscoveredSlotEntry {
  readonly slotName: string;
  readonly layoutIndex: number;
  readonly layoutFilePath?: string;
  readonly ownerRouteParts: readonly string[];
  readonly relativeParts: readonly string[];
  readonly filePath: string;
  readonly isDefault: boolean;
  readonly queries: RouteDataDeclaration[];
  readonly actions: RouteActionDeclaration[];
}

export interface DiscoveredInterceptEntry {
  readonly convention: RouteInterceptionConvention;
  readonly sourceRouteParts: readonly string[];
  readonly interceptParts: readonly string[];
  readonly filePath: string;
  readonly slotName?: string;
  readonly layoutIndex?: number;
  readonly queries: RouteDataDeclaration[];
  readonly actions: RouteActionDeclaration[];
}

export function bindSlotsAndInterceptionsToRoutes(
  routes: RouteRecord[],
  slotEntries: readonly DiscoveredSlotEntry[],
  interceptEntries: readonly DiscoveredInterceptEntry[],
  diagnostics: RouteDiagnostic[]
): void {
  const builtInterceptions: Array<{
    sourcePrefix: string;
    record: RouteInterceptionRecord;
  }> = [];

  for (const entry of interceptEntries) {
    const sourceParsed = parseRoutePath(entry.sourceRouteParts);
    const targetParts = resolveInterceptTargetParts(
      entry.sourceRouteParts,
      entry.convention,
      entry.interceptParts
    );
    if (!targetParts) {
      diagnostics.push({
        code: 'VX_ROUTE_INTERCEPT_OUT_OF_BOUNDS',
        severity: 'error',
        message: `Intercepting route '${entry.convention}' at '${sourceParsed.path}' climbs above the root route directory.`,
        filePath: entry.filePath,
        suggestion: "Use '(.)' for same-level routes or '(...)' to intercept from the application root."
      });
      continue;
    }
    let targetParsed;
    try {
      targetParsed = parseRoutePath(targetParts);
    } catch (error) {
      diagnostics.push({
        code: 'VX_ROUTE_INVALID_SEGMENT',
        severity: 'error',
        message: error instanceof Error ? error.message : String(error),
        filePath: entry.filePath
      });
      continue;
    }
    const id = `intercept:${sourceParsed.path}->${targetParsed.path}${entry.slotName ? `@${entry.slotName}` : ''}`;
    builtInterceptions.push({
      sourcePrefix: sourceParsed.path,
      record: {
        id,
        convention: entry.convention,
        sourcePath: sourceParsed.path,
        targetPath: targetParsed.path,
        segments: targetParsed.segments,
        parameters: targetParsed.parameters,
        pagePath: entry.filePath,
        ...(entry.slotName ? { slotName: entry.slotName } : {}),
        ...(entry.layoutIndex !== undefined ? { layoutIndex: entry.layoutIndex } : {}),
        queries: entry.queries,
        actions: entry.actions,
        score: targetParsed.score
      }
    });
  }

  for (const route of routes) {
    const routeSlots = new Map<string, RouteSlotRecord>();
    for (const slotEntry of slotEntries) {
      const ownerPath = parseRoutePath(slotEntry.ownerRouteParts).path;
      if (!routeBelongsToPrefix(route.path, ownerPath)) continue;
      const candidateParts = [...slotEntry.ownerRouteParts, ...slotEntry.relativeParts];
      let candidateParsed;
      try {
        candidateParsed = parseRoutePath(candidateParts);
      } catch (error) {
        diagnostics.push({
          code: 'VX_ROUTE_INVALID_SEGMENT',
          severity: 'error',
          message: error instanceof Error ? error.message : String(error),
          filePath: slotEntry.filePath
        });
        continue;
      }
      const key = `${slotEntry.layoutIndex}:${slotEntry.slotName}`;
      const existing = routeSlots.get(key);
      if (slotEntry.isDefault) {
        routeSlots.set(key, {
          name: slotEntry.slotName,
          layoutIndex: slotEntry.layoutIndex,
          path: existing?.path ?? candidateParsed.path,
          segments: existing?.segments ?? candidateParsed.segments,
          parameters: existing?.parameters ?? candidateParsed.parameters,
          ...(existing?.pagePath ? { pagePath: existing.pagePath } : {}),
          defaultPath: slotEntry.filePath,
          queries: [...(existing?.queries ?? []), ...slotEntry.queries],
          actions: [...(existing?.actions ?? []), ...slotEntry.actions]
        });
      } else if (candidateParsed.path === route.path) {
        routeSlots.set(key, {
          name: slotEntry.slotName,
          layoutIndex: slotEntry.layoutIndex,
          path: candidateParsed.path,
          segments: candidateParsed.segments,
          parameters: candidateParsed.parameters,
          pagePath: slotEntry.filePath,
          ...(existing?.defaultPath ? { defaultPath: existing.defaultPath } : {}),
          queries: [...slotEntry.queries, ...(existing?.queries ?? [])],
          actions: [...slotEntry.actions, ...(existing?.actions ?? [])]
        });
      }
    }

    if (routeSlots.size > 0) {
      route.slots = [...routeSlots.values()].sort((left, right) =>
        left.layoutIndex !== right.layoutIndex
          ? left.layoutIndex - right.layoutIndex
          : left.name.localeCompare(right.name)
      );
    }

    const matchingInterceptions = builtInterceptions
      .filter((item) => routeBelongsToPrefix(route.path, item.sourcePrefix))
      .map((item) => item.record)
      .sort((left, right) =>
        compareRouteSpecificity(
          { score: left.score, path: left.targetPath, segments: left.segments },
          { score: right.score, path: right.targetPath, segments: right.segments }
        )
      );

    if (matchingInterceptions.length > 0) {
      route.interceptions = matchingInterceptions;
    }
  }
}

export interface MatchedInterception<T extends RouteInterceptionRecord = RouteInterceptionRecord> {
  readonly interception: T;
  readonly params: Readonly<Record<string, string | number | boolean | undefined>>;
}

export type MatchedRouteInterception<T extends RouteInterceptionRecord = RouteInterceptionRecord> = MatchedInterception<T>;

/**
 * Matches an intercepted target URL when navigating client-side from `sourceRoute`
 * (or when `sourceRoute` has active interceptions).
 */
export function matchRouteInterception<T extends RouteInterceptionRecord>(
  targetPathname: string,
  interceptions: readonly T[] | undefined,
  caseSensitive = true
): MatchedInterception<T> | null {
  if (!interceptions || interceptions.length === 0) return null;
  const normalized = targetPathname.startsWith('/') ? targetPathname : `/${targetPathname}`;
  for (const interception of interceptions) {
    const params = executeRouteMatch(interception.segments, interception.parameters, normalized, caseSensitive);
    if (params) {
      return { interception, params };
    }
  }
  return null;
}

function routeBelongsToPrefix(routePath: string, prefixPath: string): boolean {
  if (prefixPath === '/') return true;
  return routePath === prefixPath || routePath.startsWith(`${prefixPath}/`);
}
