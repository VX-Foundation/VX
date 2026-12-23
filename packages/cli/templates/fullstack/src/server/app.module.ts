import { defineModule } from '@vx-foundation/server/modules';
import { StatusModule } from './modules/status/status.module.js';

export const AppModule = defineModule({
  name: 'AppModule',
  imports: [StatusModule],
});

export default AppModule;
