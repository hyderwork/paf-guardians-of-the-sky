import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { rollupOptions: { input: { main: 'index.html', net: 'net.html' } }, target: 'es2022', chunkSizeWarningLimit: 1500 }, server: { proxy: { '/api/ws': { target: 'http://localhost:8787', ws: true }, '/api/say': 'http://localhost:8787' } } });
