<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../core/app.svelte';
  import { PumpkinScene } from '../lib/pumpkin';
  const TRY = ['Nox: only the candle glows', 'Aguamenti, then Glacius, then Incendio', 'Incarcerous, then Incendio',
    'Bombarda, then Reparo', 'Protego, then Bombarda', 'Wingardium Leviosa, then steer it with your wand',
    'Ventus, Orchideous, Herbivicus', 'Cantis, then Silencio'];
  let canvas: HTMLCanvasElement;
  const latest = $derived(app.envLog[0]);
  const casting = $derived(app.connected.find((w) => app.stage(w.address).live));
  const missed = $derived(app.connected.map((w) => app.stage(w.address)).find((s) => s.tone === 'bad' && s.title));

  $effect(() => {
    const scene = new PumpkinScene(canvas, untrack(() => app.env), (name) => app.spell(name)?.element ?? null);
    app.envListener = (e) => scene.apply(e);
    app.aimListener = (right, up) => scene.steer(right, up);
    return () => { app.envListener = app.aimListener = null; scene.destroy(); };
  });
</script>

<div class="page">
  <section class="scene">
    <canvas bind:this={canvas} aria-label="An enchanted jack-o'-lantern in a moonlit pumpkin patch"></canvas>
    <div class="caption" aria-live="polite">
      {#if casting}<h3>{casting.label} is casting…</h3>
      {:else if missed}<h3 class="miss">{missed.title}</h3>
      {:else if latest}<h3>{latest.spell}</h3><p>{latest.text}</p>
      {:else}<p>{app.connected.length ? 'Cast any spell at it' : 'Connect a wand and cast any spell at it'}</p>{/if}
    </div>
  </section>
  <aside class="stack">
    <section class="card stack">
      <h2>The Jack-o'-Lantern</h2>
      <p class="dim">Spells play off each other: water douses fire, fire burns through bindings, a shield blocks the next battle spell. Practice and labelling pause while you're here.</p>
      <div class="row">
        {#if !app.connected.length}<button class="primary" onclick={() => app.connectWand()}>Connect wand</button>{/if}
        <button onclick={() => { app.envLog = []; app.run('reset_environment'); }}>Start afresh</button>
      </div>
    </section>
    <section class="card log scroll">
      <p class="label">{app.envLog.length ? 'What happened' : 'Things to try'}</p>
      <ul class="plain">
        {#each app.envLog as e (e.id)}<li class={{ blocked: e.blocked }}><span class="faint mono">{e.time}</span> <span class="serif">{e.spell}</span><br />{e.text}</li>
        {:else}{#each TRY as t}<li>{t}</li>{/each}{/each}
      </ul>
    </section>
  </aside>
</div>

<style>
  .page { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; height: 100%; min-height: 0; }
  .scene { position: relative; border-radius: 18px; overflow: hidden; min-height: 420px; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .caption { position: absolute; inset: auto 16px 14px; text-align: center; text-shadow: 0 1px 6px #000, 0 0 14px #000; pointer-events: none; }
  .caption h3 { font-size: 1.5rem; }
  .miss { color: var(--red); }
  aside { min-height: 0; }
  .log { flex: 1; min-height: 120px; }
  li { padding: 5px 0; color: var(--dim); }
  li .serif { color: var(--violet); font-size: 1.05rem; }
  .blocked { opacity: 0.75; }
  @media (orientation: landscape) and (max-height: 500px) { .page { grid-template-columns: minmax(0, 1fr) 230px; } .scene { min-height: 0; } aside { overflow-y: auto; } .log { flex: none; } }
  @media (max-width: 900px) and (orientation: portrait), (max-width: 900px) and (min-height: 501px) { .page { grid-template-columns: minmax(0, 1fr); height: auto; } .scene { min-height: 64dvh; } .log { max-height: 260px; } }
</style>
