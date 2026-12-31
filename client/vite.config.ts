import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Writes the list of built files into the service worker for offline play. */
function offlineCache(): Plugin {
  let out = '';
  return {
    name: 'offline-cache',
    apply: 'build',
    configResolved(c) {
      out = join(c.root, c.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile() && d.name !== 'sw.js')
        .map((d) => relative(out, join(d.parentPath, d.name)).replaceAll('\\', '/'))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const sw = join(out, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8')
        .replace("['__FILES__']", JSON.stringify(files.map((f) => `./${f}`)))
        .replace('__VERSION__', hash.digest('hex').slice(0, 10)));
    },
  };
}

// Relative base so the build works under any GitHub Pages path.
export default defineConfig({
  base: './',
  plugins: [offlineCache()],
  build: { target: 'es2022', chunkSizeWarningLimit: 4500 },
  server: { host: true },
});
