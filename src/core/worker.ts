// The core runs here, off the page's thread, so matching a cast never stalls the interface.
// Web Bluetooth only exists on the page, so Python's Bluetooth calls are forwarded to it.
import type { PyodideInterface } from 'pyodide';
import { boot, type CoreHost, type MediaIndex, type Transport } from './boot';

export type ToWorker =
  | { type: 'init'; base: string; media: MediaIndex | null }
  | { type: 'call'; id: number; name: string; args: unknown[] }
  | { type: 'media'; id: number; media: MediaIndex | null }
  | { type: 'flush'; id: number }
  | { type: 'ble-result'; id: number; value?: Uint8Array; error?: string }
  | { type: 'ble-notify'; device: string; uuid: string; data: Uint8Array }
  | { type: 'ble-disconnected'; device: string };

export type FromWorker =
  | { type: 'progress'; text: string }
  | { type: 'ready'; hello: any; core: { version: string; icons: string[] } }
  | { type: 'failed'; error: string }
  | { type: 'event'; name: string; args: any[] }
  | { type: 'result'; id: number; value?: any; error?: string }
  | { type: 'ble'; id: number; op: string; args: unknown[] };

const send = (m: FromWorker) => postMessage(m);
const message = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  return text.includes('Traceback') ? text.trim().split('\n').at(-1)!.replace(/^[\w.]+: /, '') : text;
};

let host: CoreHost | null = null;
let py: PyodideInterface;

// ── Bluetooth, forwarded to the page ─────────────────────────────────────────
let bleId = 0;
const bleCalls = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
const ble = (op: string) => (...args: unknown[]) => new Promise<any>((resolve, reject) => {
  bleCalls.set(++bleId, { resolve, reject });
  send({ type: 'ble', id: bleId, op, args });
});
const transport: Transport = {
  connect: ble('connect'), disconnect: ble('disconnect'), write: ble('write'),
  read: ble('read'), startNotify: ble('startNotify'), stopNotify: ble('stopNotify'),
};

// ── saved state: /data lives in IndexedDB ────────────────────────────────────
let syncing = Promise.resolve();
let syncTimer: ReturnType<typeof setTimeout> | undefined;
const syncfs = (populate: boolean) => new Promise<void>((resolve, reject) =>
  py.FS.syncfs(populate, (e: unknown) => (e ? reject(e) : resolve())));
/** Write changed files back; one run at a time, unchanged files cost nothing. */
const flush = () => {
  clearTimeout(syncTimer);
  syncTimer = undefined;
  const run = syncing.then(() => syncfs(false));
  syncing = run.catch((e) => console.error('saving failed', e));
  return run;
};
const saveSoon = () => { syncTimer ??= setTimeout(() => { flush().catch(() => {}); }, 300); };
const FREQUENT = new Set(['trail', 'imu', 'aim', 'pads', 'flicker', 'calibration', 'log']);   // never change saved state

async function init(base: string, media: MediaIndex | null) {
  const at = (p: string) => new URL(p, base).href;
  const get = async (p: string) => {
    const res = await fetch(at(p));
    if (!res.ok) throw new Error(`${p}: HTTP ${res.status}`);
    return res;
  };
  send({ type: 'progress', text: 'Waking the Python runtime…' });
  const [core, info, { loadPyodide }] = await Promise.all([
    get('core/core.zip').then((r) => r.arrayBuffer()), get('core/core.json').then((r) => r.json()),
    import(/* @vite-ignore */ at('pyodide/pyodide.mjs')),
  ]);
  py = await loadPyodide({ indexURL: at('pyodide/') });
  send({ type: 'progress', text: 'Loading the spell matcher…' });
  await py.loadPackage(info.packages, { messageCallback: () => {} });
  send({ type: 'progress', text: 'Opening the spellbook…' });
  py.FS.mkdirTree('/data');
  py.FS.mount((py.FS as any).filesystems.IDBFS, {}, '/data');
  await syncfs(true);
  host = await boot(py, core, media, transport, (name, args) => {
    send({ type: 'event', name, args: JSON.parse(args) });
    if (!FREQUENT.has(name)) saveSoon();
  });
  send({ type: 'ready', hello: host.hello, core: info });
}

onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
  switch (m.type) {
    case 'init':
      try { await init(m.base, m.media); } catch (e) { console.error(e); send({ type: 'failed', error: message(e) }); }
      break;
    case 'call':
      try {
        send({ type: 'result', id: m.id, value: host!.call(m.name, m.args) });
        saveSoon();
      } catch (e) { console.error(e); send({ type: 'result', id: m.id, error: message(e) }); }
      break;
    case 'media':
      try { host!.setMedia(m.media); send({ type: 'result', id: m.id }); }
      catch (e) { console.error(e); send({ type: 'result', id: m.id, error: message(e) }); }
      break;
    case 'flush':
      try { await flush(); send({ type: 'result', id: m.id }); }
      catch (e) { send({ type: 'result', id: m.id, error: message(e) }); }
      break;
    case 'ble-result': {
      const call = bleCalls.get(m.id);
      bleCalls.delete(m.id);
      if (m.error !== undefined) call?.reject(new Error(m.error)); else call?.resolve(m.value);
      break;
    }
    case 'ble-notify': host?.notified(m.device, m.uuid, m.data); break;
    case 'ble-disconnected': host?.disconnected(m.device); break;
  }
};
