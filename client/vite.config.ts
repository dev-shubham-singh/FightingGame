import { defineConfig } from 'vite';

// Relative base so the build works under any GitHub Pages path.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
  server: { host: true },
});
