import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages project site lives at /<repo>/. Override with VITE_BASE=/ for a
// custom domain or root hosting.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/playzo/',
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
