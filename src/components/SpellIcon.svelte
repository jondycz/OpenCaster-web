<script lang="ts">
  // The spell's original gesture icon, or its outline for a spell without one.
  import type { Spell } from '../core/types';
  import { app } from '../core/app.svelte';
  import { loadIcon } from '../lib/icon';
  import Glyph from './Glyph.svelte';
  let { spell, width }: { spell: Spell; width: number } = $props();
  const icon = $derived(app.icons.has(spell.key) ? loadIcon(`core/icons/${spell.key}.png`) : null);
</script>

{#if icon}
  {#await icon then i}
    <svg viewBox={i.box} aria-hidden="true"><image href={i.src} width={i.width} height={i.height} /></svg>
  {:catch}<Glyph outline={spell.outline} {width} />{/await}
{:else}<Glyph outline={spell.outline} {width} />{/if}

<style>
  svg { display: block; width: 100%; height: 100%; }
</style>
