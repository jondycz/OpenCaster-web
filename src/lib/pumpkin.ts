// The enchanted jack-o'-lantern: draws the state opencaster.environment keeps, and plays the
// one-shot cues of each cast. Flat night silhouettes in one hue that follows the last spell,
// with the magic itself as the bright thing. Sizes are in u, a tenth of the scene.
import type { EnvEvent, EnvState } from '../core/types';
import { Loop, Particles, TAU, fit, pick, rand, reducedMotion } from './canvas';

type C = CanvasRenderingContext2D;
interface Grade { h: number; s: number }

const NIGHT: Grade = { h: 268, s: 62 };
const ELEMENT: Record<string, Grade> = {
  fire: { h: 16, s: 68 }, explosive: { h: 30, s: 70 }, binding: { h: 292, s: 48 }, locomotive: { h: 176, s: 44 },
  water: { h: 214, s: 64 }, protection: { h: 218, s: 40 },
};
const SPELL: Record<string, Grade> = {
  verdimillious: { h: 130, s: 52 }, glacius: { h: 192, s: 46 }, petrificustotalus: { h: 240, s: 8 },
  nox: { h: 245, s: 18 }, lumos: { h: 226, s: 66 }, orchideous: { h: 128, s: 44 }, herbivicus: { h: 118, s: 48 },
  cantis: { h: 318, s: 48 }, rictusempra: { h: 330, s: 48 }, thecheeringcharm: { h: 335, s: 44 },
  riddikulus: { h: 300, s: 48 }, thesleepingcharm: { h: 238, s: 48 }, reparo: { h: 186, s: 40 },
  scourgify: { h: 190, s: 36 }, alohomora: { h: 40, s: 52 }, aberto: { h: 40, s: 52 },
  colloportus: { h: 40, s: 52 }, apparevestigium: { h: 44, s: 48 },
};

// body lobes, back to front: centre, radii, lightness
const LOBES = [[-1.3, -1.52, 1.05, 1.45, 34], [1.3, -1.52, 1.05, 1.45, 26], [-0.62, -1.6, 1, 1.58, 44],
  [0.62, -1.6, 1, 1.58, 36], [0, -1.62, 0.86, 1.62, 48]] as const;
const PIVOT = -1.6;             // centre of the body: what it turns around
const TOP = -3;                 // the lid, where things leave the pumpkin
const GRAVITY = 24;

const CUE_S: Record<string, number> = {
  launch: 1.8, summon: 1.2, strain: 0.6, gust: 1.3, fling: 1, shock: 0.9, blast: 0.45, light: 0.6, zap: 0.35,
  finite: 0.9, block: 0.8, traces: 4.5,
};
type Burst = [colors: string[], count: number, speed: number, gravity: number];      // u/s, u/s²
const SPARKLE: Burst = [['#e6c46f', '#ffffff', '#ffb35c'], 45, 2.4, 0];
const BURSTS: Record<string, Burst> = {
  flare: [['#ff7a2f', '#ffd36e', '#fff1c9', '#ff3b1f'], 70, 3.2, -1], smoke: [['#5b5868', '#7c7889'], 26, 1.4, -1.5],
  steam: [['#e6eef8', '#c9d6e6'], 30, 1.4, -1.5], splash: [['#59b7ff', '#9fd8ff', '#ffffff'], 60, 3.4, 4],
  frost: [['#e8f6ff', '#9fd8ff', '#ffffff'], 70, 3.4, 0.3], sparks: [['#2bd96b', '#9dff9d', '#e6ffe6'], 80, 4.2, 3],
  blast: [['#ffd34d', '#ff7a2f', '#ffffff', '#ff3b1f'], 140, 5.5, 2],
  shatter: [['#ff8a2a', '#e8661c', '#f3e2b0'], 70, 3.5, 4], bind: [['#c48a4f', '#ffffff'], 40, 2.4, 0],
  petrify: [['#a9a6b6', '#dcdae6'], 60, 2.4, 2], goo: [['#b6e35a', '#7fbf2a'], 40, 2, 4],
  rune: [['#ff7a2f', '#ffd36e'], 40, 1.8, -0.5], shield: [['#8fd0ff', '#ffffff', '#e6c46f'], 60, 3, 0],
  patronus: [['#bfe6ff', '#ffffff'], 80, 3, 0], block: [['#bfe6ff', '#ffffff'], 70, 4, 0],
  petals: [['#ff8fb3', '#ffd1e0', '#c9a6ff'], 50, 3, 0.6], bloom: [['#ff8fb3', '#ffffff', '#ffd36e'], 50, 2.4, -0.3],
  grow: [['#9dff9d', '#ff8fb3'], 50, 2.4, -0.3], cheer: [['#e6c46f', '#ffffff', '#ff8fb3'], 60, 3, 0.3],
  silly: [['#ff8fb3', '#ffd36e', '#9fd8ff', '#b49cff', '#9dff9d'], 120, 5, 3],
  poof: [['#ffffff', '#b49cff'], 90, 3.6, -0.6], mend: [['#e6c46f', '#fff4cf'], 80, 2.8, -0.4],
  bubbles: [['#ffffff', '#dff3ff'], 60, 2.2, -0.8], recolour: [['#ffffff', '#ff8fb3', '#9fd8ff', '#9dff9d'], 70, 3, 0],
  freeze: [['#9fe6ff', '#ffffff'], 50, 2.6, 0], slow: [['#b49cff', '#ffffff'], 50, 2.6, 0],
  knock: [['#ffffff'], 50, 3.4, 1], shock: [['#c9b8ff', '#ffffff'], 60, 4, 1], zap: [['#ff4d4d', '#ffffff'], 50, 3.4, 1],
  finite: [['#ffffff', '#dfe8ff'], 50, 3.6, 0], gust: [['#c8642a', '#e09a3a', '#dfe8ff'], 70, 6, 0],
  fizzle: [['#8a8aa0', '#c9c9d6'], 24, 2.2, -0.5], drop: [['#b9a88f', '#8a7a66'], 40, 2.4, 2],
  dark: [['#3d3b48', '#6b6878'], 30, 2, 0],
};
const FROM_TOP = new Set(['smoke', 'steam', 'splash', 'sparks', 'flare', 'bloom', 'petals', 'sparkle', 'seal', 'unseal',
  'fizzle', 'light']);
