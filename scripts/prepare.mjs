// Prepares everything the browser needs to run the original Python core:
//   public/pyodide/   the Pyodide runtime plus numpy/scipy wheels (self-hosted, so the PWA works offline)
//   public/core/      core.zip: the untouched opencaster package, its spell templates and spellbook.json,
//                     and our small bridge (python/), core.json describing the version, and icons/
// From OpenCaster/media only spellbook.json is taken.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BlobWriter, TextReader, ZipWriter, configure } from '@zip.js/zip.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.resolve(process.env.OPENCASTER_ROOT ?? path.join(ROOT, 'OpenCaster'));
const OUT = path.join(ROOT, 'public');
const PACKAGES = ['numpy', 'scipy'];               // what opencaster.casting needs
const SKIP = new Set(['gui', '__pycache__']);      // gui: the PySide6 desktop interface

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function* walk(dir) {
  for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else yield full;
  }
}

function coreVersion(contentHash) {
  if (process.env.OPENCASTER_VERSION) return process.env.OPENCASTER_VERSION;
  try {
    // only when CORE is itself a checkout, not merely inside one
    if (existsSync(path.join(CORE, '.git'))) {
      return execFileSync('git', ['-C', CORE, 'log', '-1', '--format=%h (%cs)'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    }
  } catch { /* no git here, e.g. in the Docker build */ }
  return `content ${contentHash.slice(0, 10)}`;
}

async function packCore() {
  if (!existsSync(path.join(CORE, 'opencaster', 'core.py'))) {
    throw new Error(`The OpenCaster core isn't at ${CORE}.\nFetch it with:  git submodule update --init`);
  }
  const files = [];
  for await (const f of walk(path.join(CORE, 'opencaster'))) {
    if (f.endsWith('.py')) files.push([path.relative(CORE, f), f]);
  }
  for await (const f of walk(path.join(CORE, 'spells'))) {
    if (f.endsWith('.svg')) files.push([path.relative(CORE, f), f]);
  }
  const book = path.join(CORE, 'media', 'spellbook.json');
  if (!existsSync(book)) throw new Error(`${book} is missing`);
  files.push([path.relative(CORE, book), book]);
  for await (const f of walk(path.join(ROOT, 'python'))) {
    if (f.endsWith('.py')) files.push([path.join('web', path.relative(path.join(ROOT, 'python'), f)), f]);
  }
  configure({ useWebWorkers: false });
  const zip = new ZipWriter(new BlobWriter('application/zip'));
  const hash = createHash('sha256');
  for (const [name, file] of files) {
    const posix = name.split(path.sep).join('/');
    const text = await readFile(file, 'utf8');
    hash.update(posix).update('\0').update(text);
    await zip.add(posix, new TextReader(text), { lastModDate: new Date(2000, 0, 1) });
  }
  const data = Buffer.from(await (await zip.close()).arrayBuffer());
  const contentHash = hash.digest('hex');
  const dir = path.join(OUT, 'core');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'core.zip'), data);
  // the spell icons, named by the core's spell key (lower case, letters and digits only)
  const icons = [], iconDir = path.join(CORE, 'spells', 'icons');
  if (existsSync(iconDir)) {
    await mkdir(path.join(dir, 'icons'));
    for (const f of await readdir(iconDir)) {
      if (f === 'LICENSE') await copyFile(path.join(iconDir, f), path.join(dir, 'icons', f));
      if (!f.endsWith('.png')) continue;
      const key = path.parse(f).name.toLowerCase().replace(/[^a-z0-9]/g, '');
      await copyFile(path.join(iconDir, f), path.join(dir, 'icons', `${key}.png`));
      icons.push(key);
    }
  }
  const version = coreVersion(contentHash);
  await writeFile(path.join(dir, 'core.json'),
    JSON.stringify({ version, hash: contentHash, packages: PACKAGES, icons }, null, 2));
  console.log(`core      ${version}: ${files.length} files, ${(data.length / 1024).toFixed(0)} KB`);
}

async function fetchPyodide() {
  const src = path.join(ROOT, 'node_modules', 'pyodide');
  const { version } = JSON.parse(await readFile(path.join(src, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(src, 'pyodide-lock.json'), 'utf8'));
  const dir = path.join(OUT, 'pyodide');
  await mkdir(dir, { recursive: true });
  const keep = new Set(['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip',
    'pyodide-lock.json']);
  for (const f of keep) await copyFile(path.join(src, f), path.join(dir, f));

  const wanted = new Set();
  const add = (name) => {
    const pkg = lock.packages[name.toLowerCase()];
    if (!pkg) throw new Error(`Pyodide ${version} has no package ${name}`);
    if (!wanted.has(pkg)) { wanted.add(pkg); pkg.depends.forEach(add); }
  };
  PACKAGES.forEach(add);
  for (const pkg of wanted) {
    keep.add(pkg.file_name);
    const file = path.join(dir, pkg.file_name);
    if (existsSync(file) && sha256(await readFile(file)) === pkg.sha256) continue;
    const url = `https://cdn.jsdelivr.net/pyodide/v${version}/full/${pkg.file_name}`;
    console.log(`download  ${pkg.file_name}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (sha256(data) !== pkg.sha256) throw new Error(`${pkg.file_name}: checksum mismatch`);
    await writeFile(file, data);
  }
  for (const f of await readdir(dir)) if (!keep.has(f)) await rm(path.join(dir, f), { recursive: true });
  console.log(`pyodide   ${version}: ${[...wanted].map((p) => p.name).join(', ')}`);
}

await fetchPyodide();
await packCore();
