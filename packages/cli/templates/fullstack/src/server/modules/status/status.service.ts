import { createToken, defineService } from '@vx-foundation/server/container';
import type { SystemStatus } from './status.dto.js';

export interface StatusServiceContract {
  getStatus(): Promise<SystemStatus>;
}

export const StatusServiceToken = createToken<StatusServiceContract>('status.service');

export const StatusService = defineService({
  token: StatusServiceToken,
  scope: 'singleton',
  factory: (): StatusServiceContract => ({
    async getStatus(): Promise<SystemStatus> {
      return {
        status: 'ok',
        service: 'vx-fullstack-api',
        architecture: 'unified-module-controller-service',
      };
    },
  }),
});
