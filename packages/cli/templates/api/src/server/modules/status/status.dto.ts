import { schema, type InferSchema } from '@vx-foundation/server/schema';

export const SystemStatusSchema = schema
  .object({
    status: schema.string().min(1),
    service: schema.string().min(1),
    architecture: schema.string().min(1),
  })
  .id('SystemStatus');

export type SystemStatus = InferSchema<typeof SystemStatusSchema>;
