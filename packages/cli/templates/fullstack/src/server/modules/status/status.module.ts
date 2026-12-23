import { defineModule } from '@vx-foundation/server/modules';
import { StatusController } from './status.controller.js';
import { StatusService, StatusServiceToken } from './status.service.js';

export const StatusModule = defineModule({
  name: 'StatusModule',
  providers: [StatusService],
  controllers: [StatusController],
  exports: [StatusServiceToken],
});
