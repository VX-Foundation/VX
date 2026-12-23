import { register } from 'node:module';

register('./sandbox-loader.js', {
  parentURL: import.meta.url,
  data: {
    internalRoot: process.env['VX_PLUGIN_INTERNAL_ROOT'],
    allowedRoots: process.env['VX_PLUGIN_ALLOWED_ROOTS'],
    allowedFiles: process.env['VX_PLUGIN_ALLOWED_FILES'],
    integrityManifest: process.env['VX_PLUGIN_INTEGRITY_MANIFEST']
  }
});
