// The interface's state, kept current from core events. Rules live in the Python core.
import { playSound, stopSound } from './audio';
import { applyPrefs, buildBackup, download, readBackup } from './backup';
import { Bluetooth, bleSupport } from './bluetooth';
import { CoreClient } from './client';
import { offline } from './offline.svelte';
import { installZip, loadMedia, removeZip, type MediaSource } from './media';
import { prefs, setPref } from './prefs.svelte';
import type {
  CalState, Cast, CoreSettings, DuelSnap, EnvEvent, EnvState, Hello, LabelAsk, Match, MediaLibrary, Point, Spell,
  SpellEvent, WandInfo,
} from './types';

export type Page = 'cast' | 'spellbook' | 'duel' | 'environment';
export type Overlay = { name: string; kind: 'match' | 'guess' | 'miss' | 'preview' } | null;
export const NOT_A_SPELL = 'none';
const VIDEO_DELAY_MS = 1200;            // let the burst be seen before a video covers it
const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
let ids = 0;

/** What one wand (or the NPC) is doing. */
export class Stage {
  live = $state(false);
  trail = $state.raw<Point[]>([]);
  pads = $state(0);
  title = $state('');
  tone = $state<'plain' | 'gold' | 'good' | 'bad'>('plain');
  sub = $state('');
  overlay = $state.raw<Overlay>(null);
  castOverlay: Overlay = null;
  ask = $state.raw<LabelAsk | null>(null);
  nag = $state(false);
  burst = $state.raw<{ id: number; colors: string[] } | null>(null);
  videos = $state.raw<string[]>([]);
  timer: ReturnType<typeof setTimeout> | undefined;

  say(title: string, tone: Stage['tone'] = 'plain', sub = '') { this.title = title; this.tone = tone; this.sub = sub; }
  stopVideo() { clearTimeout(this.timer); this.videos = []; }
  playLater(paths: (string | null | undefined)[]) {
    const queue = paths.filter((p): p is string => !!p);
    if (!queue.length) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.videos = queue; }, VIDEO_DELAY_MS);
  }
  clear() { this.trail = []; this.overlay = this.castOverlay = null; this.say(''); }
}

class App {
  phase = $state<'starting' | 'ready' | 'failed' | 'elsewhere'>('starting');
  progressText = $state('Starting…');
  error = $state('');
  version = $state('');
  page = $state<Page>('cast');
  status = $state('');
  toast = $state.raw<{ id: number; text: string; bad: boolean } | null>(null);
  hello = $state.raw<Hello>(null!);
  settings = $state.raw<CoreSettings>(null!);
  spells = $state.raw<Spell[]>([]);
  media = $state.raw<MediaLibrary>(null!);
  mediaKind = $state<MediaSource['kind']>('none');
  mediaBusy = $state<number | null>(null);
  progress = $state<Record<string, number>>({});
  wands = $state<Record<string, WandInfo>>({});
  found = $state<Record<string, string>>({});
  boxes = $state<Record<string, string>>({});
  stages = $state<Record<string, Stage>>({});
  target = $state<string | null>(null);
  typical = $state(45);
  last = $state.raw<SpellEvent | null>(null);
  history = $state.raw<{ id: number; time: string; text: string; ok: boolean }[]>([]);
  scores = $state.raw<{ ranked: Match[]; target: string | null; message: string } | null>(null);
  imu = $state.raw<number[] | null>(null);
  log = $state.raw<{ id: number; time: string; text: string }[]>([]);
  duel = $state.raw<DuelSnap | null>(null);
  duelVideos = $state.raw<string[]>([]);
  duelAt = $state(0);                   // when the current racing window opened (performance.now)
  env = $state.raw<EnvState>(null!);
  envLog = $state.raw<{ id: number; time: string; spell: string; text: string; blocked: boolean }[]>([]);
  calibration = $state.raw<{ address: string; state: CalState | null } | null>(null);
  padQueue = $state<string[]>([]);             // wands whose pads are to be set up, first one now
  padSetup = $state({ step: 'tip' as 'tip' | 'grip', busy: false, problem: '' });
  private padsAsked = new Set<string>();       // not again when a wand reconnects by itself
  dialog = $state.raw<{ kind: 'settings' } | { kind: 'calibrate' } | { kind: 'wand'; address: string } | null>(null);
  readonly ble = bleSupport();
  icons = new Set<string>();            // the spells that have an original icon

