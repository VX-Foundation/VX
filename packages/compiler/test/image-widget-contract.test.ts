import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze } from '../src/index.js';

describe('Image widget 1.0 contract', () => {
  it('accepts media semantics while keeping rendered sizing in Visual', () => {
    const source = `#view
  Image @productImage {
    src: "/product.png"
    alt: "Product"
    intrinsicWidth: 1600
    intrinsicHeight: 900
    responsive: true
    placeholder: "blur"
    priority: "high"
  }

  @productImage {
    width: fill
    maxWidth: 800
    objectFit: cover
    objectPosition: center
    corner: lg
  }
#end view`;
    const parsed = parse(source, 'image-contract.vx');
    expect(parsed.diagnostics).toEqual([]);
    const result = analyze(parsed.ast);
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(result.visual?.cssText).toContain('width: 100%');
    expect(result.visual?.cssText).toContain('max-width: 800px');
    expect(result.visual?.cssText).toContain('object-fit: cover');
    expect(result.visual?.cssText).toContain('object-position: center');
  });

  it('rejects legacy visual Image props', () => {
    const parsed = parse(`#view
  Image {
    src: "/product.png"
    width: "800px"
    height: "600px"
    objectFit: "cover"
    objectPosition: "center"
    cornerRadius: "lg"
  }
#end view`, 'legacy-image-props.vx');
    const result = analyze(parsed.ast);
    const unknown = result.diagnostics.filter((diagnostic) => diagnostic.code === 'VX_UNKNOWN_PROPERTY').map((diagnostic) => diagnostic.message);
    expect(unknown).toHaveLength(5);
    expect(unknown.join('\n')).toContain("Property 'width'");
    expect(unknown.join('\n')).toContain("Property 'objectFit'");
    expect(unknown.join('\n')).toContain("Property 'cornerRadius'");
  });
});
