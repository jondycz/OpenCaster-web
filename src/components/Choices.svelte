<script lang="ts">
  // House and Patronus pickers, shared by Settings and the spellbook.
  import { app } from '../core/app.svelte';
  let { house = false, patronus = false, onpreview }: { house?: boolean; patronus?: boolean; onpreview?: (path: string) => void } = $props();
  const known = $derived(Object.entries(app.media.patronuses));
</script>

{#if house}
  <div class="row"><span class="label grow">Hogwarts house</span>
    <i style:background={app.hello.houses[app.settings.house] ?? 'transparent'}></i>
    <select aria-label="Hogwarts house" value={app.settings.house}
      onchange={(e) => { app.run('set_house', e.currentTarget.value); app.sound('ui', app.media.houses[e.currentTarget.value]); }}>
      <option value="">No house</option>
      {#each Object.keys(app.hello.houses) as h}<option>{h}</option>{/each}
    </select></div>
{/if}
{#if patronus}
  <div class="row"><span class="label grow">Patronus</span>
    <select aria-label="Patronus" disabled={!known.length} value={app.settings.patronus} onchange={(e) => app.run('set_patronus', e.currentTarget.value)}>
      <option value="random">{known.length ? 'Random' : 'Needs the media pack'}</option>
      {#each known as [name]}<option>{name}</option>{/each}
    </select>
    {#if onpreview}<button disabled={!known.length}
      onclick={() => onpreview(app.media.patronuses[app.settings.patronus] ?? app.random(Object.values(app.media.patronuses)))}>Preview</button>{/if}
  </div>
{/if}

<style>
  i { width: 16px; height: 16px; border-radius: 50%; border: 1px solid var(--border); }
</style>
