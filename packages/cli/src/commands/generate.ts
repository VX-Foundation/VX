import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import pc from 'picocolors';

export type ServerSchematicKind = 'module' | 'controller' | 'service' | 'resource' | 'endpoint';

export interface GenerateServerSchematicOptions {
  root?: string;
  force?: boolean;
}

export interface GeneratedFileSummary {
  path: string;
  relativePath: string;
  created: boolean;
}

function toKebabCase(input: string): string {
  return input
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function toPascalCase(input: string): string {
  return toKebabCase(input)
    .split('-')
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join('');
}

function toCamelCase(input: string): string {
  const pascal = toPascalCase(input);
  return pascal ? pascal.charAt(0).toLowerCase() + pascal.slice(1) : '';
}

function writeGeneratedFile(
  filePath: string,
  content: string,
  rootDir: string,
  force = false,
): GeneratedFileSummary {
  const rel = relative(rootDir, filePath).split('\\').join('/');
  if (existsSync(filePath) && !force) {
    return { path: filePath, relativePath: rel, created: false };
  }
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, 'utf8');
  return { path: filePath, relativePath: rel, created: true };
}

function renderDtoTemplate(_kebab: string, pascal: string): string {
  return `import { schema, type InferSchema } from '@vx-foundation/server/schema';

export const ${pascal}IdParamsSchema = schema
  .object({
    id: schema.string().min(1),
  })
  .id('${pascal}IdParams');

export type ${pascal}IdParams = InferSchema<typeof ${pascal}IdParamsSchema>;

export const Create${pascal}Schema = schema
  .object({
    name: schema.string().min(1).max(160),
  })
  .id('Create${pascal}Input');

export type Create${pascal}Input = InferSchema<typeof Create${pascal}Schema>;

export const ${pascal}EntitySchema = schema
  .object({
    id: schema.string().min(1),
    name: schema.string().min(1),
    createdAt: schema.string().min(1),
  })
  .id('${pascal}Entity');

export type ${pascal}Entity = InferSchema<typeof ${pascal}EntitySchema>;
`;
}

function renderServiceTemplate(kebab: string, pascal: string, withDtos: boolean): string {
  if (!withDtos) {
    return `import { createToken, defineService } from '@vx-foundation/server/container';

export interface ${pascal}ServiceContract {
  findAll(): Promise<readonly Record<string, unknown>[]>;
}

export const ${pascal}ServiceToken = createToken<${pascal}ServiceContract>('${kebab}.service');

export const ${pascal}Service = defineService({
  token: ${pascal}ServiceToken,
  scope: 'singleton',
  factory: (): ${pascal}ServiceContract => ({
    async findAll() {
      return [];
    },
  }),
});
`;
  }

  return `import { createToken, defineService } from '@vx-foundation/server/container';
import { NotFoundProblem } from '@vx-foundation/server/problem';
import type { Create${pascal}Input, ${pascal}Entity } from './${kebab}.dto.js';

export interface ${pascal}ServiceContract {
  findAll(): Promise<readonly ${pascal}Entity[]>;
  findById(id: string): Promise<${pascal}Entity>;
  create(input: Create${pascal}Input): Promise<${pascal}Entity>;
}

export const ${pascal}ServiceToken = createToken<${pascal}ServiceContract>('${kebab}.service');

export const ${pascal}Service = defineService({
  token: ${pascal}ServiceToken,
  scope: 'singleton',
  factory: (): ${pascal}ServiceContract => {
    const records = new Map<string, ${pascal}Entity>();

    return {
      async findAll() {
        return [...records.values()];
      },
      async findById(id: string) {
        const entity = records.get(id);
        if (!entity) {
          throw new NotFoundProblem(\`${pascal} "\${id}" was not found.\`);
        }
        return entity;
      },
      async create(input: Create${pascal}Input) {
        const entity: ${pascal}Entity = {
          id: \`${kebab}_\${records.size + 1}\`,
          name: input.name,
          createdAt: new Date().toISOString(),
        };
        records.set(entity.id, entity);
        return entity;
      },
    };
  },
});
`;
}

