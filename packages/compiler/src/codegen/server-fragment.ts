import type { ComponentPropContract, RenderFragmentPolicyIR } from '@vx-foundation/types';

export interface ServerComponentWrapperOptions {
  moduleId: string;
  revision: string;
  interactive: boolean;
  fragmentCache?: RenderFragmentPolicyIR;
  props: readonly ComponentPropContract[];
  hasMetadata: boolean;
}

/** Emits the component-level SSR wrapper and optional Render Fabric fragment boundary. */
export function emitServerComponentWrapper(options: ServerComponentWrapperOptions): string {
  const { moduleId, revision, interactive, fragmentCache, props, hasMetadata } = options;
  let code = `export const __vxComponent = Object.freeze({ id: ${JSON.stringify(moduleId)}, interactive: ${String(interactive)} });\n`;
  if (fragmentCache) {
    code += `export const __vxRenderFragment = Object.freeze(${JSON.stringify({
      id: `fragment:${moduleId}`,
      revision,
      strategy: fragmentCache.strategy,
      scope: fragmentCache.scope,
      delivery: fragmentCache.delivery,
      freshTimeMs: fragmentCache.freshTimeMs,
      staleTimeMs: fragmentCache.staleTimeMs,
      staleIfErrorTimeMs: fragmentCache.staleIfErrorTimeMs,
      tags: fragmentCache.tags
    })});\n`;
  }
  code += `export async function renderComponent(props = {}, context, content = {}, parentScope = null, forwarded = {}) {\n`;
  code += `  if (!context) throw new TypeError('VX server rendering requires a ServerRenderContext.');\n`;
  if (hasMetadata) {
    code += `  const prepared = __vxMetadataContexts.get(context);\n`;
    code += `  if (prepared) __vxMetadataContexts.delete(context);\n`;
    code += `  let __vxUsedPrepared = false;\n`;
    code += `  const __vxRenderBody = async (__vxFragmentContext) => {\n`;
    code += `    const ctx = (__vxFragmentContext === context && prepared) ? (__vxUsedPrepared = true, prepared) : await setupServer(props, __vxFragmentContext, content, parentScope, forwarded);\n`;
    code += `    return __vxRenderView(ctx, __vxFragmentContext, content);\n`;
    code += `  };\n`;
  } else {
    code += `  const __vxRenderBody = async (__vxFragmentContext) => {\n`;
    code += `    const ctx = await setupServer(props, __vxFragmentContext, content, parentScope, forwarded);\n`;
    code += `    return __vxRenderView(ctx, __vxFragmentContext, content);\n`;
    code += `  };\n`;
  }
  if (fragmentCache) {
    code += `  const __vxFragmentProps = Object.create(null);\n`;
    for (const prop of props) {
      code += `  if (Object.prototype.hasOwnProperty.call(props, ${JSON.stringify(prop.name)})) __vxFragmentProps[${JSON.stringify(prop.name)}] = props[${JSON.stringify(prop.name)}];\n`;
    }
    code += `  const html = await context.renderFragment(__vxRenderFragment, { props: __vxFragmentProps, forwarded }, __vxRenderBody);\n`;
  } else {
    code += `  const html = await __vxRenderBody(context);\n`;
  }
  if (hasMetadata) code += `  if (prepared && !__vxUsedPrepared) prepared.__vxDispose();\n`;
  code += interactive
    ? `  return context.hydration === 'islands' ? renderIsland(context, ${JSON.stringify(moduleId)}, props, html) : html;\n`
    : `  return html;\n`;
  code += `}\n`;
  return code;
}
