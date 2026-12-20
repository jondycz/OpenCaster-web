<script lang="ts">
  // The time left, running round whatever it's placed over.
  let { left, urgent = false, round = false }: { left: number; urgent?: boolean; round?: boolean } = $props();
  const rx = $derived(round ? '50%' : '20');
</script>

<svg aria-hidden="true">
  <rect {rx} />
  {#if left > 0}<rect class={['time', { urgent }]} {rx} pathLength="1" stroke-dasharray="{left} 2" />{/if}
</svg>

<style>
  svg { position: absolute; inset: -10px; width: calc(100% + 20px); height: calc(100% + 20px); pointer-events: none; }
  rect { x: 3px; y: 3px; width: calc(100% - 6px); height: calc(100% - 6px); fill: none; stroke: rgb(255 255 255 / 0.08); stroke-width: 5; }
  .time { stroke: var(--teal); stroke-linecap: round; }
  .urgent { stroke: var(--red); }
</style>
