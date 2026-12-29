import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function pwaPrecachePlugin(): Plugin {
  return {
    name: 'riftfield-pwa-precache',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve('dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const collectFiles = (dir: string, relBase = ''): string[] => {
        if (!fs.existsSync(dir)) return [];
        const out: string[] = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            out.push(...collectFiles(full, rel));
          } else if (entry.name !== 'sw.js') {
            out.push(`./${rel}`);
          }
        }
        return out;
      };

      const urls = Array.from(new Set(['./', ...collectFiles(distDir)]));
      const version = new Date().toISOString().replace(/[:.]/g, '-');
      let sw = fs.readFileSync(swPath, 'utf-8');
      sw = sw.replace(
        "const CACHE_VERSION = 'dev';",
        `const CACHE_VERSION = '${version}';`
      );
      sw = sw.replace(
        "const PRECACHE_URLS = ['./', './index.html', './manifest.webmanifest'];",
        `const PRECACHE_URLS = ${JSON.stringify(urls, null, 2)};`
      );
      fs.writeFileSync(swPath, sw, 'utf-8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), pwaPrecachePlugin()],
});
