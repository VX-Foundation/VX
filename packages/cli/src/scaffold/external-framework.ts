export const EXTERNAL_FRAMEWORK_CHOICES = ['pure-vx', 'react', 'vue', 'svelte'] as const;

export type ExternalFrameworkChoice = (typeof EXTERNAL_FRAMEWORK_CHOICES)[number];

export interface ExternalFrameworkChoiceDescriptor {
  id: ExternalFrameworkChoice;
  label: string;
  description: string;
  integrationPackage?: `@vx-foundation/${string}`;
  extensions?: readonly string[];
}

const DESCRIPTORS: Readonly<Record<ExternalFrameworkChoice, ExternalFrameworkChoiceDescriptor>> = Object.freeze({
  'pure-vx': Object.freeze({
    id: 'pure-vx',
    label: 'Pure VX',
    description: 'Use only the VX foundation. No external framework integration is added.'
  }),
  react: Object.freeze({
    id: 'react',
    label: 'React',
    description: 'Enable the official React external-island integration.',
    integrationPackage: '@vx-foundation/react',
    extensions: Object.freeze(['.tsx', '.jsx'])
  }),
  vue: Object.freeze({
    id: 'vue',
    label: 'Vue',
    description: 'Enable the official Vue external-island integration.',
    integrationPackage: '@vx-foundation/vue',
    extensions: Object.freeze(['.vue'])
  }),
  svelte: Object.freeze({
    id: 'svelte',
    label: 'Svelte',
    description: 'Enable the official Svelte external-island integration.',
    integrationPackage: '@vx-foundation/svelte',
    extensions: Object.freeze(['.svelte'])
  })
});

export function resolveExternalFrameworkChoice(value?: string): ExternalFrameworkChoiceDescriptor {
  const normalized = value?.trim().toLowerCase() || 'pure-vx';
  if (!isExternalFrameworkChoice(normalized)) {
    throw new TypeError(`Unsupported external framework '${value}'. Choose pure-vx, react, vue, or svelte.`);
  }
  return DESCRIPTORS[normalized];
}

export function externalFrameworkChoiceDescriptor(choice: ExternalFrameworkChoice): ExternalFrameworkChoiceDescriptor {
  return DESCRIPTORS[choice];
}

export function isExternalFrameworkChoice(value: string): value is ExternalFrameworkChoice {
  return (EXTERNAL_FRAMEWORK_CHOICES as readonly string[]).includes(value);
}


export interface OfficialExternalFrameworkDiagnosticHint {
  readonly adapterId: `@vx-foundation/${string}`;
  readonly label: string;
  readonly extensions: readonly string[];
  readonly installCommand: string;
}

export type SupportedPackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

/** Concrete product hints live in CLI/tooling, never in compiler source ownership. */
export function officialExternalFrameworkDiagnosticHints(
  packageManager: SupportedPackageManager = 'npm'
): readonly OfficialExternalFrameworkDiagnosticHint[] {
  return Object.freeze(EXTERNAL_FRAMEWORK_CHOICES.flatMap((choice) => {
    const descriptor = DESCRIPTORS[choice];
    if (!descriptor.integrationPackage || !descriptor.extensions?.length) return [];
    return [Object.freeze({
      adapterId: descriptor.integrationPackage,
      label: descriptor.label,
      extensions: Object.freeze([...descriptor.extensions]),
      installCommand: externalFrameworkInstallCommand(packageManager, descriptor.integrationPackage)
    })];
  }));
}

export function externalFrameworkInstallCommand(
  packageManager: SupportedPackageManager,
  integrationPackage: `@vx-foundation/${string}`
): string {
  return packageManager === 'npm'
    ? `npm install ${integrationPackage}`
    : `${packageManager} add ${integrationPackage}`;
}
