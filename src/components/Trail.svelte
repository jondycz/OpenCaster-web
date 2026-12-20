<script lang="ts">
  import { app, type Stage } from '../core/app.svelte';
  import { TrailPainter } from '../lib/trail';
  let { stage = null, accent = '#e6c46f', guide = true }: { stage?: Stage | null; accent?: string; guide?: boolean } = $props();
  let canvas: HTMLCanvasElement;
  let painter = $state.raw<TrailPainter>();

  $effect(() => {
    const p = new TrailPainter(canvas);
    painter = p;
    const size = new ResizeObserver(() => p.paint());
    size.observe(canvas);
    return () => { size.disconnect(); p.destroy(); };
  });
  $effect(() => {
    const over = stage?.overlay, shape = over && app.spell(over.name)?.outline;
    painter?.update({
      trail: stage?.trail ?? [], live: stage?.live ?? false, accent, typical: app.typical,
      guide: (guide && app.spell(app.target)?.outline) || null, overlay: shape ? { outline: shape, kind: over.kind } : null,
    });
  });
  let shown = 0;
  $effect(() => {
    const b = stage?.burst;
    if (b && painter && b.id !== shown) { if (shown || stage?.trail.length) painter.burst(b.colors); shown = b.id; }
  });
</script>

<canvas bind:this={canvas}></canvas>

<style>
  canvas { display: block; position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
