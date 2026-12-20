<script lang="ts">
  import type { Point } from '../core/types';
  import { glyph } from '../lib/trail';
  let { outline, width = 4 }: { outline: Point[]; width?: number } = $props();
  const g = $derived(glyph(outline));
</script>

<svg viewBox="0 0 100 100" aria-hidden="true">
  <path d={g.d} fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" />
  <circle cx={g.x} cy={g.y} r={width * 1.5} fill="currentColor" />
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; overflow: visible; }
</style>
