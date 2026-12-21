// The media folder: the one that comes with the core or, in its place, the server's mounted folder or
// a zip the user opens. The zip stays in this browser (private file storage); nothing is uploaded.
import { BlobReader, BlobWriter, TextWriter, ZipReader, configure, type FileEntry } from '@zip.js/zip.js';
import type { MediaIndex } from './boot';
import { offline } from './offline.svelte';

configure({ useWebWorkers: false });

export interface MediaSource {
  kind: 'server' | 'zip' | 'none';
  index: MediaIndex | null;
  /** A URL for a file of the index; null if it can't be read. */
  url(path: string): Promise<string | null>;
}

const NONE: MediaSource = { kind: 'none', index: null, url: async () => null };
const STORED = 'media.zip';
const MIME: Record<string, string> = { mp3: 'audio/mpeg', mp4: 'video/mp4', json: 'application/json' };
const usable = (path: string) => !/(^|\/)(\.|__MACOSX)/.test(path);
const isMedia = (path: string) => /\.(mp3|mp4)$/i.test(path);
const depth = (p: string) => p.split('/').length;

/** The core wants spellbook.json at the top of the folder: find where the folder really starts. */
function rootOf(files: string[]): string {
  const book = files.filter((f) => /(^|\/)spellbook\.json$/i.test(f)).sort((a, b) => depth(a) - depth(b))[0];
  return book ? book.slice(0, -'spellbook.json'.length) : '';
}

function relative(files: string[], root: string) {
  return files.filter((f) => f.startsWith(root)).map((f) => f.slice(root.length));
}

// ── mounted on the server ────────────────────────────────────────────────────

interface Listed { path: string; size: number; version: string }

/** List the media folder through nginx's JSON directory index (the dev server speaks it too). */
async function listServer(dir = ''): Promise<Listed[] | null> {
  const res = await fetch(`media/${encodePath(dir)}`, { headers: { accept: 'application/json' } });
  if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
  const entries: { name: string; type: string; size?: number; mtime?: string }[] = await res.json();
  const nested = await Promise.all(entries.map(async (e) =>
    e.type === 'directory' ? (await listServer(`${dir}${e.name}/`)) ?? []
      : [{ path: dir + e.name, size: e.size ?? 0, version: `${e.size} ${e.mtime}` }]));
  return nested.flat();
}

const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

async function serverMedia(): Promise<MediaSource | null> {
  let listed: Listed[] | null;
  try { listed = await listServer(); } catch { return null; }
  const files = (listed ?? []).filter((f) => usable(f.path));
  if (!files.length) {
    if (listed) await offline.open([]);                      // no longer mounted: free the space
    return null;
  }
  const root = rootOf(files.map((f) => f.path));
  const url = (path: string) => `media/${encodePath(root + path)}`;
  const inside = relative(files.map((f) => f.path), root);
  const spellbook = inside.includes('spellbook.json')
    ? await fetch(url('spellbook.json')).then((r) => (r.ok ? r.text() : null)).catch(() => null) : null;
  const media = new Map(files.filter((f) => f.path.startsWith(root) && isMedia(f.path))
    .map((f) => [f.path.slice(root.length), { url: url(f.path.slice(root.length)), size: f.size, version: f.version }]));
  await offline.open([...media.values()]).catch((e) => console.warn('offline media unavailable', e));
  const kept = blobUrls(async (path) => { const f = media.get(path); return f ? offline.read(f) : null; });
  return { kind: 'server', index: { files: inside, spellbook }, url: async (path) => (await kept(path)) ?? url(path) };
}

/** URLs for files read from this browser's storage. Only the most recently used ones stay in memory. */
function blobUrls(read: (path: string) => Promise<Blob | null>) {
  const urls = new Map<string, Promise<string | null>>();
  return async (path: string): Promise<string | null> => {
    let url = urls.get(path);
    urls.delete(path);
    url ??= read(path).then((blob) => blob && URL.createObjectURL(blob))
      .catch((e) => { console.warn(`cannot read ${path}`, e); return null; });
    urls.set(path, url);
    if (urls.size > 40) {
      const [oldest, old] = urls.entries().next().value!;
      urls.delete(oldest);
      void old.then((u) => u && URL.revokeObjectURL(u));
    }
    const found = await url;
    if (!found && urls.get(path) === url) urls.delete(path);
    return found;
  };
}

// ── a zip opened in this browser ─────────────────────────────────────────────

async function openZip(blob: Blob): Promise<MediaSource> {
  const entries = new Map<string, FileEntry>();
  for (const e of await new ZipReader(new BlobReader(blob)).getEntries()) {
    if (!e.directory && usable(e.filename)) entries.set(e.filename, e);
  }
  const names = [...entries.keys()];
  if (!names.some((n) => isMedia(n) || /(^|\/)spellbook\.json$/i.test(n))) {
    throw new Error('This zip has no spell sounds, videos or spellbook.json in it');
  }
  const root = rootOf(names);
  const book = entries.get(`${root}spellbook.json`);
  return {
    kind: 'zip',
    index: { files: relative(names, root), spellbook: book ? await book.getData(new TextWriter()) : null },
    url: blobUrls(async (path) => {
      const type = MIME[path.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream';
      return (await entries.get(root + path)?.getData(new BlobWriter(type))) ?? null;
    }),
  };
}

export async function loadMedia(): Promise<MediaSource> {
  const server = await serverMedia();
  if (server) return server;
  try {
    const dir = await navigator.storage.getDirectory();
    return await openZip(await (await dir.getFileHandle(STORED)).getFile());
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) console.warn('stored media unavailable', e);
    return NONE;
  }
}

/** Use a zip the user picked. `kept` is false if it only lasts until the page closes. */
export async function installZip(file: File, progress: (fraction: number) => void):
  Promise<{ source: MediaSource; kept: boolean }> {
  const picked = await openZip(file);                         // reject a wrong file before copying it
  try {
    await navigator.storage.persist?.();
    const dir = await navigator.storage.getDirectory();
    const out = await (await dir.getFileHandle(STORED, { create: true })).createWritable();
    let done = 0;
    await file.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, c) { done += chunk.byteLength; progress(done / file.size); c.enqueue(chunk); },
    })).pipeTo(out);
    return { source: await openZip(await (await dir.getFileHandle(STORED)).getFile()), kept: true };
  } catch (e) {
    console.warn('cannot keep the media zip', e);
    await removeZip();
    return { source: picked, kept: false };
  }
}

export async function removeZip(): Promise<MediaSource> {
  try { await (await navigator.storage.getDirectory()).removeEntry(STORED); } catch { /* wasn't stored */ }
  return NONE;
}
