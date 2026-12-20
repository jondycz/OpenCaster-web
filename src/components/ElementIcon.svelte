<script lang="ts">
  // The desktop app's element icons (opencaster/gui/elements.py), redrawn as SVG.
  import { ELEMENT_COLORS } from '../lib/elements';
  import type { SVGAttributes } from 'svelte/elements';
  let { element, outline = false, label = '', ...rest }: { element: string; outline?: boolean; label?: string } & SVGAttributes<SVGSVGElement> = $props();
  const color = $derived(outline ? 'currentColor' : ELEMENT_COLORS[element] ?? 'currentColor');
  const fill = $derived(outline ? 'none' : color);
  const star = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 8 - 0.5) * Math.PI, r = i % 2 ? (i % 4 === 1 ? 4.2 : 5.5) : 10;
    return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
</script>

<svg viewBox="-12 -12 24 24" stroke-linecap="round" stroke-linejoin="round" stroke-width={outline ? 1.3 : 1.6}
  stroke={outline ? color : 'none'} {fill} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={!label} {...rest}>
  {#if element === 'fire'}
    {#if outline}<path d="M1.5-10C-.5-6 7.5-3.5 7.2 3 7 8-7 8-7.2 3-7.4-.5-5.5-3-5-5.5-3-3-2-3-1.2-3.8-1.5-6 0-8.5 1.5-10Z" />
    {:else}<path d="M0-10C2-4.5 8.5-2 7 3.5 5.5 8.5-5.5 8.5-7 3.5-8-.5-3.5-2.5-3-5.5-1-4-.5-7 0-10Z" /><path fill="#fff1c9" d="M0-1.5C3.5 1.5 3.5 6 0 6.2-3.5 6-3 2 0-1.5Z" />{/if}
  {:else if element === 'explosive'}
    <polygon points={star} />{#if !outline}<circle r="2.8" fill="#fffbea" />{/if}
  {:else if element === 'binding'}
    {#each [-2.8, 2.8] as x}<rect x="-5.5" y="-2.8" width="11" height="5.6" rx="2.8" fill="none" stroke={color} transform="translate({x}) rotate(-35)" />{/each}
  {:else if element === 'locomotive'}
    <g fill="none" stroke={color}><path d="M-7.5-4.5C-2.3-6.3 2-2.7 7.5-4.5M-10 0C-3-1.8 2 1.8 7.5 0M-6 4.5C-1.8 2.7 2 6.3 7.5 4.5M4.2-2.5 7.5 0 4.2 2.5" /></g>
  {:else if element === 'water'}
    <path d="M-1.5-10C1.5-4.5 6-.5 5.5 3.5 5 9.5-8 9.5-7.5 3.5-7.2-.5-3.5-4.5-1.5-10Z" />
    {#if !outline}<ellipse cx="-3.8" cy="3" rx="1.2" ry="2" fill="#fff" opacity="0.7" /><path stroke="#e8f6ff" stroke-width="1" d="M4.2-6.5H9.8M5.6-8.9 8.4-4.1M8.4-8.9 5.6-4.1" />{/if}
  {:else if element === 'protection'}
    <path stroke={color} fill-opacity="0.35" d="M0-10C4.5-7.5 8.5-8 8.5-8 9 1 5 7 0 10-5 7-9 1-8.5-8-8.5-8-4.5-7.5 0-10Z" />
    {#if !outline}<path stroke={color} d="M0-5.5V5.5M-4.5-1.5H4.5" />{/if}
  {/if}
</svg>