function renderControllerTemplate(kebab: string, pascal: string, camel: string, withService: boolean): string {
  if (!withService) {
    return `import { defineController } from '@vx-foundation/server/modules';
import { json } from '@vx-foundation/server';

export const ${pascal}Controller = defineController({
  prefix: '/api/${kebab}',
  tags: ['${pascal}'],
  routes: [
    {
      method: 'GET',
      path: '/',
      summary: 'List ${kebab} resources',
      handler: async () => json({ items: [] }),
    },
  ],
});
`;
  }

  return `import { json } from '@vx-foundation/server';
import { defineController, defineRoute } from '@vx-foundation/server/modules';
import {
  Create${pascal}Schema,
  ${pascal}EntitySchema,
  ${pascal}IdParamsSchema,
} from './${kebab}.dto.js';
import { ${pascal}ServiceToken } from './${kebab}.service.js';

export const ${pascal}Controller = defineController({
  id: '${kebab}.controller',
  prefix: '/api/${kebab}',
  tags: ['${pascal}'],
  routes: [
    defineRoute({
      id: 'list',
      method: 'GET',
      path: '/',
      summary: 'List all ${kebab} records',
      inject: [${pascal}ServiceToken] as const,
      handler: async ({ deps: [${camel}Service] }) => {
        const items = await ${camel}Service.findAll();
        return json({ items });
      },
    }),
    defineRoute({
      id: 'getById',
      method: 'GET',
      path: '/:id',
      summary: 'Get a single ${kebab} record by ID',
      inject: [${pascal}ServiceToken] as const,
      params: ${pascal}IdParamsSchema,
      response: ${pascal}EntitySchema,
      handler: async ({ params, deps: [${camel}Service] }) => {
        const item = await ${camel}Service.findById(params.id);
        return json(item);
      },
    }),
    defineRoute({
      id: 'create',
      method: 'POST',
      path: '/',
      summary: 'Create a new ${kebab} record',
      inject: [${pascal}ServiceToken] as const,
      body: Create${pascal}Schema,
      response: ${pascal}EntitySchema,
      invalidateTags: ['${kebab}'],
      handler: async ({ body, deps: [${camel}Service] }) => {
        const created = await ${camel}Service.create(body);
        return json(created, { status: 201 });
      },
    }),
  ],
});
`;
}

function renderModuleTemplate(kebab: string, pascal: string, fullResource: boolean): string {
  if (!fullResource) {
    return `import { defineModule } from '@vx-foundation/server/modules';

export const ${pascal}Module = defineModule({
  name: '${pascal}Module',
  providers: [],
  controllers: [],
  exports: [],
});
`;
  }

  return `import { defineModule } from '@vx-foundation/server/modules';
import { ${pascal}Controller } from './${kebab}.controller.js';
import { ${pascal}Service, ${pascal}ServiceToken } from './${kebab}.service.js';

export const ${pascal}Module = defineModule({
  name: '${pascal}Module',
  providers: [${pascal}Service],
  controllers: [${pascal}Controller],
  exports: [${pascal}ServiceToken],
});
`;
}

