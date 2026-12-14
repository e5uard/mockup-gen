import { defineConfig } from 'vite';
import { convertBlender } from './src/blender-server.js';

const allowedHosts = process.env.FORMROOM_PREVIEW_HOST ? [process.env.FORMROOM_PREVIEW_HOST] : [];

export default defineConfig({
  server: { allowedHosts },
  preview: { allowedHosts },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three-core', test: /three\.core\.js$/ }],
        },
      },
    },
  },
  plugins: [{
    name: 'formroom-blender',
    configureServer(server) { server.middlewares.use(convertBlender); },
    configurePreviewServer(server) { server.middlewares.use(convertBlender); },
  }],
});
