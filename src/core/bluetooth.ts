// The page's half of the Bluetooth link: the browser's device chooser, GATT connections and
// notifications. All protocol knowledge stays in the Python core.

export interface BleConfig { service: string; battery: string; prefixes: string[] }
export interface BleEvents {
  seen(id: string, name: string, advertisement: boolean): void;
  notify(id: string, uuid: string, data: Uint8Array): void;
  disconnected(id: string): void;
  log(text: string): void;
}
export type BleSupport = 'ok' | 'insecure' | 'unsupported';

export const bleSupport = (): BleSupport =>
  !window.isSecureContext ? 'insecure' : 'bluetooth' in navigator ? 'ok' : 'unsupported';

const BATTERY_SERVICE = 0x180f;
const STUCK_MS = 8000;          // an operation this slow means the link is dead
/** Unconfirmed writes pile up on a slow link, so after this many one is confirmed. */
const UNCONFIRMED_MAX = 3;
const SLOW_MS = 250, QUIET_MS = 1500;      // worth a line in the log

interface Link {
  device: BluetoothDevice;
  chars: Map<string, BluetoothRemoteGATTCharacteristic>;
  listening: Set<string>;
  queue: Promise<unknown>;
  session: number;              // counts connections, so leftovers of an old one can't touch the new
  watching: AbortController | null;
  advertised: number;
  unconfirmed: number;          // writes since the last one the wand confirmed
  heard: number;                // when the last notification arrived
}

export class Bluetooth {
  private links = new Map<string, Link>();
  private config!: BleConfig;
  private events: BleEvents;

  constructor(events: BleEvents) { this.events = events; }

  /** Start watching for devices the browser remembers (where it supports that). */
  async start(config: BleConfig) {
    this.config = config;
    if (bleSupport() !== 'ok' || !navigator.bluetooth.getDevices) return;
    try {
      for (const device of await navigator.bluetooth.getDevices()) {
        if (!config.prefixes.some((p) => device.name?.startsWith(p))) continue;
        this.remember(device);
        if (!(await this.watch(device))) this.events.seen(device.id, device.name!, false);
      }
    } catch (e) { console.debug('remembered devices unavailable', e); }
  }

