import type { DesignTokenKind, VisualDesignSystem } from '@vx-foundation/types';


export interface VisualAssetReference {
  name: string;
  publicPath: string;
  integrity: string;
  kind: 'font' | 'image' | 'icon' | 'illustration' | 'other';
}

export interface VisualAssetReferenceIssue {
  code: 'VX_VISUAL_ASSET_MISSING' | 'VX_VISUAL_ASSET_PROPERTY_INVALID' | 'VX_VISUAL_ASSET_KIND_MISMATCH';
  message: string;
  assetName: string;
}

const assetPropertyKinds: Readonly<Record<string, readonly VisualAssetReference['kind'][]>> = Object.freeze({
  backgroundImage: Object.freeze<VisualAssetReference['kind'][]>(['image','icon','illustration']),
  mask: Object.freeze<VisualAssetReference['kind'][]>(['image','icon','illustration']),
  cursor: Object.freeze<VisualAssetReference['kind'][]>(['image','icon'])
});

export function parseVisualAssetReference(rawExpression: string): string | undefined {
  const value = stripQuotes(rawExpression.trim());
  return /^asset\.([A-Za-z0-9][A-Za-z0-9._-]{0,255})$/u.exec(value)?.[1];
}

export function inspectVisualAssetReference(
  property: string,
  rawExpression: string,
  designSystem: VisualDesignSystem | undefined
): { reference?: VisualAssetReference; issue?: VisualAssetReferenceIssue } {
  const assetName = parseVisualAssetReference(rawExpression);
  if (!assetName) return {};
  const allowed = assetPropertyKinds[property];
  if (!allowed) return { issue: { code: 'VX_VISUAL_ASSET_PROPERTY_INVALID', assetName, message: `Visual property '${property}' does not accept design-system asset references.` } };
  const asset = designSystem?.assets?.[assetName];
  if (!asset) return { issue: { code: 'VX_VISUAL_ASSET_MISSING', assetName, message: `Design-system asset 'asset.${assetName}' is not available to the compiler.` } };
  if (!allowed.includes(asset.kind)) return { issue: { code: 'VX_VISUAL_ASSET_KIND_MISMATCH', assetName, message: `Visual property '${property}' cannot use design-system asset '${assetName}' of kind '${asset.kind}'.` } };
  return { reference: { name: assetName, publicPath: asset.publicPath, integrity: asset.integrity, kind: asset.kind } };
}

export interface VisualThemeTokenReference {
  name: string;
  kind: DesignTokenKind;
}

export interface VisualThemeTokenIssue {
  code: 'VX_VISUAL_TOKEN_MISSING' | 'VX_VISUAL_TOKEN_KIND_MISMATCH' | 'VX_VISUAL_TOKEN_UNTYPED_PROPERTY';
  message: string;
  expected?: readonly DesignTokenKind[];
  actual?: DesignTokenKind;
  tokenName: string;
}

const contracts = new Map<string, readonly DesignTokenKind[]>();
const set = (properties: readonly string[], kinds: readonly DesignTokenKind[]): void => {
  for (const property of properties) contracts.set(property, Object.freeze([...kinds]));
};

set(['surface','tone','accentColor','caretColor','borderColor'], ['color']);
set(['gap','space','basis','width','height','minWidth','minHeight','maxWidth','maxHeight','inset','insetX','insetY','margin','marginX','marginY','top','right','bottom','left','minColumn','autoColumns','autoRows','outlineOffset','blur','backdropBlur','perspective','translate','scrollPadding','scrollMargin'], ['dimension']);
set(['corner'], ['radius','dimension']);
set(['borderWidth'], ['border-width','dimension']);
set(['size'], ['font-size','dimension']);
set(['letterSpacing','wordSpacing'], ['letter-spacing','dimension']);
set(['weight'], ['font-weight','number']);
set(['lineHeight'], ['line-height','number']);
set(['fontFamily'], ['font-family']);
set(['opacity'], ['opacity','number']);
set(['z'], ['z-index','number']);
set(['flexGrow','flexShrink','order','scale','brightness','contrast','saturate','grayscale','sepia','invert','animationIterations','aspect'], ['number']);
set(['elevation','shadow'], ['shadow']);
set(['animationDuration','animationDelay'], ['duration']);
set(['animationEasing'], ['easing']);

