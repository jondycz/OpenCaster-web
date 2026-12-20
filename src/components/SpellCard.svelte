<script lang="ts">
  import type { Spell } from '../core/types';
  import { app } from '../core/app.svelte';
  import ElementIcon from './ElementIcon.svelte';
  import SpellIcon from './SpellIcon.svelte';
  let { spell, sub = '', big = false }: { spell: Spell; sub?: string; big?: boolean } = $props();
  const a = $derived(spell.colors[0] ?? spell.color);
  const b = $derived(spell.colors[1] ?? a);
  const element = $derived(spell.element && app.hello.elements.names[spell.element]);
</script>

<div class={['art', { big }]} style:--a={a} style:--b={b}>
  {#if element && !big}<span class="element" title={element}><ElementIcon element={spell.element!} outline label={element} /></span>{/if}
  <div class="glyph"><SpellIcon {spell} width={big ? 3 : 3.6} /></div>
  <strong class="serif">{spell.name}</strong>
  {#if sub}<small>{sub}</small>{/if}
</div>

<style>
  .art {
    position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; height: 100%;
    padding: 30px 10px 12px; border-radius: 13px; text-align: center; overflow: hidden; white-space: normal;
    background: linear-gradient(160deg, color-mix(in oklab, var(--a) 46%, #120b25), color-mix(in oklab, var(--b) 24%, #0c0820) 70%);
  }
  .glyph { width: min(62%, 120px); aspect-ratio: 1; color: #fff; margin: auto; filter: drop-shadow(0 0 7px color-mix(in oklab, var(--a) 70%, white)); }
  .big .glyph { width: min(62%, 190px); }
  strong { font-size: 1.05rem; line-height: 1.2; }
  .big strong { font-size: 1.5rem; }
  small { color: rgb(255 255 255 / 0.82); }
  .element { position: absolute; top: 8px; left: 9px; width: 22px; color: rgb(255 255 255 / 0.75); }
</style>
