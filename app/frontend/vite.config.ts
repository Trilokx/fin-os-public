import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const api = process.env.FINOS_API ?? 'http://127.0.0.1:8080';

export default defineConfig({
  // Tijdens de overgang staat de nieuwe app onder /nieuw/ (VITE_BASE=/nieuw/); daarna op /.
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { '/api': api } },
  preview: { port: 4173, proxy: { '/api': api } },
  build: {
    target: 'es2022',
    sourcemap: false,
    // ECharts (ruim 500 kB) laadt pas als een grafiek getoond wordt; dat is bewust zo.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Bibliotheken in eigen bestanden: ze veranderen zelden, dus de browser houdt ze in de cache
        // terwijl onze eigen code vaak wisselt.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'tanstack', test: /node_modules[\\/]@tanstack[\\/]/ },
            { name: 'zod', test: /node_modules[\\/]zod[\\/]/ },
            {
              name: 'radix',
              test: /node_modules[\\/](radix-ui|@radix-ui|cmdk|@floating-ui|aria-hidden|react-remove-scroll[\w-]*|react-style-singleton|use-callback-ref|use-sidecar|get-nonce|tslib)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
