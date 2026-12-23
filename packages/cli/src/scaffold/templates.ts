export const PROJECT_TEMPLATES = ['basic', 'starter', 'fullstack', 'api', 'library'] as const;

export type ProjectTemplate = (typeof PROJECT_TEMPLATES)[number];

export interface TemplateDescriptor {
  name: ProjectTemplate;
  library: boolean;
  description: string;
  requiredFiles: readonly string[];
}

const DESCRIPTORS: Readonly<Record<ProjectTemplate, TemplateDescriptor>> = Object.freeze({
  basic: Object.freeze({
    name: 'basic',
    library: false,
    description: 'Minimal VX application with a single page.',
    requiredFiles: Object.freeze(['package.json', 'vx.config.ts', 'tsconfig.json', 'public/vx.svg', 'src/pages/page.vx'])
  }),
  starter: Object.freeze({
    name: 'starter',
    library: false,
    description: 'Clean multi-route VX starter with a shared layout.',
    requiredFiles: Object.freeze([
      'package.json',
      'vx.config.ts',
      'tsconfig.json',
      'public/vx.svg',
      'src/pages/layout.vx',
      'src/pages/page.vx',
      'src/pages/about/page.vx'
    ])
  }),
  fullstack: Object.freeze({
    name: 'fullstack',
    library: false,
    description: 'Focused server-rendered VX application with unified backend modules, controllers, and route policy.',
    requiredFiles: Object.freeze([
      'package.json',
      'vx.config.ts',
      'tsconfig.json',
      'public/vx.svg',
      'src/pages/layout.vx',
      'src/pages/page.vx',
      'src/pages/route.json',
      'src/server/app.module.ts'
    ])
  }),
  api: Object.freeze({
    name: 'api',
    library: false,
    description: 'Standalone VX backend API with modular controllers, DI services, unified schemas, and OpenAPI 3.1.',
    requiredFiles: Object.freeze([
      'package.json',
      'vx.config.ts',
      'tsconfig.json',
      'src/server/app.module.ts',
      'src/server/modules/status/status.module.ts',
      'src/server/modules/status/status.controller.ts',
      'src/server/modules/status/status.service.ts',
      'src/server/modules/status/status.dto.ts'
    ])
  }),
  library: Object.freeze({
    name: 'library',
    library: true,
    description: 'Minimal convention-based VX component library.',
    requiredFiles: Object.freeze([
      'package.json',
      'vx.config.ts',
      'tsconfig.json',
      'public/vx.svg',
      'src/components/Card.vx',
      'src/modules/labels.vx'
    ])
  })
});

export function resolveTemplate(value: string, library = false): TemplateDescriptor {
  const requested = library ? 'library' : value;
  if (!isProjectTemplate(requested)) {
    throw new Error(`Unknown VX template '${requested}'. Expected one of: ${PROJECT_TEMPLATES.join(', ')}.`);
  }
  return DESCRIPTORS[requested];
}

export function templateDescriptor(name: ProjectTemplate): TemplateDescriptor {
  return DESCRIPTORS[name];
}

export function isProjectTemplate(value: string): value is ProjectTemplate {
  return (PROJECT_TEMPLATES as readonly string[]).includes(value);
}
