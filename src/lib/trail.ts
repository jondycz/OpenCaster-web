// The live gesture trail. Same view rules as the desktop app: while casting, ±30° around the
// start, growing if the stroke runs past it; when finished, fitted to the trail with the matched
// shape over it; while practising, the shape as a guide at your usual size.
import type { Point } from '../core/types';
import { Loop, Particles, TAU, fit, rand, reducedMotion } from './canvas';

const HALF = 30;
const FROM = [0x5e, 0xea, 0xd4], TO = [0xd9, 0x6b, 0xff];
const KIND = { match: '#b49cff', guess: '#fb7185', miss: '#fb7185', preview: '#7cc4ff' } as const;

export interface TrailView {
  trail: Point[]; live: boolean; accent: string; typical: number;
  guide: Point[] | null; overlay: { outline: Point[]; kind: keyof typeof KIND } | null;
}

const bounds = (pts: Point[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) };
};

/** Scale an outline to `size` degrees across: starting at 0,0, or centred on a point. */
function placed(outline: Point[], size: number, centre?: Point): Point[] {
  const b = bounds(outline), k = size / (b.size || 1);
  const [ox, oy] = centre ? [b.cx, b.cy] : outline[0];
  const [tx, ty] = centre ?? [0, 0];
  return outline.map(([x, y]) => [(x - ox) * k + tx, (y - oy) * k + ty]);
}

export class TrailPainter {
  private view: TrailView = { trail: [], live: false, accent: '#e6c46f', typical: 45, guide: null, overlay: null };
  private fx = new Particles();
  private tip: [number, number] | null = null;
  private glow = 0;
  private glowColor = '#ffffff';
  private loop = new Loop((dt) => {
    const moving = this.fx.step(dt);
    this.glow = Math.max(0, this.glow - dt * 1.4);
    this.paint();
    return moving || this.glow > 0;
  });

  constructor(private canvas: HTMLCanvasElement) {}
  destroy() { this.loop.stop(); }

  update(view: TrailView) {
    this.view = view;
    this.paint();
    if (view.live && this.tip && view.trail.length > 1 && !reducedMotion()) {
      for (let i = 0; i < 5; i++) {
        this.fx.add({ x: this.tip[0], y: this.tip[1], vx: rand(-40, 40), vy: rand(-40, 40), life: rand(0.3, 0.8),
          color: Math.random() < 0.5 ? view.accent : '#ffffff', size: rand(1, 2.6), g: 50 });
      }
      this.loop.kick();
    }
  }

  burst(colors: string[]) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.fx.burst(w / 2, h / 2, [...colors, '#ffffff'], 130, Math.min(w, h) * 0.75, 1.5, 3, 60);
    this.glow = 1;
    this.glowColor = colors[0] ?? '#ffffff';
    this.loop.kick();
  }

  paint() {
    const { c, w, h } = fit(this.canvas);
    c.clearRect(0, 0, w, h);
    if (!w || !h) return;
    const { trail, live, guide, overlay, typical, accent } = this.view;
    const ghost = guide && placed(guide, typical);

    // the visible area, in degrees
    let cx = 0, cy = 0, half = HALF;
    if (trail.length < 2 && ghost) {
      const b = bounds(ghost);
      cx = b.cx; cy = b.cy; half = Math.max(12, b.size * 0.7);
    } else if (live || trail.length < 2) {
      for (const p of [...trail, ...(ghost ?? [])]) half = Math.max(half, Math.abs(p[0]) * 1.1, Math.abs(p[1]) * 1.1);
    } else {
      const b = bounds(trail);
      cx = b.cx; cy = b.cy; half = Math.max(8, b.size * 0.68);
    }
    const k = Math.min(w, h) / 2 / half;
    const at = ([x, y]: Point): [number, number] => [w / 2 + (x - cx) * k, h / 2 - (y - cy) * k];

    if (this.glow > 0) {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.55);
      g.addColorStop(0, this.glowColor);
      g.addColorStop(1, 'transparent');
      c.globalAlpha = this.glow * 0.4;
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    c.lineCap = c.lineJoin = 'round';
    const line = (pts: Point[]) => {
      c.beginPath();
      pts.forEach((p, i) => (i ? c.lineTo(...at(p)) : c.moveTo(...at(p))));
    };

    if (ghost && (live || trail.length < 2)) {
      line(ghost);
      c.strokeStyle = 'rgba(124,196,255,.2)'; c.lineWidth = 10; c.stroke();
      c.strokeStyle = 'rgba(124,196,255,.8)'; c.lineWidth = 2; c.stroke();
      c.beginPath(); c.arc(...at(ghost[0]), 7, 0, TAU);
      c.fillStyle = '#7cc4ff'; c.fill();
      this.arrow(c, at, ghost);
    }

    this.tip = null;
    if (trail.length > 1) {
      for (const [width, alpha] of [[11, 0.16], [3.4, 1]]) {
        c.lineWidth = width;
        for (let i = 1; i < trail.length; i++) {
          const f = i / (trail.length - 1);
          c.strokeStyle = `rgba(${FROM.map((v, n) => Math.round(v + (TO[n] - v) * f)).join()},${alpha})`;
          c.beginPath(); c.moveTo(...at(trail[i - 1])); c.lineTo(...at(trail[i])); c.stroke();
        }
      }
      c.beginPath(); c.arc(...at(trail[0]), 4.5, 0, TAU);
      c.fillStyle = '#5eead4'; c.fill();
      this.tip = at(trail.at(-1)!);
      if (live) {
        const g = c.createRadialGradient(...this.tip, 0, ...this.tip, 26);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.25, accent);
        g.addColorStop(1, 'transparent');
        c.fillStyle = g;
        c.beginPath(); c.arc(...this.tip, 26, 0, TAU); c.fill();
      }
    }

    if (overlay && !live && trail.length > 1) {
      const b = bounds(trail);
      line(placed(overlay.outline, b.size, [b.cx, b.cy]));
      c.strokeStyle = KIND[overlay.kind];
      c.lineWidth = 2.4;
      c.setLineDash(overlay.kind === 'match' ? [] : [8, 8]);
      c.globalAlpha = 0.85;
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
    }
    this.fx.paint(c);
  }

  private arrow(c: CanvasRenderingContext2D, at: (p: Point) => [number, number], pts: Point[]) {
    const [x, y] = at(pts.at(-1)!);
    const back = [...pts].reverse().find((p) => Math.hypot(at(p)[0] - x, at(p)[1] - y) > 12);
    if (!back) return;
    const a = Math.atan2(y - at(back)[1], x - at(back)[0]);
    c.beginPath();
    for (const d of [-0.5, 0.5]) { c.moveTo(x, y); c.lineTo(x - 15 * Math.cos(a + d), y - 15 * Math.sin(a + d)); }
    c.strokeStyle = 'rgba(124,196,255,.9)'; c.lineWidth = 2.5; c.stroke();
  }
}

/** An outline as an SVG path and its starting point, in a 100×100 box. */
export function glyph(outline: Point[]): { d: string; x: number; y: number } {
  const b = bounds(outline), k = 84 / (b.size || 1);
  const pts = outline.map(([x, y]) => [50 + (x - b.cx) * k, 50 - (y - b.cy) * k]);
  return { d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''), x: pts[0][0], y: pts[0][1] };
}
