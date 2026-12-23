import { defineConfig } from '@vx-foundation/core';
import { pwa, pwaGrant } from '@vx-foundation/pwa/config';

export default defineConfig({
  integrations: [
    pwa({
      name: 'Storefront',
      shortName: 'Store',
      icons: 'auto',
      serviceWorker: {
        updateViaCache: 'none'
      },
      precache: {
        strategy: 'critical'
      },
      runtimeCache: {
        images: {
          strategy: 'stale-while-revalidate',
          maxEntries: 128,
          maxAgeSeconds: 30 * 24 * 60 * 60
        },
        fonts: {
          strategy: 'cache-first',
          maxEntries: 32,
          maxAgeSeconds: 365 * 24 * 60 * 60
        }
      },
      offline: {
        fallback: '/offline',
        documents: true
      },
      updates: {
        strategy: 'prompt'
      },
      background: {
        sync: {
          enabled: true,
          fallback: 'foreground'
        }
      }
    })
  ],
  plugins: {
    grants: {
      '@vx-foundation/pwa': pwaGrant()
    }
  }
});
