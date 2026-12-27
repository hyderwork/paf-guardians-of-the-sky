import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, server: { proxy: { '/api/ws': { target: 'http://localhost:8787', ws: true } } } });
