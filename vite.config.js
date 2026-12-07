import { defineConfig } from 'vite';

const base = process.env.VITE_BASE_PATH ||
  (process.env.GITHUB_PAGES === 'true' ? '/cadastro-individuos-app/' : './');

export default defineConfig({
  base,
  build: { manifest: 'build-manifest.json' }
});