const WORDS: Record<string, [text: string, color: string, px: number, count: number]> = {
  notes: ['♪', '#ffe9a8', 22, 4], hush: ['shh…', '#c9c3e6', 16, 1], dizzy: ['✦', '#e6c46f', 18, 3],
  giggle: ['ha', '#ffd36e', 16, 3], sleep: ['Z', '#c9c3e6', 20, 1], wake: ['!', '#e6c46f', 26, 1],
};

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export class PumpkinScene {
  private state: EnvState;
  private fx = new Particles();
  private floats: { x: number; y: number; vx: number; vy: number; life: number; max: number; text: string; color: string; px: number }[] = [];
  private spiders: { x: number; y: number; vx: number; life: number; phase: number }[] = [];
  private cues: { name: string; t: number }[] = [];
  private t = 0;
  private ct = 0;                       // the pumpkin's own time: stops under Immobulus
  private v: Record<string, number> = {
    x: 0, y: 0, angle: 0, alpha: 1, broken: 0, fill: 0, fire: 1, frost: 0, shield: 0, dark: 0, lit: 0, weather: 0,
    vines: 0, flowers: 0, bound: 0,
  };
  private vy = 0;                       // falling speed
  private rest = 0;                     // where it sits on the ground
  private hang: number | null = null;   // height it was let go at, while frozen in mid-air
  private aim: [number, number] = [0, 0];
  private aimFrom: [number, number] = [0, 0];
  private squash = { t: -9, k: 0 };
  private hue: Grade = { ...NIGHT };
  private hueTo: Grade = NIGHT;
  private kinds = { contents: 'water', bound: 'ropes', shield: 'protego', weather: 'rain' };
  private emit: Record<string, number> = {};
  private dust = Array.from({ length: 130 }, () => [Math.random(), Math.random() ** 1.3 * 0.7, rand(0.4, 1.2), rand(0.2, 0.8)]);
  private geo = { u: 40, w: 0, h: 0, cx: 0, floor: 0 };
  private matrix = new DOMMatrix();
  private loop = new Loop((dt) => { const alive = this.step(dt); this.paint(); return alive; });
  private observer: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, state: EnvState, private element: (spell: string) => string | null) {
    this.state = state;
    this.observer = new ResizeObserver(() => { this.paint(); this.loop.kick(); });
    this.observer.observe(canvas);
  }
  destroy() { this.loop.stop(); this.observer.disconnect(); }

  apply(e: EnvEvent) {
    const was = this.state;
    this.state = e.state;
    if (e.state.steering && !was.steering) {
      this.aimFrom = was.pose === 'levitating' ? [this.v.x, this.v.y + 1.3] : [this.v.x, 0];
      this.aim = [...this.aimFrom];
    }
    if (!e.state.steering && was.steering) { this.rest = this.v.x; this.hang = this.v.y; }
    if (e.state.pose !== 'levitating') this.hang = null;
    if (e.outcome) {
      const { spell, fx, blocked } = e.outcome, k = key(spell);
      if (!blocked) { if (k !== 'colovaria') this.hueTo = SPELL[k] ?? ELEMENT[this.element(spell) ?? ''] ?? NIGHT; }
      else if (fx.includes('block')) this.hueTo = ELEMENT.protection;
      if (fx.includes('summon')) this.rest = 0;
      fx.forEach((f) => this.cue(f));
    } else if (!e.state.history.length) { this.hueTo = NIGHT; this.rest = 0; }       // reset
    this.loop.kick();
  }

  /** The steering wand has turned this many degrees since the spell. */
  steer(right: number, up: number) {
    const { u, w, floor } = this.geo, reach = Math.max(0, w / (2 * u) - 2.6);
    this.aim = [Math.max(-reach, Math.min(reach, this.aimFrom[0] + right / 8)),
      Math.max(5.6 - floor / u, Math.min(1.15, this.aimFrom[1] - up / 8))];
    this.loop.kick();
  }
  fizzle() { this.cue('fizzle'); this.loop.kick(); }

  // ── cues ──────────────────────────────────────────────────────────────────

  private at(x: number, y: number): [number, number] {
    const p = this.matrix.transformPoint(new DOMPoint(x, y));
    return [p.x, p.y];
  }
  private cue(name: string) {
    if (CUE_S[name]) this.cues.push({ name, t: this.t });
    const u = this.geo.u;
    const [x, y] = this.at(0, name === 'goo' || name === 'drop' ? 0 : FROM_TOP.has(name) ? TOP : PIVOT);
    const [colors, n, speed, g] = BURSTS[name] ?? SPARKLE;
    this.fx.burst(x, y, colors, n, speed * u, 1.2, 3, g * u);
    if (WORDS[name]) {
      const [text, color, px, count] = WORDS[name];
      for (let i = 0; i < count; i++) this.float(text, color, px);
    }
    if (name === 'spiders') {
      for (let i = 0; i < 9; i++) {
        this.spiders.push({ x: x + rand(-1, 1) * u, y: this.geo.floor + rand(0, 0.3) * u,
          vx: pick([-1, 1]) * rand(3, 5) * u, life: 1.8, phase: rand(0, 6) });
      }
    }
  }
  private float(text: string, color: string, px: number) {
    const u = this.geo.u, [x, y] = this.at(rand(-0.8, 0.8), TOP - 0.2), life = rand(1.6, 2.4);
    this.floats.push({ x, y, vx: rand(-0.3, 0.3) * u, vy: -0.9 * u, life, max: life, text, color, px });
  }

  // ── motion ────────────────────────────────────────────────────────────────

  private step(dt: number): boolean {
    const s = this.state, v = this.v;
    const speed = s.held === 'frozen' ? 0 : s.held === 'slowed' ? 0.25 : 1;
    this.t += dt;
    this.ct += dt * speed;
    const afloat = s.pose === 'levitating';
    const to: Record<string, number> = {
      x: s.pose === 'gone' ? 8 : s.steering ? this.aim[0] : this.rest,
      y: afloat ? (s.steering ? this.aim[1] - 1.3 : this.hang ?? -1.3) : s.pose === 'fallen' ? -0.75 : s.mood === 'alive' ? -0.45 : 0,
      angle: s.pose === 'fallen' ? 90 : 0, alpha: s.pose === 'vanished' ? 0 : 1, broken: +s.broken,
      fill: +(s.contents === 'water' || s.contents === 'ice'), fire: +(s.contents === 'fire'), frost: +s.frost,
      shield: +!!s.shield, dark: +(s.light === 'dark'), lit: +(s.light === 'lit'), weather: +!!s.weather,
      vines: +s.vines, flowers: +(s.contents === 'flowers'), bound: +!!s.bound,
    };
    let moving = false;
    if (afloat) this.vy = 0;
    for (const [k, target] of Object.entries(to)) {
      if (k === 'y' && !afloat && s.mood !== 'alive' && (this.vy || v.y < target - 0.002)) {
        moving = s.held !== 'frozen';
        if (moving) this.fall(target, dt * speed);
      } else if (Math.abs(v[k] - target) > 0.002) {
        const rate = s.steering && (k === 'x' || k === 'y') ? 9 : k === 'angle' ? 7 : k === 'x' ? 3 : 4;
        v[k] = target + (v[k] - target) * Math.exp(-rate * dt);
        moving = true;
      } else v[k] = target;
    }
    if (s.contents === 'water' || s.contents === 'ice') this.kinds.contents = s.contents;
    if (s.bound) this.kinds.bound = s.bound;
    if (s.shield) this.kinds.shield = s.shield;
    if (s.weather) this.kinds.weather = s.weather;

    const dh = ((this.hueTo.h - this.hue.h + 540) % 360) - 180, ds = this.hueTo.s - this.hue.s;
    if (Math.abs(dh) > 0.3 || Math.abs(ds) > 0.3) {
      const k = 1 - Math.exp(-3.5 * dt);
      this.hue = { h: (this.hue.h + dh * k + 360) % 360, s: this.hue.s + ds * k };
      moving = true;
    }
    this.cues = this.cues.filter((c) => this.t - c.t < CUE_S[c.name]);
    const particles = this.fx.step(dt);
    for (const f of this.floats) { f.life -= dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    this.floats = this.floats.filter((f) => f.life > 0);
    for (const p of this.spiders) { p.life -= dt; p.x += p.vx * dt; p.phase += dt * 22; }
    this.spiders = this.spiders.filter((p) => p.life > 0);
    this.emitters(dt);

    const ambient = !reducedMotion() && s.present && (s.contents === 'fire' || s.contents === 'water' || afloat || !!s.mood
      || !!s.music || !!s.shield || s.rune || s.held === 'slowed');
    return moving || particles || ambient || !!s.steering || !!s.weather || this.t - this.squash.t < 0.5
      || this.cues.length + this.floats.length + this.spiders.length > 0;
  }

  /** Nothing holds it up: fall, bounce once, settle. */
  private fall(ground: number, dt: number) {
    this.vy += GRAVITY * dt;
    this.v.y += this.vy * dt;
    if (this.v.y < ground) return;
    this.v.y = ground;
    if (this.vy > 2.5) {
      this.squash = { t: this.t, k: Math.min(1, this.vy / 10) };
      const [x, y] = this.at(0, 0), u = this.geo.u;
      this.fx.burst(x, y, ['#b9a88f', '#8a7a66', '#5e5346'], 26, 2.4 * u, 0.8, 3.5, 2 * u);
      this.vy *= -0.28;
    } else this.vy = 0;
  }

  private emitters(dt: number) {
    const s = this.state, u = this.geo.u;
    if (!s.present || s.broken || reducedMotion()) return;
    const every = (name: string, on: boolean, seconds: number, fn: () => void) => {
      if (!on) { delete this.emit[name]; return; }
      this.emit[name] = (this.emit[name] ?? 0) - dt;
      if (this.emit[name] <= 0) { this.emit[name] = seconds; fn(); }
    };
    const drift = (x: number, y: number, color: string, vy: number, g: number) => {
      const [px, py] = this.at(x, y);
      this.fx.add({ x: px, y: py, vx: rand(-0.3, 0.3) * u, vy: vy * u, life: rand(0.7, 1.3), color, size: rand(1.2, 2.2), g: g * u });
    };
    const singing = s.music === 'singing';
    every('note', !!s.music, singing ? 0.45 : 1.1, () => this.float(pick(['♪', '♫', '♬']), '#ffe9a8', singing ? 22 : 14));
    every('z', s.mood === 'asleep', 1.1, () => this.float('Z', '#c9c3e6', rand(14, 22)));
    every('heart', s.mood === 'cheerful', 0.45, () => this.float('♥', '#ff8fb3', rand(14, 20)));
    every('ha', s.mood === 'giggling', 0.5, () => this.float('ha', '#ffd36e', 14));
    every('ember', s.contents === 'fire' && s.held !== 'frozen' && !s.sealed, 0.16, () => drift(rand(-0.9, 0.9), TOP + 0.25,
      s.fire_color === 'green' ? '#9dff9d' : pick(['#ffd36e', '#ff7a2f']), rand(-2.2, -1.2), -0.3));
    every('steer', !!s.steering, 0.07, () => drift(rand(-1.6, 1.6), rand(-0.3, 0.2), pick([s.steering!, '#ffffff']), 0.3, 0.4));
    every('drip', s.contents === 'water' && s.pose !== 'fallen' && s.held !== 'frozen', 0.7,
      () => drift(rand(-0.9, 0.9), -0.4, '#7fc0ff', 0.2, 9));
  }

  /** Where the pumpkin is now: local units (u, base at 0,0) → canvas pixels. */
  private updateMatrix() {
    const { u, cx, floor } = this.geo, s = this.state, v = this.v, ct = this.ct;
    let x = v.x, y = v.y, angle = v.angle, sx = 1, sy = 1, scale = 1;
    if (s.pose === 'levitating') y += Math.sin(ct * 2.2) * 0.13;
    if (s.mood === 'alive') {
      const hop = Math.abs(Math.sin(ct * 5.5));
      y -= hop * 0.7; x += Math.sin(ct * 1.3) * 0.9;
      sy = 1 - (1 - hop) * 0.12; sx = 1 + (1 - hop) * 0.08;
    } else if (s.mood === 'dizzy') angle += Math.sin(ct * 4.5) * 10;
    else if (s.mood === 'giggling') angle += Math.sin(ct * 38) * 2.6;
    else if (s.mood === 'cheerful') y -= Math.abs(Math.sin(ct * 3.6)) * 0.18;
    else if (s.mood === 'silly') { const k = Math.sin(ct * 7.5); sx = 1 + k * 0.13; sy = 1 - k * 0.13; }
    else if (s.mood === 'asleep') angle += 7 + Math.sin(ct * 1.1) * 1.5;
    if (s.music === 'singing') angle += Math.sin(ct * 3.2) * 4;
    if (s.steering) angle += Math.max(-14, Math.min(14, (this.aim[0] - v.x) * 9));
    const since = this.t - this.squash.t, k = Math.max(0, 1 - since / 0.35) * this.squash.k;
    if (k > 0) { const wob = Math.cos(since * 30) * k; sy *= 1 - 0.2 * wob; sx *= 1 + 0.12 * wob; }
    for (const c of this.cues) {
      const p = Math.min(1, (this.t - c.t) / CUE_S[c.name]);
      if (c.name === 'launch') { y -= 4.6 * Math.sin(Math.PI * p); angle += 360 * p * p; }
      else if (c.name === 'summon') scale *= 1 + 0.25 * Math.sin(Math.PI * p);
      else if (c.name === 'strain') angle += Math.sin(p * 60) * 3 * (1 - p);
      else if (c.name === 'gust') angle += Math.sin(Math.PI * p) * 9;
      else if (c.name === 'fling') angle += 900 * p;
      else if (c.name === 'shock') x += Math.sin(p * 50) * 0.12 * (1 - p);
    }
    this.matrix = new DOMMatrix().translate(cx + x * u, floor + y * u).scale(u).translate(0, PIVOT).rotate(angle)
      .scale(sx * scale, sy * scale).translate(0, -PIVOT);
  }

  // ── painting ──────────────────────────────────────────────────────────────

  private ink(level: number, alpha = 1) { return `hsla(${this.hue.h} ${this.hue.s}% ${level}% / ${alpha})`; }

  private enter(c: C, dpr: number) {
    const m = this.matrix;
    c.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * m.e, dpr * m.f);
  }

  private paint() {
    const { c, w, h, dpr } = fit(this.canvas);
    if (!w || !h) return;
    const u = Math.min(w / 10, h / 9.6), v = this.v;
    this.geo = { u, w, h, cx: w / 2, floor: h * 0.76 };
    this.updateMatrix();
    this.night(c);
    if (v.alpha > 0.01 && v.x < 7.9) {
      c.save();
      c.globalAlpha = v.alpha;
      this.enter(c, dpr);
      if (v.broken > 0.5) this.pieces(c); else this.pumpkin(c);
      c.restore();
    }
    if (v.dark > 0.01) {
      c.fillStyle = `rgba(2,2,10,${0.72 * v.dark})`;
      c.fillRect(0, 0, w, h);
      this.lantern(c, dpr);
    }
    this.weather(c);
    this.spiders.forEach((p) => this.spider(c, p.x, p.y, p.phase));
    this.cues.forEach((cue) => this.paintCue(c, cue.name, (this.t - cue.t) / CUE_S[cue.name]));
    this.fx.paint(c);
    c.textAlign = 'center';
    for (const f of this.floats) {
      c.globalAlpha = Math.min(1, (f.life / f.max) * 2);
      c.fillStyle = f.color;
      c.font = `bold ${f.px}px Georgia, serif`;
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
  }

  private paintCue(c: C, name: string, p: number) {
    const { u, w, h, floor } = this.geo;
    const flash = ({ blast: '255,220,150', light: '255,250,220', zap: '255,90,90' } as Record<string, string>)[name];
    if (flash && !reducedMotion()) { c.fillStyle = `rgba(${flash},${0.5 * (1 - p)})`; c.fillRect(0, 0, w, h); }
    if (name === 'finite' || name === 'block' || name === 'shock') {
      const [x, y] = this.at(0, PIVOT);
      c.strokeStyle = `rgba(223,232,255,${1 - p})`; c.lineWidth = 4 * (1 - p) + 1;
      c.beginPath(); c.arc(x, y, (1 + p * 4) * u, 0, TAU); c.stroke();
    }
    if (name === 'traces') {                  // Appare Vestigium: the last spells cast here
      c.textAlign = 'center';
      c.font = `italic ${0.4 * u}px Georgia, serif`;
      this.state.history.slice(-5).forEach((s, i) => {
        c.fillStyle = `rgba(230,196,111,${Math.sin(Math.PI * p) * (0.45 + i * 0.12)})`;
        c.fillText(s, w / 2 + Math.sin(i * 2.4) * 2.6 * u, floor - (5.6 - i * 0.75) * u);
      });
    }
  }

  /** The night around it: sky, moon, hills with a castle, a bare tree, the patch. */
  private night(c: C) {
    const { u, w, h, cx, floor } = this.geo, lit = this.v.lit * 8, half = w / (2 * u);
    const disc = (x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
    const sky = c.createLinearGradient(0, 0, 0, floor);
    sky.addColorStop(0, this.ink(9 + lit)); sky.addColorStop(0.6, this.ink(19 + lit)); sky.addColorStop(1, this.ink(30 + lit));
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    const mx = cx - 3.1 * u, my = Math.max(u, floor - 6.4 * u);
    const halo = c.createRadialGradient(mx, my, 0, mx, my, 5.5 * u);
    halo.addColorStop(0, this.ink(78, 0.5)); halo.addColorStop(1, this.ink(78, 0));
    c.fillStyle = halo;
    c.fillRect(0, 0, w, h);
    for (const [x, y, r, a] of this.dust) { c.fillStyle = this.ink(85, a); disc(x * w, y * h, r); }
    c.fillStyle = this.ink(93);
    disc(mx, my, 0.62 * u);
    c.fillStyle = this.ink(84);
    for (const [dx, dy, r] of [[-0.18, -0.12, 0.13], [0.2, 0.15, 0.09], [0.05, -0.3, 0.06]]) disc(mx + dx * u, my + dy * u, r * u);

    const ridge = (f: (x: number) => number, level: number) => {
      c.fillStyle = this.ink(level);
      c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, f((x - cx) / u) * u + floor);
      c.lineTo(w, h); c.fill();
    };
    const far = (x: number) => -1.9 + 0.45 * Math.sin(x / 3.1 + 2.2) + 0.15 * Math.sin(x / 1.1);
    ridge(far, 20);
    const left = 2.3, base = far(3.3) + 0.15;
    c.fillStyle = this.ink(14);
    for (const [dx, tw, th, roof] of [[0, 0.35, 1.6, 0.6], [0.3, 0.7, 1, 0], [1, 0.32, 2.2, 0.7], [1.3, 0.75, 1.25, 0], [2, 0.3, 1.5, 0.5]]) {
      const x = cx + (left + dx) * u, y = floor + (base - th) * u;
      c.fillRect(x, y, tw * u + 1, (th + 0.3) * u);
      if (roof) {
        c.beginPath(); c.moveTo(x - 0.06 * u, y); c.lineTo(x + (tw + 0.06) * u, y); c.lineTo(x + (tw / 2) * u, y - roof * u); c.fill();
      } else for (let i = 0; i < Math.floor(tw / 0.18); i++) c.fillRect(x + i * 0.18 * u, y - 0.1 * u, 0.1 * u, 0.1 * u);
    }
    c.fillStyle = this.ink(76);
    for (const [dx, dy] of [[0.12, 1.1], [1.11, 1.6], [1.12, 1.2], [1.6, 0.8], [2.1, 1]]) {
      c.fillRect(cx + (left + dx) * u, floor + (base - dy) * u, 0.07 * u, 0.12 * u);
    }
    ridge((x) => -0.95 + 0.35 * Math.sin(x / 2.3 + 1) + 0.18 * Math.sin(x / 0.9), 12);
    for (const [gx, gw, gh, tilt] of [[3.3, 0.7, 1, 0], [4.25, 0.55, 0.78, -0.12]]) {
      c.save();
      c.translate(cx + gx * u, floor + 0.1 * u);
      c.rotate(tilt);
      for (const [level, d] of [[26, 0], [8, 0.05]]) {
        c.fillStyle = this.ink(level);
        c.beginPath(); c.roundRect((-gw / 2 + d) * u, (-gh + d) * u, gw * u, gh * u, [gw * u / 2, gw * u / 2, 0, 0]); c.fill();
      }
      c.restore();
    }
    this.tree(c);
    ridge((x) => 0.35 * (x / half) ** 2 + 0.05 * Math.sin(x * 1.3), 5);
    c.fillStyle = this.ink(5);
    for (let x = -half, i = 0; x < half; x += 0.16, i++) {
      if (Math.abs(x) < 2.2 && i % 3) continue;
      const gy = floor + 0.35 * (x / half) ** 2 * u + 2, bh = (0.1 + 0.2 * Math.abs(Math.sin(i * 12.9))) * u;
      c.beginPath(); c.moveTo(cx + x * u - 2, gy); c.lineTo(cx + x * u + 2, gy); c.lineTo(cx + (x + Math.sin(i * 4.1) * 0.08) * u, gy - bh); c.fill();
    }
    if (this.v.lit > 0.01) {
      const g = c.createRadialGradient(cx, floor - 3 * u, 0, cx, floor - 3 * u, 6 * u);
      g.addColorStop(0, `rgba(255,241,201,${0.25 * this.v.lit})`); g.addColorStop(1, 'rgba(255,241,201,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    if (this.state.present && !this.state.broken) {
      c.fillStyle = 'rgba(0,0,0,.4)';
      c.beginPath();
      c.ellipse(cx + this.v.x * u, floor + 0.12 * u, 2.2 * u * Math.max(0.4, 1 + this.v.y * 0.15), 0.22 * u, 0, 0, TAU);
      c.fill();
    }
  }

  private tree(c: C) {
    const { u, cx, floor } = this.geo, x = cx - 4.7 * u;
    c.strokeStyle = this.ink(5);
    c.lineCap = 'round';
    const branch = (x0: number, y0: number, a: number, len: number, width: number, depth: number) => {
      const x1 = x0 + Math.cos(a) * len, y1 = y0 - Math.sin(a) * len, sway = Math.sin(depth * 7.3 + a * 5);
      c.lineWidth = Math.max(0.8, width);
      c.beginPath(); c.moveTo(x0, y0);
      c.quadraticCurveTo((x0 + x1) / 2 + sway * len * 0.12, (y0 + y1) / 2 - sway * len * 0.1, x1, y1);
      c.stroke();
      if (!depth) return;
      branch(x1, y1, a + 0.42 + sway * 0.15, len * 0.7, width * 0.62, depth - 1);
      branch(x1, y1, a - 0.5 + sway * 0.12, len * 0.68, width * 0.6, depth - 1);
    };
    c.lineWidth = 0.42 * u;
    c.beginPath(); c.moveTo(x - 0.2 * u, floor + 0.6 * u);
    c.bezierCurveTo(x + 0.4 * u, floor - 0.6 * u, x, floor - 2.2 * u, x + 0.5 * u, floor - 3.3 * u);
    c.stroke();
    branch(x + 0.5 * u, floor - 3.3 * u, 1.25, 1.3 * u, 0.26 * u, 5);
    branch(x + 0.4 * u, floor - 3 * u, 0.45, 1.4 * u, 0.2 * u, 5);
  }

  // in pumpkin units from here on ------------------------------------------------

  private bodyInk(level: number): string {
    const s = this.state;
    if (s.stone) return `hsl(250 6% ${level}%)`;
    if (s.tint) {
      const n = parseInt(s.tint.slice(1), 16);
      return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.min(255, Math.round((x * level) / 46))).join()})`;
    }
    return s.fire_color === 'green' && s.contents === 'fire' ? `hsl(125 48% ${level}%)` : `hsl(24 ${64 + 14 * this.v.fire}% ${level}%)`;
  }

  private pumpkin(c: C) {
    const s = this.state, v = this.v;
    c.lineCap = c.lineJoin = 'round';
    if (s.mood === 'alive') this.legs(c);
    if (v.flowers > 0.05) this.flowers(c, v.flowers);
    const body = new Path2D();
    c.lineWidth = 0.07;
    for (const [x, y, rx, ry, level] of LOBES) {
      c.fillStyle = this.bodyInk(level);
      c.strokeStyle = this.bodyInk(14);
      c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); c.stroke();
      body.moveTo(x + rx, y);
      body.ellipse(x, y, rx, ry, 0, 0, TAU);
    }
    c.strokeStyle = this.bodyInk(64);
    for (const x of [-1.32, -0.66]) {
      c.beginPath(); c.moveTo(x + 0.05, -2.6); c.quadraticCurveTo(x - 0.4, -2.35, x - 0.5, -1.8); c.stroke();
    }
    c.save();
    c.clip(body);
    this.surface(c);
    c.restore();
    this.lid(c);
    this.face(c);
    if (v.vines > 0.02) this.vines(c, v.vines);
    if (s.rune) this.rune(c);
    if (v.bound > 0.02) this.bindings(c, v.bound);
    if (s.sealed) this.lock(c);
    if (s.stuck) {
      c.fillStyle = '#a5d64a';
      for (let i = 0; i < 9; i++) {
        c.beginPath(); c.ellipse(-1.9 + i * 0.48, 0.02, 0.38, 0.13 + 0.06 * Math.abs(Math.sin(i * 3)), 0, 0, TAU); c.fill();
      }
    }
    if (s.mood === 'silly') this.hat(c);
    if (s.held) {
      c.strokeStyle = s.held === 'frozen' ? 'rgba(159,230,255,.75)' : 'rgba(180,156,255,.75)';
      c.lineWidth = 0.05;
      c.setLineDash([0.2, 0.2]);
      c.beginPath(); c.ellipse(0, PIVOT, 2.85, 2.1, 0, 0, TAU); c.stroke();
      c.setLineDash([]);
    }
    if (v.shield > 0.02) this.shield(c, v.shield);
  }

  /** Shadow, soot and frost on its skin. */
  private surface(c: C) {
    const { soot } = this.state, frost = this.v.frost;
    c.fillStyle = 'rgba(0,0,0,.25)';
    c.beginPath(); c.ellipse(1.5, -0.35, 2.7, 1.9, 0, 0, TAU); c.fill();
    if (soot > 0) {
      c.fillStyle = `rgba(0,0,0,${0.4 * soot})`;
      for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(Math.sin(i * 5.1) * 2, -1.6 + Math.cos(i * 3.7) * 1.3, 0.4, 0, TAU); c.fill(); }
    }
    if (frost > 0.02) {
      c.fillStyle = `rgba(214,240,255,${0.3 * frost})`;
      c.fillRect(-3, -4, 6, 5);
      c.fillStyle = `rgba(255,255,255,${0.8 * frost})`;
      for (let i = 0; i < 70; i++) { c.beginPath(); c.arc(Math.sin(i * 7.7) * 2.3, -1.6 + Math.sin(i * 3.1) * 1.6, 0.028, 0, TAU); c.fill(); }
    }
  }

  private lid(c: C) {
    const s = this.state;
    c.fillStyle = s.stone ? '#55525f' : '#4a5a2a';
    c.strokeStyle = '#1c1a10';
    c.lineWidth = 0.05;
    c.beginPath(); c.moveTo(-0.24, -3.02);
    c.bezierCurveTo(-0.2, -3.45, -0.12, -3.75, 0.22, -4); c.lineTo(0.36, -3.9);
    c.bezierCurveTo(0.12, -3.7, 0.16, -3.4, 0.24, -3.02); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = s.sealed ? '#e6c46f' : 'rgba(10,6,4,.8)';
    c.lineWidth = 0.06;
    c.beginPath();
    for (let i = 0; i < 13; i++) {
      const a = Math.PI * (1 - i / 12);
      c.lineTo(Math.cos(a) * 1.05, TOP + Math.sin(a) * 0.3 + (i % 2 ? 0.05 : -0.04));
    }
    c.stroke();
  }

  private legs(c: C) {
    c.strokeStyle = '#1c120c';
    c.lineWidth = 0.22;
    for (const side of [-1, 1]) {
      const kick = Math.sin(this.ct * 11 + side) * 0.25;
      c.beginPath(); c.moveTo(side * 0.7, -0.15); c.lineTo(side * 0.8 + kick, 0.4); c.lineTo(side * 1.1 + kick, 0.42); c.stroke();
    }
  }

  private rune(c: C) {
    c.save();
    c.translate(1.72, -1.75);
    c.shadowColor = '#ff7a2f';
    c.shadowBlur = 18;
    c.strokeStyle = `rgba(255,190,90,${0.7 + 0.3 * Math.sin(this.ct * 5)})`;
    c.lineWidth = 0.08;
    c.beginPath(); c.arc(0, 0, 0.36, 0, TAU); c.moveTo(-0.2, 0.2); c.lineTo(0, -0.3); c.lineTo(0.2, 0.2);
    c.moveTo(-0.14, 0.03); c.lineTo(0.14, 0.03); c.stroke();
    c.restore();
  }

  private lock(c: C) {
    c.fillStyle = c.strokeStyle = '#e6c46f';
    c.lineWidth = 0.1;
    c.beginPath(); c.arc(0, -2.98, 0.17, Math.PI, 0); c.stroke();
    c.fillRect(-0.26, -2.98, 0.52, 0.42);
    c.fillStyle = '#3a2a08';
    c.beginPath(); c.arc(0, -2.8, 0.07, 0, TAU); c.fill();
    c.fillRect(-0.03, -2.8, 0.06, 0.16);
  }

  private hat(c: C) {
    c.fillStyle = '#ff5f9a';
    c.beginPath(); c.moveTo(-0.75, -3); c.lineTo(0.15, -4.8); c.lineTo(0.75, -3); c.closePath(); c.fill();
    c.strokeStyle = '#ffd36e';
    c.lineWidth = 0.13;
    c.beginPath(); c.moveTo(-0.5, -3.45); c.lineTo(0.6, -3.45); c.moveTo(-0.22, -4); c.lineTo(0.4, -4); c.stroke();
    c.fillStyle = '#9fd8ff';
    c.beginPath(); c.arc(0.15, -4.85, 0.2, 0, TAU); c.fill();
  }

  /** What shows through the carving: flame, water, ice, or the dark. */
  private face(c: C) {
    const v = this.v, hole = this.faceHoles(), green = this.state.fire_color === 'green';
    c.fillStyle = '#120804';
    c.fill(hole);
    c.save();
    c.clip(hole);
    if (v.fill > 0.02) {
      const ice = this.kinds.contents === 'ice', top = 0.1 - 2.4 * v.fill;
      c.fillStyle = ice ? '#c9ecff' : '#2e86de';
      c.beginPath(); c.moveTo(-3, 1);
      for (let x = -3; x <= 3; x += 0.2) c.lineTo(x, top + (ice ? 0 : Math.sin(x * 4 + this.ct * 3) * 0.05));
      c.lineTo(3, 1); c.fill();
    }
    if (v.fire > 0.02) {
      const g = c.createRadialGradient(0, -1, 0.1, 0, -1.1, 2.3);
      g.addColorStop(0, green ? '#f2ffe0' : '#fff6cf'); g.addColorStop(0.35, green ? '#74f57f' : '#ffc94a');
      g.addColorStop(1, green ? '#14803a' : '#e2570f');
      c.globalAlpha *= v.fire * (0.86 + 0.08 * Math.sin(this.ct * 13) + 0.06 * Math.sin(this.ct * 29));
      c.fillStyle = g;
      c.fillRect(-3, -4, 6, 5);
    }
    c.restore();
    c.strokeStyle = v.fire > 0.5 ? 'rgba(255,214,130,.7)' : 'rgba(0,0,0,.5)';
    c.lineWidth = 0.035;
    c.stroke(hole);
  }

  private faceHoles(): Path2D {
    const s = this.state, p = new Path2D(), happy = ['giggling', 'cheerful', 'silly', 'alive'].includes(s.mood);
    for (const side of [-1, 1]) {
      const x = side * 0.85;
      if (happy) {
        p.moveTo(x - 0.47, -1.82); p.quadraticCurveTo(x, -2.62, x + 0.47, -1.82); p.quadraticCurveTo(x, -2.25, x - 0.47, -1.82);
      } else if (s.mood === 'asleep') {
        p.moveTo(x - 0.47, -2.02); p.quadraticCurveTo(x, -1.6, x + 0.47, -2.02); p.quadraticCurveTo(x, -1.84, x - 0.47, -2.02);
      } else if (s.mood === 'dizzy' || s.mood === 'stunned') {
        const d = 0.3, t = 0.09;
        [[-d, -d + t], [-d + t, -d], [0, -t], [d - t, -d], [d, -d + t], [t, 0], [d, d - t], [d - t, d], [0, t], [-d + t, d],
          [-d, d - t], [-t, 0]].forEach(([a, b], i) => (i ? p.lineTo(x + a, b - 2.08) : p.moveTo(x + a, b - 2.08)));
      } else { p.moveTo(side * 1.32, -1.72); p.lineTo(side * 0.38, -1.74); p.lineTo(side * 0.85, -2.46); }
      p.closePath();
    }
    p.moveTo(-0.2, -1.3); p.lineTo(0.2, -1.3); p.lineTo(0, -1.6); p.closePath();
    if (s.music) {
      p.moveTo(0.4, -0.72);
      p.ellipse(0, -0.72, 0.4, s.music === 'singing' ? 0.2 + 0.22 * Math.abs(Math.sin(this.ct * 6.5)) : 0.08, 0, 0, TAU);
    } else if (s.mood === 'asleep') { p.moveTo(0.2, -0.75); p.ellipse(0, -0.75, 0.2, 0.15, 0, 0, TAU); }
    else {
      const m = happy ? 1.75 : 1.65, deep = happy ? 0.05 : -0.18;       // upper lip with teeth, then the jaw
      p.moveTo(-m, -1.15); p.lineTo(-0.95, -0.9); p.lineTo(-0.85, -0.62); p.lineTo(-0.5, -0.62); p.lineTo(-0.45, -0.83);
      p.lineTo(0.45, -0.83); p.lineTo(0.5, -0.62); p.lineTo(0.85, -0.62); p.lineTo(0.95, -0.9); p.lineTo(m, -1.15);
      p.quadraticCurveTo(1.25, deep - 0.1, 0.25, deep - 0.12); p.lineTo(0.2, deep - 0.36); p.lineTo(-0.2, deep - 0.36);
      p.lineTo(-0.25, deep - 0.12); p.quadraticCurveTo(-1.25, deep - 0.1, -m, -1.15); p.closePath();
    }
    return p;
  }

  private bindings(c: C, k: number) {
    const kind = this.kinds.bound, cuffs = kind === 'cuffs';
    c.save();
    c.globalAlpha *= k;
    if (cuffs) { c.shadowColor = '#fff3c4'; c.shadowBlur = 20; }
    c.strokeStyle = cuffs ? '#fff0b8' : kind === 'cords' ? '#e16a78' : '#c48a4f';
    c.lineWidth = cuffs ? 0.16 : kind === 'cords' ? 0.11 : 0.2;
    for (const y of cuffs ? [-2.2, -0.75] : [-2.45, -1.95, -1.05, -0.5]) {
      const r = 2.4 * Math.sqrt(Math.max(0.15, 1 - ((y + 1.55) / 1.75) ** 2));
      c.beginPath(); c.ellipse(0, y, r, 0.28, 0, 0, Math.PI); c.stroke();
    }
    if (!cuffs) {
      c.beginPath(); c.moveTo(-1.4, -2.9); c.quadraticCurveTo(0.3, -1.4, 1.5, -0.2);
      c.moveTo(1.4, -2.9); c.quadraticCurveTo(-0.3, -1.4, -1.5, -0.2); c.stroke();
    }
    c.restore();
  }

  private flower(c: C, x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    for (let i = 0; i < 5; i++) {
      const a = (i * TAU) / 5;
      c.beginPath(); c.arc(x + Math.cos(a) * r * 0.65, y + Math.sin(a) * r * 0.65, r * 0.5, 0, TAU); c.fill();
    }
    c.fillStyle = '#fff4cf';
    c.beginPath(); c.arc(x, y, r * 0.38, 0, TAU); c.fill();
  }
  private vines(c: C, k: number) {
    c.strokeStyle = '#4f9a3a';
    c.lineWidth = 0.11;
    c.setLineDash([7 * k, 9]);
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(side * 2.4, 0.1);
      c.bezierCurveTo(side * 1.5, -0.6, side * 2.6, -1.6, side * 1.8, -2.2);
      c.bezierCurveTo(side * 1.4, -2.6, side * 1.1, -2.4, side * 0.9, -3); c.stroke();
    }
    c.setLineDash([]);
    if (k < 0.7) return;
    for (const [x, y] of [[-2.2, -0.9], [-1.75, -2.2], [2.2, -1], [1.75, -2.25], [-0.95, -2.85], [1, -2.8]]) this.flower(c, x, y, 0.2, '#ffb36b');
  }
  private flowers(c: C, k: number) {
    ['#ff8fb3', '#ffffff', '#c9a6ff', '#ffd36e', '#ff5f7a', '#9fd8ff', '#ffb36b'].forEach((color, i) => {
      const a = -Math.PI / 2 + (i - 3) * 0.3, len = (1.1 + 0.35 * ((i * 7) % 3)) * k;
      const x = Math.cos(a) * len * 1.3, y = -2.95 + Math.sin(a) * len;
      c.strokeStyle = '#4f9a3a';
      c.lineWidth = 0.07;
      c.beginPath(); c.moveTo(x * 0.3, -2.9); c.quadraticCurveTo(x * 0.6, -3.2, x, y); c.stroke();
      this.flower(c, x, y, 0.3 * k, color);
    });
  }

  private shield(c: C, k: number) {
    const kind = this.kinds.shield, t = this.ct;
    c.save();
    c.globalAlpha *= k;
    if (kind === 'salvio') {
      c.fillStyle = '#e6c46f';
      c.font = '0.5px Georgia, serif';
      c.textAlign = 'center';
      [...'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃ'].forEach((r, i) => {
        const a = (i * TAU) / 12 + t * 0.5;
        c.fillText(r, Math.cos(a) * 3.1, PIVOT + Math.sin(a) * 2.5);
      });
    } else if (kind === 'patronus') this.stag(c, t);
    else {
      const g = c.createRadialGradient(0, PIVOT, 1.6, 0, PIVOT, 3);
      g.addColorStop(0, 'rgba(143,208,255,0)'); g.addColorStop(0.85, `rgba(143,208,255,${0.22 + 0.06 * Math.sin(t * 3)})`);
      g.addColorStop(1, 'rgba(230,245,255,.65)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, PIVOT, 3, 0, TAU); c.fill();
    }
    c.restore();
  }
  /** Expecto Patronum: a silvery stag running around it. */
  private stag(c: C, t: number) {
    const a = t * 1.1;
    c.translate(Math.cos(a) * 3.2, PIVOT + Math.sin(a) * 0.9);
    c.scale(Math.sin(a) < 0 ? 1 : -1, 1);
    c.shadowColor = '#bfe6ff';
    c.shadowBlur = 30;
    c.fillStyle = c.strokeStyle = 'rgba(223,243,255,.9)';
    c.beginPath(); c.ellipse(0, 0, 0.6, 0.26, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(0.66, -0.42, 0.22, 0.13, 0.3, 0, TAU); c.fill();
    c.lineWidth = 0.16;
    c.beginPath(); c.moveTo(0.42, -0.1); c.lineTo(0.6, -0.42); c.stroke();
    c.lineWidth = 0.07;
    c.beginPath();
    for (const l of [-0.42, -0.25, 0.28, 0.45]) { c.moveTo(l, 0.15); c.lineTo(l + Math.sin(t * 9 + l * 9) * 0.2, 0.68); }
    c.moveTo(0.58, -0.52); c.lineTo(0.45, -0.95); c.lineTo(0.62, -1.15); c.moveTo(0.5, -0.8); c.lineTo(0.28, -0.98);
    c.moveTo(0.66, -0.54); c.lineTo(0.8, -0.95); c.lineTo(0.72, -1.18); c.moveTo(0.76, -0.8); c.lineTo(0.98, -0.98);
    c.stroke();
  }

  private pieces(c: C) {
    for (const [x, y, r, a] of [[-2.6, -0.1, 0.75, 0.5], [2.6, -0.1, 0.8, -0.7], [-1.2, -0.1, 0.95, -0.2], [1.2, -0.05, 0.9, 0.35], [0, 0.05, 1.05, 0.1]]) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.fillStyle = this.bodyInk(38);
      c.strokeStyle = this.bodyInk(14);
      c.lineWidth = 0.07;
      c.beginPath(); c.moveTo(-r, 0); c.quadraticCurveTo(-r * 0.6, -r * 0.8, 0, -r * 0.85); c.lineTo(r * 0.3, -r * 0.55);
      c.lineTo(r * 0.6, -r * 0.7); c.quadraticCurveTo(r, -r * 0.3, r, 0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#f3e2b0';
      c.beginPath(); c.ellipse(0, 0, r * 0.95, 0.1, 0, 0, TAU); c.fill();
      c.restore();
    }
    c.fillStyle = '#fff4d8';
    for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(Math.sin(i * 4.3) * 2.4, 0.15 + (i % 3) * 0.06, 0.09, 0.05, i, 0, TAU); c.fill(); }
  }

  // back in canvas pixels ----------------------------------------------------------

  /** In the dark only the candle and glowing things show. */
  private lantern(c: C, dpr: number) {
    const v = this.v, s = this.state, { u, w, h } = this.geo;
    if (!s.present || s.broken) return;
    c.save();
    c.globalAlpha = v.dark;
    if (v.fire > 0.05) {
      const [x, y] = this.at(0, PIVOT), g = c.createRadialGradient(x, y, 0, x, y, 4.5 * u);
      g.addColorStop(0, s.fire_color === 'green' ? 'rgba(90,255,130,.3)' : 'rgba(255,150,50,.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    this.enter(c, dpr);
    if (v.fire > 0.05) this.face(c);
    if (v.shield > 0.05) this.shield(c, v.shield);
    c.restore();
  }

  private weather(c: C) {
    const k = this.v.weather;
    if (k < 0.02) return;
    const { u, cx, floor } = this.geo, x0 = cx + this.v.x * u, y0 = floor - 6 * u, snow = this.kinds.weather === 'snow';
    c.save();
    c.globalAlpha = k;
    c.strokeStyle = 'rgba(150,200,255,.8)';
    c.fillStyle = '#ffffff';
    c.lineWidth = 1.6;
    for (let i = 0; i < 46; i++) {
      const f = (this.t * (snow ? 0.35 : 1.5) + i * 0.137) % 1, y = y0 + f * 6 * u;
      const x = x0 + Math.sin(i * 12.3) * 2.1 * u + (snow ? Math.sin(this.t * 2 + i) * 6 : 0);
      c.beginPath();
      if (snow) { c.arc(x, y, 2.4, 0, TAU); c.fill(); } else { c.moveTo(x, y); c.lineTo(x - 2, y + 12); c.stroke(); }
    }
    c.fillStyle = this.ink(52);
    for (const [dx, dy, r] of [[-1.6, 0.1, 0.65], [-0.8, -0.3, 0.9], [0.2, -0.4, 1.05], [1.1, -0.1, 0.85], [1.8, 0.15, 0.55]]) {
      c.beginPath(); c.arc(x0 + dx * u, y0 + dy * u, r * u, 0, TAU); c.fill();
    }
    c.restore();
  }

  private spider(c: C, x: number, y: number, phase: number) {
    const r = 0.11 * this.geo.u;
    c.fillStyle = c.strokeStyle = '#0a070f';
    c.lineWidth = 1.5;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1, a = (i % 4) * 0.35 - 0.5 + Math.sin(phase + i) * 0.15;
      c.moveTo(x, y); c.lineTo(x + side * r * 2, y + a * r * 2 - r); c.lineTo(x + side * r * 2.7, y + r);
    }
    c.stroke();
  }
}
