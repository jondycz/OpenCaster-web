<script lang="ts">
  import { app } from '../core/app.svelte';
  import SpellCard from '../components/SpellCard.svelte';
  import Video from '../components/Video.svelte';
  import Choices from '../components/Choices.svelte';
  import type { Spell } from '../core/types';
  let openKey = $state<string | null>(null);
  let query = $state('');
  let filter = $state('');
  let videos = $state.raw<string[]>([]);
  const open = $derived(app.spells.find((s) => s.key === openKey));
  const need = $derived(app.hello.mastery_casts);
  const names = $derived(app.hello.elements.names);
  const levels = $derived([...new Set(app.spells.map((s) => s.difficulty).filter(Boolean))].sort());
  const list = $derived(app.spells.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase())
    && (!filter || s.element === filter || s.difficulty === filter || filter === 'mastered' && app.count(s.key) >= need)));
  const beats = (s: Spell) => s.element && Object.keys(app.hello.elements.beats[s.element] ?? {}).map((e) => names[e]).join(' and ');
  const show = (key: string | null) => { videos = []; openKey = key; };
</script>

{#if open}
  {const count = $derived(app.count(open.key))}
  <article>
    <button class="quiet back" onclick={() => show(null)}>‹ All spells</button>
    <div class="detail">
      <div class="art">
        <SpellCard spell={open} big />
        {#if videos.length}<Video paths={videos} ondone={() => (videos = [])} />{/if}
      </div>
      <div class="stack text">
        {#if open.pronunciation}<p class="gold serif">{open.pronunciation}</p>{/if}
        {#if open.subtitle}<h2>{open.subtitle}</h2>{/if}
        <p class="dim">{[open.type, open.difficulty, open.element && `${names[open.element]}${beats(open) ? `, beats ${beats(open)}` : ', blocks everything'}`].filter(Boolean).join('  ·  ')}</p>
        <div class="row">
          <button class="primary" onclick={() => { void app.practise(open.name); app.show('cast'); }}>Practise this spell</button>
          <button disabled={!app.connected.length} onclick={() => app.run('preview', open.name)}>Play on wand</button>
          <button disabled={!open.sounds.length} onclick={() => app.sound('ui', app.random(open.sounds))}>Play sound</button>
          <button disabled={!open.video} onclick={() => (videos = [open.video!])}>Watch video</button>
        </div>
        <div>
          <p>{count >= need ? `★ Mastered, cast ${count} times` : `Cast ${count} of ${need} to master`}</p>
          <progress max={need} value={Math.min(need, count)}></progress>
        </div>
        {#if open.key === 'expectopatronum'}<Choices patronus onpreview={(p) => (videos = [p])} />{/if}
        {#if open.key === 'colovaria'}<Choices house />{/if}
        {#if open.description}<p class="lore">{open.description}</p>{/if}
        {#if open.notable_uses}<h3>Notable uses</h3><p class="lore dim">{open.notable_uses}</p>{/if}
      </div>
    </div>
  </article>
{:else}
  <div class="row head">
    <h2>Spellbook</h2><span class="dim grow">{app.spells.length} spells, {app.mastered} mastered</span>
    <input type="text" placeholder="Find a spell" aria-label="Find a spell" bind:value={query} />
    <select bind:value={filter} aria-label="Show">
      <option value="">All spells</option><option value="mastered">Mastered</option>
      {#each levels as l}<option>{l}</option>{/each}
      {#each Object.entries(names) as [id, name]}<option value={id}>{name}</option>{/each}
    </select>
  </div>
  <div class="grid">
    {#each list as s (s.key)}
      {const count = $derived(app.count(s.key))}
      <button onclick={() => show(s.key)} title={beats(s) ? `${names[s.element!]}: beats ${beats(s)}` : ''}>
        <SpellCard spell={s} sub={count >= need ? '★ Mastered' : count ? `${count} of ${need}` : ''} />
      </button>
    {:else}<p class="dim">No spell matches.</p>{/each}
  </div>
{/if}

<style>
  .head { margin-bottom: 14px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(168px, 44%), 1fr)); gap: 12px; }
  .grid button { padding: 0; border-radius: 14px; aspect-ratio: 0.84; transition: transform 0.2s; background: none; }
  .grid button:hover { transform: translateY(-3px); }
  .detail { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 1fr); gap: 28px; align-items: start; }
  .art { position: relative; aspect-ratio: 1; border-radius: 14px; }
  .text { gap: 14px; }
  .gold { color: var(--gold); font-size: 1.25rem; }
  .lore { max-width: 62ch; }
  @media (max-width: 800px) { .detail { grid-template-columns: minmax(0, 1fr); } .art { aspect-ratio: 1.25; } }
</style>