  /** The environment scene subscribes here for one-shot cues. */
  envListener: ((e: EnvEvent) => void) | null = null;
  aimListener: ((right: number, up: number) => void) | null = null;

  private source!: MediaSource;
  private core!: CoreClient;
  private bluetooth!: Bluetooth;
  private byKey = $derived(new Map(this.spells.map((s) => [s.key, s])));
  private wakeLock: WakeLockSentinel | null = null;

  connected = $derived(Object.values(this.wands).filter((w) => w.connected));
  shown = $derived(Object.values(this.wands).filter((w) => w.connected || w.wanted));
  duelling = $derived(!!this.duel && ['intro', 'countdown', 'racing', 'result'].includes(this.duel.phase));
  mastered = $derived(this.spells.filter((s) => this.count(s.key) >= this.hello.mastery_casts).length);

  // ── start ─────────────────────────────────────────────────────────────────

  async start() {
    if (!(await this.claim())) { this.phase = 'elsewhere'; return; }
    this.bluetooth = new Bluetooth({
      seen: (id, name, advert) => { if (this.phase === 'ready') void this.call('device', id, name, advert, false); },
      notify: (device, uuid, data) => this.core.post({ type: 'ble-notify', device, uuid, data }),
      disconnected: (device) => this.core.post({ type: 'ble-disconnected', device }),
      log: (text) => this.note(text),
    });
    this.core = new CoreClient(this.bluetooth, {
      progress: (t) => { this.progressText = t; }, event: (n, a) => this.onEvent(n, a),
    });
    try {
      this.source = await loadMedia();
      this.mediaKind = this.source.kind;
      const { hello, version, icons } = await this.core.start(this.source.index);
      this.hello = hello;
      this.version = version;
      this.icons = new Set(icons);
      this.settings = hello.settings;
      this.progress = hello.progress;
      this.env = hello.env;
      this.setLibrary(hello.library);
      this.typical = await this.call('typical', null);
      await this.call('set_label_casts', prefs.collect_casts);
      await this.call('set_diagnostics', prefs.diagnostics);
      await this.call('set_sensitive_pads', Object.keys(prefs.pads).filter((a) => prefs.pads[a] === 'sensitive'));
      this.phase = 'ready';
      offline.ondone = () => this.say('All sounds and videos are on this device now');
      offline.start();
      await this.bluetooth.start(hello.ble);
    } catch (e) {
      console.error(e);
      this.error = e instanceof Error ? e.message : String(e);
      this.phase = 'failed';
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.keepAwake();
      else if (this.phase === 'ready') this.core.flush().catch(() => {});
    });
  }

  /** One tab at a time: two would fight over the wands and the saved progress. */
  private claim(): Promise<boolean> {
    if (!navigator.locks) return Promise.resolve(true);
    return new Promise((resolve) => {
      void navigator.locks.request('opencaster', { ifAvailable: true }, (lock) => {
        resolve(!!lock);
        return lock ? new Promise(() => {}) : undefined;      // held until the page closes
      });
    });
  }

  call<T = any>(name: string, ...args: unknown[]): Promise<T> { return this.core.call<T>(name, ...args); }
  /** A command from a button: failures are shown. */
  run(name: string, ...args: unknown[]) { this.call(name, ...args).catch((e) => this.say(e.message, true)); }
  say(text: string, bad = false) {
    const id = ++ids;
    this.toast = { id, text, bad };
    setTimeout(() => { if (this.toast?.id === id) this.toast = null; }, bad ? 8000 : 4000);
  }

  // ── lookups ───────────────────────────────────────────────────────────────

  spell(name: string | null | undefined) {
    return name ? this.byKey.get(name.toLowerCase().replace(/[^a-z0-9]/g, '')) : undefined;
  }
  count(key: string) { return this.progress[key] ?? 0; }
  label(address: string) { return this.wands[address]?.label ?? address; }
  /** Created by events only: state can't be made while the page renders. */
  stage(address: string) { return (this.stages[address] ??= new Stage()); }
  url(path: string) { return this.source.url(path); }
  sound(key: string, path: string | null | undefined) {
    if (path && prefs.sound) void playSound(key, this.url(path));
  }
  random(paths: string[]) { return paths[Math.floor(Math.random() * paths.length)]; }

  // ── actions ───────────────────────────────────────────────────────────────

  async connectWand(kind: 'wand' | 'box' = 'wand') {
    if (this.ble !== 'ok') { this.dialog = { kind: 'settings' }; return; }
    try {
      const device = await this.bluetooth.pick(kind);
      if (device) this.padsAsked.delete(await this.call('device', device.id, device.name ?? '', false, true));
    } catch (e) {
      this.say(e instanceof Error ? e.message : String(e), true);
    }
  }

  show(page: Page) {
    if (page === this.page) return;
    if (this.page === 'duel') this.leaveDuel();
    if ((this.page === 'environment') !== (page === 'environment')) {
      void this.call('open_environment', page === 'environment').then((s) => { this.env = s; });
    }
    for (const s of Object.values(this.stages)) s.stopVideo();
    this.page = page;
  }

  /** A duel can't go on out of sight: the NPC would keep casting. */
  private leaveDuel() {
    if (this.duelling) this.run('cancel_duel');
    this.duelVideos = [];
    for (const p of this.duel?.players ?? []) stopSound(p);
  }

  async practise(name: string | null) {
    this.target = name;
    for (const s of Object.values(this.stages)) if (!s.live) s.clear();
    this.run('set_target', name);
    this.typical = await this.call('typical', name);
  }

  setLabelling(on: boolean) { setPref('collect_casts', on); this.run('set_label_casts', on); }
  setDiagnostics(on: boolean) { setPref('diagnostics', on); this.run('set_diagnostics', on); }

  // setting up the pads: learn them untouched, then check that they notice the hand
  setUpPads(address: string) { if (!this.padQueue.includes(address)) this.padQueue.push(address); this.dialog = null; }
  beginPads(address: string) { this.restartPads(); this.run('pause_casting', address, true); }
  restartPads() { this.padSetup = { step: 'tip', busy: false, problem: '' }; }
  endPads() {
    const address = this.padQueue.shift();
    if (!address) return;
    this.padsAsked.add(address);
    this.run('pause_casting', address, false);
  }
  learnPads(address: string) { this.padCommand('recalibrate_pads', address); }
  checkPads(address: string) { this.padCommand('check_pads', address); }
  private padCommand(name: string, address: string) {
    this.padSetup.busy = true;
    this.padSetup.problem = '';
    this.call(name, address).catch((e) => { this.padSetup.busy = false; this.padSetup.problem = e.message; });
  }
  startCalibration(address: string) { this.dialog = null; this.calibration = { address, state: null }; }
  endCalibration(save: boolean) {
    if (this.calibration?.state) this.run('finish_calibration', this.calibration.address, save);
    this.calibration = null;
  }

  // media --------------------------------------------------------------------

  async openMediaZip(file: File) {
    this.mediaBusy = 0;
    try {
      const { source, kept } = await installZip(file, (f) => { this.mediaBusy = f; });
      await this.useMedia(source);
      const n = source.index!.files.filter((f) => /\.(mp3|mp4)$/i.test(f)).length;
      this.say(kept ? `${n} sounds and videos ready` :
        `${n} sounds and videos ready, but this browser has no room to keep them: open the zip again next time`, !kept);
    } catch (e) {
      this.say(e instanceof Error ? e.message : String(e), true);
    } finally { this.mediaBusy = null; }
  }
  async removeMedia() { await this.useMedia(await removeZip()); }
  private async useMedia(source: MediaSource) {
    this.source = source;
    this.mediaKind = source.kind;
    await this.core.setMedia(source.index);
  }

  // backup -------------------------------------------------------------------

  async exportAll() {
    const state = await this.call<Record<string, string>>('export_state');
    download(await buildBackup(state), `opencaster-${new Date().toISOString().slice(0, 10)}.zip`);
  }
  async exportCasts() {
    const casts = (await this.call<Record<string, string>>('export_state'))['casts/casts.jsonl'];
    if (casts) download(new Blob([casts], { type: 'application/jsonl' }), 'casts.jsonl');
    else this.say('No labelled casts yet');
  }
  /** Replaces the saved files the backup contains, then restarts on them. */
  async importAll(files: File[]) {
    const { state, prefs: saved } = await readBackup(files);
    if (Object.keys(state).length) await this.call('import_state', state);
    await this.core.flush();
    if (saved) applyPrefs(saved);
    location.reload();
  }

  // ── core events ───────────────────────────────────────────────────────────

  private onEvent(name: string, args: any[]) {
    (this as any)[`on_${name}`]?.(...args);
  }

  private setLibrary(lib: Hello['library']) {
    this.spells = [...lib.spells].sort((a, b) => a.name.localeCompare(b.name));
    this.media = lib.media;
  }
  async copyLog() {
    const head = `OpenCaster Web, core ${this.version}, ${navigator.userAgent}`;
    await navigator.clipboard.writeText([head, ...this.log.toReversed().map((l) => `${l.time} ${l.text}`)].join('\n'));
    this.say('Log copied');
  }
  private note(text: string) {
    this.log = [{ id: ++ids, time: new Date().toISOString().slice(11, 23), text }, ...this.log].slice(0, 600);
  }
  private remember(text: string, ok: boolean, wand: string) {
    const who = this.shown.length > 1 ? `  (${this.label(wand)})` : '';
    this.history = [{ id: ++ids, time: clock(), text: text + who, ok }, ...this.history].slice(0, 40);
  }
  private keepAwake() {
    if (!this.connected.length) { void this.wakeLock?.release(); this.wakeLock = null; return; }
    if (this.wakeLock && !this.wakeLock.released || document.visibilityState !== 'visible') return;
    navigator.wakeLock?.request('screen').then((l) => { this.wakeLock = l; }).catch(() => {});
  }

  protected on_status(text: string) { this.status = text; this.note(text); }
  protected on_found(d: { name: string; address: string; kind: string }) {
    if (d.kind === 'wand') this.found[d.address] = d.name;
    this.note(`found ${d.name}`);
  }
  protected on_connecting(d: { name: string; kind: string }) { if (d.kind === 'wand') this.status = `Connecting to ${d.name}…`; }
  protected on_connected(d: { name: string; address: string; kind: string }) {
    if (d.kind === 'box') { this.boxes[d.address] = d.name; this.status = `Box connected: ${d.name}`; return; }
    this.status = `Connected to ${d.name}, waking it up…`;
  }
  protected on_ready(d: { address: string }) {
    this.status = `${this.label(d.address)} is ready: hold all four pads and cast`;
    if (prefs.wand_awake) this.sound(d.address, this.media.wand_awake);
    if (prefs.pad_setup && !prefs.pads[d.address] && !this.padsAsked.has(d.address) && !this.padQueue.includes(d.address)) this.padQueue.push(d.address);
  }
  protected on_disconnected(d: { name: string; address: string; kind: string }) {
    if (d.kind === 'box') { delete this.boxes[d.address]; return; }
    stopSound(`loop ${d.address}`);
    const s = this.stages[d.address];
    if (s) { s.live = false; s.ask = null; }
    this.status = `${this.label(d.address)} disconnected`;
    if (this.calibration?.address === d.address) this.calibration = null;
    this.padQueue = this.padQueue.filter((a) => a !== d.address);
  }
  protected on_wand_info(info: WandInfo) {
    const s = this.stage(info.address);
    this.wands[info.address] = info;
    if (!info.connected && !info.wanted) { s.stopVideo(); s.clear(); }
    this.keepAwake();
  }
  protected on_battery(address: string, pct: number) { if (this.wands[address]) this.wands[address].battery = pct; }
  protected on_imu(_a: string, sample: number[]) { this.imu = sample; }
  protected on_log(d: { name: string }, text: string) { this.note(`${d.name}: ${text}`); }
  protected on_settings(s: CoreSettings) { this.settings = s; }
  protected on_library(lib: Hello['library']) { this.setLibrary(lib); }

  protected on_pads_calibrated(address: string, ok: boolean) {
    this.note(ok ? 'pads recalibrated' : 'pads not recalibrated: no answer');
    if (this.padQueue[0] !== address) return;
    this.padSetup = ok ? { step: 'grip', busy: false, problem: '' }
      : { step: 'tip', busy: false, problem: "The wand didn't answer. Keep holding the tip and try again." };
  }
  protected on_pads_checked(address: string, mask: number, sensitive: boolean) {
    if (this.padQueue[0] !== address) return;
    this.padSetup.busy = false;
    const missing = [1, 2, 3, 4].filter((n) => !(mask & (1 << (n - 1))));
    if (!missing.length) {
      setPref('pads', { ...prefs.pads, [address]: sensitive ? 'sensitive' : 'normal' });
      this.endPads();
      this.say('The pads are ready. Let go, then hold all four to cast.');
      return;
    }
    this.note(`pads not noticed: ${missing.join(', ')}`);
    this.padSetup.problem = `The wand doesn't notice your hand on pad ${missing.join(', ')}. Move your fingers and confirm again, or start over.`;
  }
  protected on_flicker(_address: string, [pad, seconds]: [number, number]) {
    this.note(`pad ${pad + 1} dropped out for ${Math.round(seconds * 1000)} ms`);
  }
  protected on_pads(address: string, mask: number) {
    const s = this.stage(address);
    if (s.pads !== mask) this.note(`pads ${[0, 1, 2, 3].map((i) => (mask & (1 << i) ? '●' : '○')).join('')}`);
    s.pads = mask;
  }
  protected on_window_open(address: string) {
    const s = this.stage(address);
    s.stopVideo();
    s.live = true;
    s.trail = [];
    s.overlay = s.castOverlay = null;
    this.note('cast opened');
    s.say('Casting…', 'gold', 'release any pad to finish');
    if (address !== this.hello.duel.npc && prefs.cast_loop && prefs.sound && this.media.cast_loop) {
      void playSound(`loop ${address}`, this.url(this.media.cast_loop), 0.35, true);
    }
    if (this.page === 'spellbook' && !this.duelling) this.show('cast');
  }
  protected on_trail(address: string, trail: Point[]) { const s = this.stage(address); if (s.live) s.trail = trail; }
  private closed(address: string) {
    stopSound(`loop ${address}`);
    const s = this.stage(address);
    s.live = false;
    return s;
  }
  protected on_tap(address: string, held: number) {
    const s = this.closed(address);
    s.trail = [];
    s.say('', 'plain', `quick tap (${held.toFixed(1)} s), not a cast`);
  }
  protected on_calibrating(address: string) { this.closed(address).say('Calibrating', 'plain', 'spell matching is paused'); }
  protected on_cast(address: string, r: Cast) {
    const s = this.closed(address);
    this.note(`cast closed: ${r.message}, ${r.trail.length} points`);
    s.trail = r.trail;
    const name = r.target ?? r.best;
    s.castOverlay = r.best && name ? { name, kind: r.accepted ? 'match' : r.target ? 'miss' : 'guess' } : null;
    s.overlay = s.castOverlay;
    if (address === this.hello.duel.npc) { s.say(r.accepted ? '' : 'Fumbled!', 'bad'); return; }
    this.scores = { ranked: r.ranked, target: r.target, message: r.message };
    if (r.accepted) return;
    s.say(`✗ ${r.message}`, 'bad', r.best ? 'closest shape shown dashed' : '');
    this.remember(r.message, false, address);
    if (r.gate === 'ok' && !this.duelling && this.page === 'cast' && prefs.video && prefs.mishaps) {
      s.playLater([this.random(this.media.mishaps)]);
    }
  }
  protected on_spell(e: SpellEvent) {
    this.note(`spell ${e.name} (${e.source})`);
    const npc = e.wand === this.hello.duel.npc;
    if (!npc || this.page === 'duel') this.sound(e.wand, e.sound);
    if (npc) return;
    this.progress[this.spell(e.name)?.key ?? e.name] = e.count;
    this.last = e;
    this.remember(e.name, true, e.wand);
    const s = this.stage(e.wand);
    s.say(`✦ ${e.name}`, 'good', [e.mastered_now && 'Spell mastered!', e.source === 'wand' && 'recognised by the wand',
      e.pronunciation].filter(Boolean).join('  ·  '));
    s.burst = { id: ++ids, colors: e.colors.length ? e.colors : [this.wands[e.wand]?.color ?? '#e6c46f'] };
    if (this.page === 'cast' && !this.duelling && prefs.video) {
      s.playLater([e.video, e.patronus_video, e.mastered_now ? this.media.mastery_video : null]);
    }
  }
  protected on_blocked(address: string) { const s = this.stage(address); s.nag = true; s.say('Label the last cast first', 'bad'); }
  protected on_label_needed(address: string, ask: LabelAsk) { const s = this.stage(address); s.ask = ask; s.nag = false; }
  protected on_labelled(address: string, r: { label: string | null; total: number | null }) {
    const s = this.stage(address);
    s.ask = null;
    s.overlay = s.castOverlay;
    this.status = r.label === null ? 'Cast discarded'
      : `Saved as ${r.label === NOT_A_SPELL ? 'not a spell' : r.label}${r.total ? `, ${r.total} labelled casts` : ''}`;
    if (r.label !== null) void this.call('typical', this.target).then((t) => { this.typical = t; });
  }
  protected on_calibration(address: string, state: CalState) {
    if (this.calibration?.address === address) this.calibration = { address, state };
  }
  protected on_duel(d: DuelSnap) {
    const was = this.duel, wasActive = this.duelling;
    const fresh = d.phase !== was?.phase || d.round !== was?.round || d.turn_no !== was?.turn_no;
    if (d.phase === 'racing' && fresh) this.duelAt = performance.now();
    for (const p of d.players) this.stage(p);
    this.duel = d;
    if (d.phase === 'countdown' || d.phase === 'racing' && d.mode === 'club' && fresh) {
      for (const p of d.players) if (!this.stage(p).live) this.stage(p).clear();
    }
    if (d.phase !== was?.phase) this.duelVideos = prefs.video ? this.duelVideo(d) : [];
    if (this.duelling && !wasActive) this.show('duel');
  }
  /** The intro, each winning spell, and the celebration. */
  private duelVideo(d: DuelSnap): string[] {
    const spell = !d.round_winner ? null : d.mode === 'race' ? d.spell : d.mode === 'clash' ? d.picks?.[d.round_winner]
      : d.chain?.findLast((c) => c.player === d.round_winner)?.spell;
    const path = d.phase === 'intro' ? this.media.duel_intro : d.phase === 'result' ? this.spell(spell)?.video
      : d.phase === 'finished' && d.winner ? this.media.mastery_video : null;
    return path ? [path] : [];
  }
  protected on_env(e: EnvEvent) {
    this.env = e.state;
    if (e.outcome) {
      const { spell, text, blocked } = e.outcome;
      this.envLog = [{ id: ++ids, time: clock(), spell, text, blocked }, ...this.envLog].slice(0, 40);
    }
    this.envListener?.(e);
  }
  protected on_aim(_a: string, right: number, up: number) { this.aimListener?.(right, up); }
}

export const app = new App();
