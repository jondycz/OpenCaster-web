// Canvas plumbing shared by the trail view and the environment scene.
export const TAU = Math.PI * 2;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Calls frame(dt) while it returns true; kick() starts it again. Nothing runs at rest. */
export class Loop {
  private id = 0;
  private last = 0;
  constructor(private frame: (dt: number) => boolean) {}
  kick() {
    if (this.id) return;
    this.last = performance.now();
    this.id = requestAnimationFrame(this.tick);
  }
  stop() { cancelAnimationFrame(this.id); this.id = 0; }
  private tick = (now: number) => {
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.id = this.frame(dt) ? requestAnimationFrame(this.tick) : 0;
  };
}

export interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number;
  drag?: number;
}

export class Particles {
  items: Particle[] = [];
  add(p: Omit<Particle, 'max'>) { if (this.items.length < 900) this.items.push({ ...p, max: p.life }); }
  burst(x: number, y: number, colors: readonly string[], n: number, speed: number, life: number, size: number, g = 0) {
    if (reducedMotion()) n = Math.ceil(n / 5);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = speed * Math.sqrt(Math.random());
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * rand(0.5, 1), color: pick(colors),
        size: size * rand(0.5, 1.2), g });
    }
  }
  confetti(width: number, colors: readonly string[], n: number) {
    if (reducedMotion()) n = Math.ceil(n / 5);
    for (let i = 0; i < n; i++) {
      this.add({ x: rand(0, width), y: rand(-60, 0), vx: rand(-30, 30), vy: rand(60, 160), life: rand(2, 3.4),
        color: pick(colors), size: rand(2, 4), g: 20, drag: 0.9 });
    }
  }
  step(dt: number) {
    for (const p of this.items) {
      p.life -= dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.items = this.items.filter((p) => p.life > 0);
    return this.items.length > 0;
  }
  paint(c: CanvasRenderingContext2D) {
    c.save();
    for (const p of this.items) {
      const k = p.life / p.max;
      c.globalAlpha = Math.min(1, k * 1.6);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (0.4 + 0.6 * k), 0, TAU);
      c.fill();
    }
    c.restore();
  }
}

/** Match the canvas to its box in device pixels; returns a context in CSS pixels. */
export function fit(canvas: HTMLCanvasElement) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const c = canvas.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { c, w, h, dpr };
}
