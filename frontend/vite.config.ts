/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// One .env file at the project root is shared with the backend. Only variables that start with
// VITE_ are ever exposed to browser code; database passwords and secrets are not.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '');
  const api = env.VITE_DEV_API_TARGET || `http://localhost:${env.PORT || 5000}`;
  return {
    envDir: '..',
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5173,
      // In development the browser talks to the Vite server only; /api and the Socket.IO
      // connection are forwarded to the backend, so cookies stay same-origin.
      proxy: {
        '/api': { target: api, changeOrigin: false },
        '/socket.io': { target: api, ws: true, changeOrigin: false },
      },
    },
    build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 900 },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['src/test/setup.ts'],
      css: false,
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
