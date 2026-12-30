import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
export default defineConfig({ base: './', define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) }, build: { rollupOptions: { input: { main: 'index.html', net: 'net.html', buy: 'buy.html' } }, target: 'es2022', chunkSizeWarningLimit: 1500 }, server: { proxy: { '/api/ws': { target: 'http://localhost:8787', ws: true }, '/api/say': 'http://localhost:8787' } } });