// Typed string tokens are permitted only on properties whose CSS grammar cannot
// trigger network/resource fetches through url(). Resource-capable properties
// intentionally have no token contract until VX gains an explicit asset-ref kind.
set([
  'display','flow','wrap','items','content','place','dense','autoFlow','gridRows','gridAreas','gridColumn','gridRow','gridArea',
  'position','colorScheme','borderStyle','textAlign','decoration','textTransform','textOverflow','whiteSpace','fontStyle','fontVariant','hyphens',
  'backgroundRepeat','backgroundAttachment','backgroundClip','backgroundOrigin','backgroundBlend','maskSize','maskPosition','maskRepeat',
  'transform','transformOrigin','backfaceVisibility','animationName','animationFill','animationDirection','animationPlay',
  'scrollAxis','snap','snapAlign','snapStop','overscroll','scrollBehavior','overflow','overflowX','overflowY','containerType','containerName','contain','isolation',
  'sidebar','side','split','collapse','control','controlSize','density','objectFit','objectPosition','pointerEvents','touchAction','userSelect','resize',
  'visibility','direction','writingMode','textOrientation','layer','overlayBehavior','scrollbar','center','cluster'
], ['string']);

// background is deliberately color-only. backgroundImage/mask/filter/backdropFilter,
// clip/clipPath/cursor/gradient and composite border/animation/transition values are
// deliberately absent: generic string tokens must not become implicit resource URLs.
set(['background'], ['color']);

export function visualPropertyTokenKinds(property: string): readonly DesignTokenKind[] | undefined {
  return contracts.get(property);
}

export function parseVisualThemeTokenReference(rawExpression: string): string | undefined {
  const raw = rawExpression.trim();
  const value = stripQuotes(raw);
  const match = /^theme\.([A-Za-z0-9][A-Za-z0-9._-]{0,255})$/u.exec(value);
  return match?.[1];
}

export function inspectVisualThemeToken(
  property: string,
  rawExpression: string,
  designSystem: VisualDesignSystem | undefined
): { reference?: VisualThemeTokenReference; issue?: VisualThemeTokenIssue } {
  const tokenName = parseVisualThemeTokenReference(rawExpression);
  if (!tokenName) return {};
  const kind = ownTokenKind(designSystem?.tokenKinds, tokenName) ?? inferLegacyTokenKind(designSystem, tokenName);
  if (!kind) {
    return { issue: { code: 'VX_VISUAL_TOKEN_MISSING', tokenName, message: `Design-system token 'theme.${tokenName}' is not declared.` } };
  }
  const expected = visualPropertyTokenKinds(property);
  if (!expected) {
    return { issue: { code: 'VX_VISUAL_TOKEN_UNTYPED_PROPERTY', tokenName, actual: kind, message: `Visual property '${property}' does not accept design-system token references until it has an explicit typed token contract.` } };
  }
  if (!expected.includes(kind)) {
    return { issue: { code: 'VX_VISUAL_TOKEN_KIND_MISMATCH', tokenName, actual: kind, expected, message: `Visual property '${property}' expects token kind ${expected.map((item) => `'${item}'`).join(' or ')}, but 'theme.${tokenName}' is '${kind}'.` } };
  }
  return { reference: { name: tokenName, kind } };
}

export function visualTokenCssCustomProperty(tokenName: string): string {
  return `--vx-${tokenName.replace(/\./g, '-')}`;
}

export function visualThemeTokenCssVariable(rawExpression: string): string | undefined {
  const tokenName = parseVisualThemeTokenReference(rawExpression);
  return tokenName ? `var(${visualTokenCssCustomProperty(tokenName)})` : undefined;
}

function ownTokenKind(record: Readonly<Record<string, DesignTokenKind>> | undefined, key: string): DesignTokenKind | undefined {
  if (!record || !Object.prototype.hasOwnProperty.call(record, key)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  return descriptor && !descriptor.get && !descriptor.set && typeof descriptor.value === 'string' ? descriptor.value as DesignTokenKind : undefined;
}

function stripQuotes(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) return value.slice(1, -1);
  return value;
}

function inferLegacyTokenKind(designSystem: VisualDesignSystem | undefined, tokenName: string): DesignTokenKind | undefined {
  if (!designSystem?.tokens || !Object.prototype.hasOwnProperty.call(designSystem.tokens, tokenName)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(designSystem.tokens, tokenName);
  if (!descriptor || descriptor.get || descriptor.set) return undefined;
  const value = descriptor.value;
  if (typeof value === 'number') return 'number';
  if (typeof value !== 'string') return undefined;
  if (/^(?:#(?:[0-9a-f]{3,8})|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(|transparent$|currentcolor$)/iu.test(value)) return 'color';
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex|cm|mm|in|pt|pc)$/u.test(value) || value === '0') return 'dimension';
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)$/u.test(value)) return 'duration';
  return 'string';
}