  /** Open the browser's chooser. Needs a click; returns null when it's dismissed. */
  async pick(kind: 'wand' | 'box'): Promise<BluetoothDevice | null> {
    let device: BluetoothDevice;
    try {
      device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: this.config.prefixes[kind === 'wand' ? 0 : 1] }],
        optionalServices: [this.config.service, BATTERY_SERVICE],
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotFoundError' && /cancel/i.test(e.message)) return null;
      throw e;
    }
    this.remember(device);
    return device;
  }

  private remember(device: BluetoothDevice) {
    const known = this.links.get(device.id);
    if (known?.device === device) return;
    this.links.set(device.id, { device, chars: new Map(), listening: new Set(), queue: Promise.resolve(),
      session: 0, watching: null, advertised: 0, unconfirmed: 0, heard: 0 });
    device.addEventListener('advertisementreceived', () => {
      const link = this.links.get(device.id);
      if (!link || performance.now() - link.advertised < 1500) return;      // they advertise many times a second
      link.advertised = performance.now();
      this.events.seen(device.id, device.name ?? '', true);
    });
    device.addEventListener('gattserverdisconnected', () => {
      const link = this.links.get(device.id);
      if (link?.device !== device) return;
      link.chars.clear();
      link.listening.clear();
      link.session++;
      this.events.log(`${device.name}: link closed`);
      this.events.disconnected(device.id);
      void this.watch(device);
    });
  }

  /** Listen for a device that isn't connected. */
  private async watch(device: BluetoothDevice): Promise<boolean> {
    const link = this.links.get(device.id);
    if (!device.watchAdvertisements || !link || link.watching) return false;
    const abort = link.watching = new AbortController();
    try { await device.watchAdvertisements({ signal: abort.signal }); return true; }
    catch { if (link.watching === abort) link.watching = null; return false; }
  }
  private unwatch(link: Link) { link.watching?.abort(); link.watching = null; }

  private link(id: string): Link {
    const link = this.links.get(id);
    if (!link) throw new Error('unknown device');
    return link;
  }

  /** GATT allows one operation at a time per device. One that gets stuck would hold up all the
   *  others, so then the link is closed; the core connects again. */
  private queued<T>(id: string, what: string, op: (link: Link) => Promise<T>): Promise<T> {
    const link = this.link(id), session = link.session, name = link.device.name;
    const run = link.queue.then(async () => {
      if (link.session !== session) throw new Error('link closed');
      const from = performance.now();
      const stuck = setTimeout(() => {
        if (link.session !== session) return;
        this.events.log(`${name}: ${what} got stuck, closing the link`);
        link.device.gatt?.disconnect();
      }, STUCK_MS);
      try { return await op(link); }
      catch (e) { this.events.log(`${name}: ${what} failed: ${e instanceof Error ? e.message : e}`); throw e; }
      finally {
        clearTimeout(stuck);
        const ms = performance.now() - from;
        if (ms > SLOW_MS) this.events.log(`${name}: ${what} took ${Math.round(ms)} ms`);
      }
    });
    link.queue = run.catch(() => {});
    return run;
  }

  private char(link: Link, uuid: string) {
    const c = link.chars.get(uuid);
    if (!c) throw new Error(`no characteristic ${uuid}`);
    return c;
  }

  // ── operations called by the Python core ────────────────────────────────────

  async connect(id: string) {
    const link = this.link(id);
    link.queue = Promise.resolve();
    link.session++;
    link.heard = link.unconfirmed = 0;
    this.unwatch(link);
    const gatt = link.device.gatt!, from = performance.now(), name = link.device.name;
    const step = (text: string) => this.events.log(`${name}: ${text} after ${Math.round(performance.now() - from)} ms`);
    try { await gatt.connect(); } catch (e) { step(`connecting failed (${e instanceof Error ? e.message : e})`); void this.watch(link.device); throw e; }
    step('connected');
    link.chars.clear();
    link.listening.clear();
    for (const service of [this.config.service, BATTERY_SERVICE]) {
      try {
        for (const c of await (await gatt.getPrimaryService(service)).getCharacteristics()) link.chars.set(c.uuid, c);
      } catch (e) {
        if (service === this.config.service) throw e;     // the battery level is optional
      }
    }
    step('services found');
  }

  async disconnect(id: string) {
    this.links.get(id)?.device.gatt?.disconnect();        // also aborts a pending connect
  }

  write(id: string, uuid: string, data: Uint8Array<ArrayBuffer>, response: boolean) {
    return this.queued(id, `write ${data[0]?.toString(16)}`, async (link) => {
      const c = this.char(link, uuid);
      if (response || c.properties.write && link.unconfirmed >= UNCONFIRMED_MAX) {
        await c.writeValueWithResponse(data);
        link.unconfirmed = 0;
      } else {
        await c.writeValueWithoutResponse(data);
        link.unconfirmed++;
      }
    });
  }

  read(id: string, uuid: string) {
    return this.queued(id, 'read', async (link) => {
      const v = await this.char(link, uuid).readValue();
      return new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
    });
  }

  startNotify(id: string, uuid: string) {
    return this.queued(id, 'subscribe', async (link) => {
      const c = this.char(link, uuid);
      if (!link.listening.has(uuid)) {
        link.listening.add(uuid);
        c.addEventListener('characteristicvaluechanged', () => {
          const v = c.value!, now = performance.now();
          if (link.heard && now - link.heard > QUIET_MS) this.events.log(`${link.device.name}: silent for ${Math.round(now - link.heard)} ms`);
          link.heard = now;
          this.events.notify(id, uuid, new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
        });
      }
      await c.startNotifications();
    });
  }

  stopNotify(id: string, uuid: string) {
    return this.queued(id, 'unsubscribe', async (link) => { await this.char(link, uuid).stopNotifications(); });
  }
}
