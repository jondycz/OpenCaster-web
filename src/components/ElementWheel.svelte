<script lang="ts">
  // The five attack elements, with arrows to the two each one beats, and the shield in the middle.
  import { app } from '../core/app.svelte';
  import { ELEMENT_COLORS, WHEEL } from '../lib/elements';
  import ElementIcon from './ElementIcon.svelte';
  const { names, beats } = app.hello.elements;
  const R = 64, NODE = 16.5;
  const nodes = WHEEL.filter((e) => names[e]).map((id, i, all) => {
    const a = (i / all.length) * 2 * Math.PI;
    return { id, x: 100 + R * Math.sin(a), y: 100 - R * Math.cos(a), label: Math.cos(a) > 0 ? -NODE - 5 : NODE + 9 };
  });
  const arrows = nodes.flatMap((a) => nodes.filter((b) => b.id in (beats[a.id] ?? {})).map((b) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y), u = (b.x - a.x) / d, v = (b.y - a.y) / d, gap = NODE * 1.25;
    const x = b.x - u * gap, y = b.y - v * gap;
    return { color: ELEMENT_COLORS[a.id], line: `M${a.x + u * gap} ${a.y + v * gap}L${x} ${y}`,
      head: `M${x} ${y}l${-u * 7 - v * 3.5} ${-v * 7 + u * 3.5}l${v * 7} ${-u * 7}Z` };
  }));
</script>

<svg viewBox="0 0 200 200" role="img" aria-label="Which element beats which">
  {#each arrows as a}<path d={a.line} stroke={a.color} stroke-width="1.2" opacity="0.5" /><path d={a.head} fill={a.color} opacity="0.8" />{/each}
  {#each nodes as n (n.id)}
    <circle cx={n.x} cy={n.y} r={NODE} fill="#140d28" stroke={ELEMENT_COLORS[n.id]} stroke-opacity="0.6" />
    <ElementIcon element={n.id} x={n.x - 12} y={n.y - 12} width="24" height="24" />
    <text x={n.x} y={n.y + n.label} fill={ELEMENT_COLORS[n.id]}>{names[n.id].split('/')[0]}</text>
  {/each}
  <ElementIcon element="protection" x="85" y="85" width="30" height="30" />
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
  text { font-size: 8.5px; font-weight: 600; text-anchor: middle; }
</style>
