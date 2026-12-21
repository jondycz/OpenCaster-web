import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const ROOT = import.meta.dirname;

/** `npm run dev` / `preview` with MEDIA_DIR=<folder>: serve it like the Docker image's nginx does. */
function mediaServer() {
  const dir = process.env.MEDIA_DIR && path.resolve(process.env.MEDIA_DIR);
  const types = { '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json' };
  const middleware = async (req, res, next) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/media/')) return next();
    const file = dir && path.join(dir, decodeURIComponent(url.pathname.slice('/media/'.length)));
    if (!file || file !== dir && !file.startsWith(dir.replace(/[\\/]$/, '') + path.sep)) { res.statusCode = 404; return res.end(); }
    try {
      const info = await stat(file);
      if (info.isDirectory()) {
        const list = await Promise.all((await readdir(file)).filter((name) => !name.startsWith('.')).map(async (name) => {
          const s = await stat(path.join(file, name));
          return { name, type: s.isDirectory() ? 'directory' : 'file', mtime: s.mtime.toUTCString(), ...(s.isFile() && { size: s.size }) };
        }));
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify(list));
      }
      res.setHeader('content-type', types[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('accept-ranges', 'bytes');
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      const start = range ? +range[1] : 0, end = range?.[2] ? Math.min(+range[2], info.size - 1) : info.size - 1;
      if (range) { res.statusCode = 206; res.setHeader('content-range', `bytes ${start}-${end}/${info.size}`); }
      res.setHeader('content-length', end - start + 1);
      createReadStream(file, { start, end }).pipe(res);
    } catch { res.statusCode = 404; res.end(); }
  };
  return {
    name: 'opencaster-media',
    configureServer: (s) => { s.middlewares.use(middleware); },
    configurePreviewServer: (s) => { s.middlewares.use(middleware); },
  };
}

/** Writes dist/sw.js with every built file and its hash, so the installed app works offline
 *  and an update downloads only what changed. */
function serviceWorker() {
  let out;
  return {
    name: 'opencaster-sw',
    apply: 'build',
    configResolved: (c) => { out = path.resolve(c.root, c.build.outDir); },
    async closeBundle() {
      const files = {};
      const walk = async (dir) => {
        for (const e of await readdir(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) { await walk(full); continue; }
          const name = path.relative(out, full).split(path.sep).join('/');
          if (name !== 'sw.js') files[name] = createHash('sha256').update(await readFile(full)).digest('hex').slice(0, 16);
        }
      };
      await walk(out);
      const source = await readFile(path.join(ROOT, 'src/sw.js'), 'utf8');
      await writeFile(path.join(out, 'sw.js'), source.replace('__FILES__', JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [svelte(), mediaServer(), serviceWorker()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
  server: { watch: { ignored: ['**/OpenCaster/**', '**/media/**'] } },
});
