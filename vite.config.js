import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative asset paths, required inside the native WebView and on any Hub sub-path
  server: { host: true, port: 5173 },
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    target: ['es2020', 'safari15', 'chrome90'],
    assetsInlineLimit: 0,
  },
});
