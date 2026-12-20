// The media folder: the one that comes with the core or, in its place, the server's mounted folder or
// a zip the user opens. The zip stays in this browser (private file storage); nothing is uploaded.
import { BlobReader, BlobWriter, TextWriter, ZipReader, configure, type FileEntry } from '@zip.js/zip.js';
import type { MediaIndex } from './boot';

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

/** List the media folder through nginx's JSON directory index (the dev server speaks it too). */
async function listServer(dir = ''): Promise<string[] | null> {
  const res = await fetch(`media/${encodePath(dir)}`, { headers: { accept: 'application/json' } });
  if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
  const entries: { name: string; type: string }[] = await res.json();
  const nested = await Promise.all(entries.map(async (e) =>
    e.type === 'directory' ? (await listServer(`${dir}${e.name}/`)) ?? [] : [dir + e.name]));
  return nested.flat();
}

const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

async function serverMedia(): Promise<MediaSource | null> {
  let files: string[];
  try { files = ((await listServer()) ?? []).filter(usable); } catch { return null; }
  if (!files.length) return null;                            // nothing mounted
  const root = rootOf(files);
  const url = (path: string) => `media/${encodePath(root + path)}`;
  const inside = relative(files, root);
  const spellbook = inside.includes('spellbook.json')
    ? await fetch(url('spellbook.json')).then((r) => (r.ok ? r.text() : null)).catch(() => null) : null;
  return { kind: 'server', index: { files: inside, spellbook }, url: async (path) => url(path) };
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
  const urls = new Map<string, Promise<string | null>>();     // unpacked files, most recently used last
  return {
    kind: 'zip',
    index: { files: relative(names, root), spellbook: book ? await book.getData(new TextWriter()) : null },
    url(path) {
      let url = urls.get(path);
      urls.delete(path);
      url ??= (async () => {
        const entry = entries.get(root + path);
        if (!entry) return null;
        const type = MIME[path.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream';
        return URL.createObjectURL(await entry.getData(new BlobWriter(type)));
      })().catch((e) => { console.warn(`cannot read ${path} from the zip`, e); urls.delete(path); return null; });
      urls.set(path, url);
      if (urls.size > 40) {
        const [oldest, old] = urls.entries().next().value!;
        urls.delete(oldest);
        void old.then((u) => u && URL.revokeObjectURL(u));
      }
      return url;
    },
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
