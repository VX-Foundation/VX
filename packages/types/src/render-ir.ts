import type { ExpressionNode, SourceSpan } from './ast.js';

export type RenderFragmentCacheStrategy = 'immutable' | 'ttl' | 'swr';
export type RenderFragmentCacheScope = 'public' | 'private' | 'partitioned';
export type RenderFragmentDelivery = 'blocking' | 'stream';

/** Compiler IR for one component-owned server fragment cache boundary. */
export interface RenderFragmentPolicyIR {
  strategy: RenderFragmentCacheStrategy;
  scope: RenderFragmentCacheScope;
  delivery: RenderFragmentDelivery;
  freshTimeMs: number;
  staleTimeMs: number;
  staleIfErrorTimeMs: number;
  tags: readonly string[];
  span: SourceSpan;
}

export interface RenderManifestQueryDependency {
  id: string;
  name: string;
  tags: readonly string[];
}

export interface RenderManifestFragment {
  id: string;
  moduleId: string;
  filePath: string;
  /** Transitive source revision. Cache keys must change when this fragment or one of its dependencies changes. */
  revision: string;
  /** `delivery` is optional here for compatibility with Phase 2 manifests; omitted means blocking. */
  cache?: Omit<RenderFragmentPolicyIR, 'span' | 'delivery'> & { delivery?: RenderFragmentDelivery };
  queryDependencies: readonly RenderManifestQueryDependency[];
  componentDependencies: readonly string[];
  interactive: boolean;
}

export interface RenderDependencyManifest {
  version: 1;
  entryId: string;
  fragments: readonly RenderManifestFragment[];
}

/** Reserved for future expression-backed fragment partition/tag policies. */
export interface RenderFragmentExpressionPolicyIR {
  tags?: ExpressionNode;
}
