import { json } from '@vx-foundation/server';
import { defineController, defineRoute } from '@vx-foundation/server/modules';
import { SystemStatusSchema } from './status.dto.js';
import { StatusServiceToken } from './status.service.js';

export const StatusController = defineController({
  id: 'status.controller',
  prefix: '/api/status',
  tags: ['Status'],
  routes: [
    defineRoute({
      id: 'getStatus',
      method: 'GET',
      path: '/',
      summary: 'Read unified backend module status',
      inject: [StatusServiceToken] as const,
      response: SystemStatusSchema,
      handler: async ({ deps: [statusService] }) => {
        const payload = await statusService.getStatus();
        return json(payload);
      },
    }),
  ],
});