function ensureRootAppModule(rootDir: string, kebab: string, pascal: string): GeneratedFileSummary | null {
  const appModulePath = resolve(rootDir, 'src/server/app.module.ts');
  const rel = relative(rootDir, appModulePath).split('\\').join('/');
  if (!existsSync(appModulePath)) {
    const content = `import { defineModule } from '@vx-foundation/server/modules';
import { ${pascal}Module } from './modules/${kebab}/${kebab}.module.js';

export const AppModule = defineModule({
  name: 'AppModule',
  imports: [${pascal}Module],
});

export default AppModule;
`;
    mkdirSync(dirname(appModulePath), { recursive: true });
    writeFileSync(appModulePath, content, 'utf8');
    return { path: appModulePath, relativePath: rel, created: true };
  }

  const existing = readFileSync(appModulePath, 'utf8');
  const moduleSymbol = `${pascal}Module`;
  if (existing.includes(moduleSymbol)) {
    return null;
  }

  const importLine = `import { ${moduleSymbol} } from './modules/${kebab}/${kebab}.module.js';\n`;
  let updated = importLine + existing;
  if (/imports\s*:\s*\[/.test(updated)) {
    updated = updated.replace(/imports\s*:\s*\[/, `imports: [${moduleSymbol}, `);
  }
  writeFileSync(appModulePath, updated, 'utf8');
  return { path: appModulePath, relativePath: rel, created: true };
}

function renderEndpointTemplate(kebab: string, pascal: string): string {
  return `import { defineEndpoint, invalidateRenderCache, json } from '@vx-foundation/server';

export const { GET, POST } = defineEndpoint({
  id: '${kebab}.endpoint',
  methods: ['GET', 'POST'],
  path: '/api/${kebab}',
  tags: ['${pascal}'],
  summary: '${pascal} file-router endpoint',
  async handler({ request }) {
    if (request.method === 'POST') {
      await invalidateRenderCache({ tags: ['${kebab}'] });
      return json({ ok: true }, { status: 201 });
    }
    return json({ items: [] });
  },
});
`;
}

export function generateServerSchematic(
  schematicInput: string,
  nameInput: string,
  options: GenerateServerSchematicOptions = {},
): readonly GeneratedFileSummary[] {
  const normalizedKind = schematicInput.trim().toLowerCase();
  const kindMap: Record<string, ServerSchematicKind> = {
    module: 'module',
    mo: 'module',
    controller: 'controller',
    co: 'controller',
    service: 'service',
    s: 'service',
    resource: 'resource',
    res: 'resource',
    endpoint: 'endpoint',
    ep: 'endpoint',
  };
  const kind = kindMap[normalizedKind];
  if (!kind) {
    throw new Error(
      `Unsupported schematic "${schematicInput}". Use one of: module (mo), controller (co), service (s), resource (res), endpoint (ep).`,
    );
  }

  const kebab = toKebabCase(nameInput);
  const pascal = toPascalCase(nameInput);
  const camel = toCamelCase(nameInput);
  if (!kebab || !pascal) {
    throw new Error(`Invalid schematic name "${nameInput}".`);
  }

  const rootDir = resolve(options.root ?? process.cwd());
  const force = options.force ?? false;
  const moduleDir = resolve(rootDir, 'src/server/modules', kebab);
  const summaries: GeneratedFileSummary[] = [];

  if (kind === 'resource') {
    summaries.push(
      writeGeneratedFile(join(moduleDir, `${kebab}.dto.ts`), renderDtoTemplate(kebab, pascal), rootDir, force),
      writeGeneratedFile(join(moduleDir, `${kebab}.service.ts`), renderServiceTemplate(kebab, pascal, true), rootDir, force),
      writeGeneratedFile(join(moduleDir, `${kebab}.controller.ts`), renderControllerTemplate(kebab, pascal, camel, true), rootDir, force),
      writeGeneratedFile(join(moduleDir, `${kebab}.module.ts`), renderModuleTemplate(kebab, pascal, true), rootDir, force),
    );
    const rootUpdate = ensureRootAppModule(rootDir, kebab, pascal);
    if (rootUpdate) {
      summaries.push(rootUpdate);
    }
  } else if (kind === 'module') {
    summaries.push(
      writeGeneratedFile(join(moduleDir, `${kebab}.module.ts`), renderModuleTemplate(kebab, pascal, false), rootDir, force),
    );
    const rootUpdate = ensureRootAppModule(rootDir, kebab, pascal);
    if (rootUpdate) {
      summaries.push(rootUpdate);
    }
  } else if (kind === 'controller') {
    summaries.push(
      writeGeneratedFile(join(moduleDir, `${kebab}.controller.ts`), renderControllerTemplate(kebab, pascal, camel, false), rootDir, force),
    );
  } else if (kind === 'service') {
    summaries.push(
      writeGeneratedFile(join(moduleDir, `${kebab}.service.ts`), renderServiceTemplate(kebab, pascal, false), rootDir, force),
    );
  } else if (kind === 'endpoint') {
    const endpointPath = resolve(rootDir, 'src/pages/api', `${kebab}.endpoint.ts`);
    summaries.push(
      writeGeneratedFile(endpointPath, renderEndpointTemplate(kebab, pascal), rootDir, force),
    );
  }

  return summaries;
}

export function generateCommand(
  schematic: string,
  name: string,
  options: GenerateServerSchematicOptions = {},
): void {
  const summaries = generateServerSchematic(schematic, name, options);
  for (const item of summaries) {
    if (item.created) {
      console.log(`${pc.green('CREATE')} ${item.relativePath}`);
    } else {
      console.log(`${pc.yellow('SKIP')}   ${item.relativePath} (already exists, use --force to overwrite)`);
    }
  }
}
