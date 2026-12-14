import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Dev proxy target for the backend; override with API_PROXY=http://localhost:4100 if 4000 is taken.
const api = process.env.API_PROXY ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: {
      '/api': api,
      '/socket.io': { target: api, ws: true },
    },
  },
  build: {
    // three-globe bundles three.js + h3; it is lazy-loaded only on globe views.
    chunkSizeWarningLimit: 2200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/three|@react-three/.test(id)) return 'three';
          if (/recharts|d3-/.test(id)) return 'charts';
        },
      },
    },
  },
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
});
