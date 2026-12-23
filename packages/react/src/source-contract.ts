export const REACT_SOURCE_EXTENSIONS = Object.freeze(['.tsx', '.jsx'] as const);

export type ReactSourceExtension = (typeof REACT_SOURCE_EXTENSIONS)[number];

export function reactSourceExtension(file: string): ReactSourceExtension | undefined {
  const normalized = file.toLowerCase().split(/[?#]/, 1)[0] ?? '';
  return REACT_SOURCE_EXTENSIONS.find((extension) => normalized.endsWith(extension));
}

export function assertReactSource(file: string): ReactSourceExtension {
  const extension = reactSourceExtension(file);
  if (!extension) {
    throw new TypeError(
      `VX_REACT_SOURCE_EXTENSION_UNSUPPORTED: @vx-foundation/react owns only ${REACT_SOURCE_EXTENSIONS.join(', ')} sources; received '${file}'.`
    );
  }
  return extension;
}
