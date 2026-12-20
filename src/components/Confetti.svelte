<script lang="ts">
  import { Loop, Particles, fit } from '../lib/canvas';
  let { colors }: { colors: string[] } = $props();
  let canvas: HTMLCanvasElement;
  $effect(() => {
    const fx = new Particles();
    const loop = new Loop((dt) => {
      const { c, w, h } = fit(canvas), moving = fx.step(dt);
      c.clearRect(0, 0, w, h);
      fx.paint(c);
      return moving;
    });
    fx.confetti(canvas.clientWidth, colors, 180);
    loop.kick();
    return () => loop.stop();
  });
</script>

<canvas bind:this={canvas} class="confetti"></canvas>

<style>
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
</style>
