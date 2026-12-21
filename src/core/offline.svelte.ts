// A copy of the server's media folder kept in this browser. The installed app downloads it by
// itself; in a browser tab it takes a button.
export interface ServerFile { url: string; size: number; version: string }

const CACHE = 'opencaster-media-files';
const CHOICE = 'opencaster.offline_media';                // 'on' or 'off' once the user has chosen
const PARALLEL = 3;
const key = (f: ServerFile) => new URL(`${f.url}?v=${encodeURIComponent(f.version)}`, document.baseURI).href;

const app = matchMedia('(display-mode: standalone)');
const connection = (navigator as { connection?: EventTarget & { saveData?: boolean; type?: string } }).connection;
const metered = () => !!connection?.saveData || connection?.type === 'cellular';

class OfflineMedia {
  readonly supported = 'caches' in globalThis;            // only on localhost and https
  total = $state(0);
  have = $state(0);
  busy = $state(false);
  waiting = $state(false);                                // for a connection that isn't metered
  problem = $state('');
  complete = $derived(this.total > 0 && this.have >= this.total);
  ondone: () => void = () => {};
  private files: ServerFile[] = [];
  private stored = new Set<string>();
  private stop: AbortController | null = null;

  /** Compare the copy with what the server has now, dropping files that changed or are gone. */
  async open(files: ServerFile[]) {
    if (!this.supported) return;
    this.files = files;
    this.total = files.reduce((sum, f) => sum + f.size, 0);
    const cache = await caches.open(CACHE), current = new Set(files.map(key));
    for (const { url } of await cache.keys()) {
      if (current.has(url)) this.stored.add(url); else await cache.delete(url);
    }
    this.count();
  }

  async read(file: ServerFile): Promise<Blob | null> {
    if (!this.stored.has(key(file))) return null;
    return (await (await caches.open(CACHE)).match(key(file)))?.blob() ?? null;
  }

  /** Download without being asked: in the installed app, or where the user started it before. */
  start() {
    if (!this.supported || !this.files.length) return;
    const auto = () => {
      const choice = localStorage.getItem(CHOICE);
      if (this.busy || this.complete || choice === 'off' || (choice !== 'on' && !app.matches)) return;
      this.waiting = metered();
      if (!this.waiting && navigator.onLine) void this.run();
    };
    app.addEventListener('change', auto);                 // installing moves the open tab into the app
    connection?.addEventListener('change', auto);
    addEventListener('online', auto);
    auto();
  }

  download() {
    localStorage.setItem(CHOICE, 'on');
    void this.run();
  }

  cancel() {
    localStorage.setItem(CHOICE, 'off');
    this.stop?.abort();
  }

  async remove() {
    this.cancel();
    this.waiting = false;
    this.stored.clear();
    this.count();
    await caches.delete(CACHE);
  }

  private count() {
    this.have = this.files.reduce((sum, f) => sum + (this.stored.has(key(f)) ? f.size : 0), 0);
  }

  private async run() {
    if (this.busy) return;
    this.busy = true;
    this.waiting = false;
    this.problem = '';
    const stop = this.stop = new AbortController();
    try {
      await navigator.storage.persist?.();
      const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
      if (quota - usage < this.total - this.have) throw new DOMException('', 'QuotaExceededError');
      const cache = await caches.open(CACHE);
      const queue = this.files.filter((f) => !this.stored.has(key(f)));
      await Promise.all(Array.from({ length: PARALLEL }, async () => {
        for (let f = queue.shift(); f && !stop.signal.aborted; f = queue.shift()) {
          const res = await fetch(f.url, { signal: stop.signal, cache: 'no-store' });
          if (!res.ok) throw new Error(`the server answered ${res.status} for ${f.url}`);
          await cache.put(key(f), res);
          if (stop.signal.aborted) return;
          this.stored.add(key(f));
          this.have += f.size;
        }
      }));
      if (this.complete) this.ondone();
    } catch (e) {
      if (!stop.signal.aborted) {
        console.warn('media download stopped', e);
        const full = e instanceof DOMException && e.name === 'QuotaExceededError';
        this.problem = full ? "There isn't enough free space for this browser to keep them."
          : e instanceof TypeError ? "The download stopped because the server can't be reached."
          : `The download stopped: ${e instanceof Error ? e.message : e}`;
        stop.abort();
      }
    } finally { this.busy = false; }
  }
}
export const offline = new OfflineMedia();
