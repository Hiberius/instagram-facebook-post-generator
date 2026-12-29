import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Absolute, so the first start works from any folder.
  root: fileURLToPath(new URL('./web', import.meta.url)),
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, assetsInlineLimit: 0 },
  server: {
    host: '127.0.0.1',
    port: 4321,
    fs: { allow: ['..'] },
    // The API accepts only requests for its own address, so the proxy presents itself as the API.
    proxy: { '/api': { target: 'http://127.0.0.1:4320', changeOrigin: true, headers: { origin: 'http://127.0.0.1:4320' } } },
  },
});
