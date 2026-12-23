import {
  isVxFormSchema,
  type JsonSchemaObject,
  type UniversalSchema,
  type VxFormSchemaDescription,
  type ZodSchemaLike
} from './schema.js';

/**
 * Extracts a standard OpenAPI 3.1 / JSON Schema object from any supported schema
 * (`@vx-foundation/forms`, Zod, TypeBox, or JSON Schema).
 */
export function extractJsonSchema(schema: UniversalSchema<unknown> | undefined): JsonSchemaObject {
  if (!schema || typeof schema !== 'object') {
    return Object.freeze({ type: 'object', additionalProperties: true });
  }

  if (isVxFormSchema(schema)) {
    return convertVxFormDescriptionToJsonSchema(schema.describe());
  }

  const zodLike = schema as ZodSchemaLike<unknown>;
  if (typeof zodLike.toJSONSchema === 'function') {
    return zodLike.toJSONSchema();
  }
  const record = schema as Record<string, unknown>;
  if (typeof record['toJsonSchema'] === 'function') {
    return (record['toJsonSchema'] as () => JsonSchemaObject)();
  }
  if (zodLike._def) {
    return introspectZodDef(zodLike._def);
  }
  if (
    typeof record['type'] === 'string' ||
    Array.isArray(record['type']) ||
    'properties' in record ||
    'anyOf' in record ||
    'oneOf' in record ||
    'enum' in record
  ) {
    return stripInternalJsonSchemaKeys(record);
  }

  return Object.freeze({ type: 'object', additionalProperties: true });
}

function convertVxFormDescriptionToJsonSchema(desc: VxFormSchemaDescription): JsonSchemaObject {
  const idProps = desc.id ? { $id: desc.id, title: desc.id } : {};

  if (desc.kind === 'object' && desc.fields) {
    const properties: Record<string, JsonSchemaObject> = {};
    const required: string[] = [];
    for (const [fieldName, fieldDesc] of Object.entries(desc.fields)) {
      properties[fieldName] = convertVxFormDescriptionToJsonSchema(fieldDesc);
      if (!fieldDesc.optional) {
        required.push(fieldName);
      }
    }
    return Object.freeze({
      ...idProps,
      type: 'object',
      properties: Object.freeze(properties),
      ...(required.length > 0 ? { required: Object.freeze(required) } : {})
    });
  }

  if (desc.kind === 'enum' && desc.values) {
    return Object.freeze({
      ...idProps,
      type: 'string',
      enum: Object.freeze([...desc.values])
    });
  }

  if (desc.kind === 'array') {
    const schemaObj: Record<string, unknown> = {
      ...idProps,
      type: 'array',
      items: desc.item ? convertVxFormDescriptionToJsonSchema(desc.item) : {}
    };
    for (const rule of desc.rules ?? []) {
      if (rule['name'] === 'min' && typeof rule['length'] === 'number') schemaObj['minItems'] = rule['length'];
      if (rule['name'] === 'max' && typeof rule['length'] === 'number') schemaObj['maxItems'] = rule['length'];
    }
    return Object.freeze(schemaObj);
  }

  if (desc.kind === 'string') {
    const schemaObj: Record<string, unknown> = { ...idProps, type: 'string' };
    for (const rule of desc.rules ?? []) {
      if (rule['name'] === 'min' && typeof rule['length'] === 'number') schemaObj['minLength'] = rule['length'];
      if (rule['name'] === 'max' && typeof rule['length'] === 'number') schemaObj['maxLength'] = rule['length'];
      if (rule['name'] === 'pattern' && typeof rule['source'] === 'string') schemaObj['pattern'] = rule['source'];
      if (rule['name'] === 'url') schemaObj['format'] = 'uri';
    }
    return Object.freeze(schemaObj);
  }

  if (desc.kind === 'number') {
    const schemaObj: Record<string, unknown> = {
      ...idProps,
      type: desc.integer ? 'integer' : 'number'
    };
    for (const rule of desc.rules ?? []) {
      if (rule['name'] === 'min' && typeof rule['limit'] === 'number') schemaObj['minimum'] = rule['limit'];
      if (rule['name'] === 'max' && typeof rule['limit'] === 'number') schemaObj['maximum'] = rule['limit'];
    }
    return Object.freeze(schemaObj);
  }

  if (desc.kind === 'boolean') return Object.freeze({ ...idProps, type: 'boolean' });
  if (desc.kind === 'date') return Object.freeze({ ...idProps, type: 'string', format: 'date-time' });
  if (desc.kind === 'file') return Object.freeze({ ...idProps, type: 'string', format: 'binary' });
  return Object.freeze({ ...idProps, type: 'object', additionalProperties: true });
}

function introspectZodDef(def: Record<string, unknown>): JsonSchemaObject {
  const typeName = def['typeName'] as string | undefined;
  if (typeName === 'ZodString') return { type: 'string' };
  if (typeName === 'ZodNumber') return { type: 'number' };
  if (typeName === 'ZodBoolean') return { type: 'boolean' };
  if (typeName === 'ZodArray' && def['type'] && typeof def['type'] === 'object') {
    const innerDef = (def['type'] as { _def?: Record<string, unknown> })._def;
    return { type: 'array', items: innerDef ? introspectZodDef(innerDef) : {} };
  }
  if (typeName === 'ZodEnum' && Array.isArray(def['values'])) {
    return { type: 'string', enum: [...def['values']] };
  }
  if (typeName === 'ZodObject' && typeof def['shape'] === 'function') {
    const shape = (def['shape'] as () => Record<string, { _def?: Record<string, unknown> }>)();
    const properties: Record<string, JsonSchemaObject> = {};
    const required: string[] = [];
    for (const [key, field] of Object.entries(shape)) {
      const fieldDef = field?._def;
      if (!fieldDef) continue;
      if (fieldDef['typeName'] === 'ZodOptional' || fieldDef['typeName'] === 'ZodDefault') {
        const inner = (fieldDef['innerType'] as { _def?: Record<string, unknown> } | undefined)?._def;
        properties[key] = inner ? introspectZodDef(inner) : {};
      } else {
        required.push(key);
        properties[key] = introspectZodDef(fieldDef);
      }
    }
    return {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {})
    };
  }
  return { type: 'object', additionalProperties: true };
}

function stripInternalJsonSchemaKeys(record: Record<string, unknown>): JsonSchemaObject {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (typeof key === 'string' && !key.startsWith('__')) {
      copy[key] = value;
    }
  }
  return Object.freeze(copy);
}
