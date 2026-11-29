import { defineConfig } from 'vite';
export default defineConfig({ base: process.env.GITHUB_PAGES === 'true' ? '/cadastro-individuos-app/' : './', build: { manifest: 'build-manifest.json' } });
