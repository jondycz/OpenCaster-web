// Talks to the core's worker: commands with results, events, and the Bluetooth calls it makes.
import type { MediaIndex } from './boot';
import type { Bluetooth } from './bluetooth';
import type { Hello } from './types';
import type { FromWorker, ToWorker } from './worker';

export class CoreClient {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private nextId = 0;
  private waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

  constructor(
    private ble: Bluetooth,
    private on: { progress(text: string): void; event(name: string, args: any[]): void },
  ) {}

  start(media: MediaIndex | null): Promise<{ hello: Hello; version: string; icons: string[] }> {
    return new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'the core could not start'));
      this.worker.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
        switch (m.type) {
          case 'progress': this.on.progress(m.text); break;
          case 'ready': resolve({ hello: m.hello, version: m.core.version, icons: m.core.icons }); break;
          case 'failed': reject(new Error(m.error)); break;
          case 'event': this.on.event(m.name, m.args); break;
          case 'result': {
            const w = this.waiting.get(m.id);
            this.waiting.delete(m.id);
            if (m.error !== undefined) w?.reject(new Error(m.error)); else w?.resolve(m.value);
            break;
          }
          case 'ble': void this.bluetooth(m.id, m.op, m.args); break;
        }
      };
      this.post({ type: 'init', base: document.baseURI, media });
    });
  }

  private async bluetooth(id: number, op: string, args: any[]) {
    try {
      const value = await (this.ble as any)[op](...args);
      this.post({ type: 'ble-result', id, value: value instanceof Uint8Array ? value : undefined });
    } catch (e) {
      this.post({ type: 'ble-result', id, error: e instanceof Error ? e.message : String(e) });
    }
  }

  post(m: ToWorker) { this.worker.postMessage(m); }

  private request<T>(m: (id: number) => ToWorker): Promise<T> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.post(m(id)); });
  }

  /** Any public method of the core, or a host command (see python/webhost.py). */
  call<T = any>(name: string, ...args: unknown[]): Promise<T> {
    return this.request((id) => ({ type: 'call', id, name, args }));
  }
  setMedia(media: MediaIndex | null) { return this.request<void>((id) => ({ type: 'media', id, media })); }
  /** Resolves once everything is saved. */
  flush() { return this.request<void>((id) => ({ type: 'flush', id })); }
}
