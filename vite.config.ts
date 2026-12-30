import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sessionGateway } from './server/session.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'codewise-session',
      configureServer(server) { server.middlewares.use(sessionGateway({ upstream: process.env.CW_API_ORIGIN })); },
      configurePreviewServer(server) { server.middlewares.use(sessionGateway({ upstream: process.env.CW_API_ORIGIN })); },
    },
  ],
  server: { cors: false },
  preview: { cors: false },
});
