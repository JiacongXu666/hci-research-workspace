import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/** Mounts the Version D API (server/api.mjs) inside the Vite dev server at /api. */
function researchWorkspaceApi(): Plugin {
  return {
    name: 'research-workspace-api',
    async configureServer(server) {
      // @ts-expect-error plain ESM module without types
      const { createApi } = await import('./server/api.mjs');
      const handle = createApi({ dataDir: path.resolve(__dirname, 'server/data') });
      server.middlewares.use('/api', (req, res) => handle(req, res));
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: mode === 'pages' ? [react()] : [react(), researchWorkspaceApi()],
  base: mode === 'pages' ? '/hci-research-workspace/' : './',
  server: { port: 5176, strictPort: true },
}));
