<script lang="ts">
  import { NOT_A_SPELL, app } from '../core/app.svelte';
  import type { WandInfo } from '../core/types';
  import Trail from './Trail.svelte';
  import Video from './Video.svelte';
  let { wand }: { wand: WandInfo } = $props();
  const stage = $derived(app.stage(wand.address));
  const held = $derived([0, 1, 2, 3].filter((i) => stage.pads & (1 << i)).length);
  const ranked = $derived(stage.ask?.scores.map(([name]) => name) ?? []);
  const guess = $derived(stage.ask?.accepted ? stage.ask.predicted : null);
  const answer = (label: string | null) => app.run('label', wand.address, label);
  const preview = (name: string | null) => { stage.overlay = name ? { name, kind: 'preview' } : stage.castOverlay; };
</script>

<section class={['card stage', { live: stage.live }]} style:--wand={wand.color}>
  <header class="row">
    <button class="quiet name serif" onclick={() => (app.dialog = { kind: 'wand', address: wand.address })}>
      <i class={{ off: !wand.connected }}></i>{wand.label}
    </button>
    <span class="dim grow">
      {#if !wand.connected}reconnecting…{:else if !wand.ready}waking up…{:else if wand.battery !== null}{wand.battery}%{/if}
    </span>
    <span class="pads" role="group" aria-label="Touch pads">
      {#each [0, 1, 2, 3] as i}
        <button class={{ on: stage.pads & (1 << i) }} aria-pressed={!!(stage.pads & (1 << i))} aria-label="Pad {i + 1}"
          title="Click to force this pad on or off, if its sensor is faulty" onclick={() => app.run('toggle_override', wand.address, i)}></button>
      {/each}
    </span>
  </header>

  <div class="view">
    <Trail {stage} accent={wand.color} />
    <div class="caption" aria-live="polite">
      {#if stage.title}<h3 class={stage.tone}>{stage.title}</h3>{/if}
      {#if stage.sub}<p class="dim">{stage.sub}</p>{/if}
    </div>
    {#if wand.connected && !wand.ready}<p class="hint dim">Getting the wand ready…</p>{/if}
    {#if !stage.live && !stage.title && wand.ready}
      <p class="hint dim">{held ? `${held} of 4 pads held` : app.target ? `Start at the dot. Only ${app.target} counts.` : 'Hold all four pads, draw a spell, let go'}</p>
    {/if}
    {#if stage.videos.length}<Video paths={stage.videos} ondone={() => stage.stopVideo()} />{/if}
  </div>

  {#if stage.ask}
    <div class={['ask', { nag: stage.nag }]}>
      <p class="serif">{stage.ask.target ? `Was that ${stage.ask.target}?` : 'What did you cast?'}</p>
      <div class="row">
        {#each stage.ask.target ? [stage.ask.target] : ranked as name (name)}
          <button class={['chip', { guess: name === guess }]} onclick={() => answer(name)}
            onpointerenter={() => preview(name)} onpointerleave={() => preview(null)}>{stage.ask.target ? `Yes, ${name}` : name}</button>
        {/each}
        {#if !stage.ask.target}
          <select aria-label="Another spell" onchange={(e) => answer(e.currentTarget.value)}>
            <option value="" disabled selected>Another spell…</option>
            {#each app.spells.filter((s) => !ranked.includes(s.name)) as s (s.key)}<option>{s.name}</option>{/each}
          </select>
        {/if}
        <button class="chip" onclick={() => answer(NOT_A_SPELL)}>Not a spell</button>
        <button class="chip danger" onclick={() => answer(null)}>Discard</button>
      </div>
    </div>
  {/if}
</section>

<style>
  .stage { display: flex; flex-direction: column; padding: 8px 12px 12px; min-height: 300px; transition: border-color 0.3s; }
  .live { border-color: var(--wand); }
  .name { font-size: 1.1rem; color: var(--text); padding-left: 6px; }
  i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--wand); box-shadow: 0 0 9px var(--wand); margin-right: 9px; }
  i.off { background: #fbbf24; box-shadow: none; }
  .pads { display: flex; }
  .pads button { min-height: 0; width: 30px; height: 36px; padding: 0; border: 0; background: none; display: grid; place-items: center; }
  .pads button::before { content: ''; width: 15px; height: 15px; border-radius: 50%; border: 1.5px solid var(--faint); transition: background 0.12s; }
  .pads button.on::before { background: var(--teal); border-color: var(--teal); box-shadow: 0 0 10px var(--teal); }
  .view { position: relative; flex: 1; min-height: 220px; border-radius: 12px; overflow: hidden; }
  .caption { position: absolute; inset: 4px 8px auto; text-align: center; pointer-events: none; text-shadow: 0 1px 8px #0b0820; }
  .caption h3 { font-size: 1.5rem; line-height: 1.25; }
  .gold { color: var(--gold); } .good { color: var(--violet); } .bad { color: var(--red); }
  .hint { position: absolute; inset: auto 8px 8px; text-align: center; pointer-events: none; }
  .ask { border-top: 1px solid var(--border); padding-top: 10px; margin-top: 8px; display: grid; gap: 8px; }
  .ask p { color: var(--gold); font-size: 1.08rem; }
  .ask.nag p { color: var(--red); }
  .ask .row { gap: 7px; }
  .chip { border-radius: 20px; }
  @media (orientation: landscape) and (max-height: 500px) {
    .stage { min-height: 0; padding: 4px 10px 8px; } .view { min-height: 110px; }
    .ask { grid-auto-flow: column; grid-template-columns: auto; justify-content: start; align-items: center; padding-top: 6px; margin-top: 4px; }
    .ask .row { flex-wrap: nowrap; overflow-x: auto; } .ask .row > :global(*) { flex: none; }
  }
  .guess { border-color: var(--violet); background: rgb(180 156 255 / 0.22); }
</style>
