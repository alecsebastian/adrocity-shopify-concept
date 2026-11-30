import { defineConfig } from 'astro/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Dev-only routes (e.g. /dev/render used to bake product stills) are stripped from the build.
const stripDev = {
  name: 'strip-dev-routes',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const p = path.join(fileURLToPath(dir), 'dev');
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    },
  },
};

export default defineConfig({
  site: 'https://ironbow-concept.vercel.app',
  output: 'static',
  trailingSlash: 'ignore',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  integrations: [stripDev],
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 2048 },
  },
});
