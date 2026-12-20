<script lang="ts">
  import { app } from '../core/app.svelte';
  import { prefs, setPref } from '../core/prefs.svelte';
  import MediaPicker from '../components/MediaPicker.svelte';
  import SpellCard from '../components/SpellCard.svelte';
  import Trail from '../components/Trail.svelte';
  import WandStage from '../components/WandStage.svelte';
  const lastSpell = $derived(app.spell(app.last?.name));
  const need = $derived(app.hello.mastery_casts);
  const deg = 180 / Math.PI;
  const fix = (n: number, d: number) => (n >= 0 ? '+' : '') + n.toFixed(d);
</script>

<div class={['page', { diag: prefs.diagnostics }]}>
  <main>
    <div class="row bar">
      <label class="row grow"><span class="label">Practise</span>
        <select value={app.target ?? ''} onchange={(e) => app.practise(e.currentTarget.value || null)}>
          <option value="">Any spell</option>
          {#each app.spells as s (s.key)}<option>{s.name}</option>{/each}
        </select>
      </label>
      <label class="check"><input type="checkbox" checked={prefs.sound} onchange={(e) => setPref('sound', e.currentTarget.checked)} />Sound</label>
      <label class="check"><input type="checkbox" checked={prefs.video} onchange={(e) => setPref('video', e.currentTarget.checked)} />Video</label>
      <button disabled={!app.connected.some((w) => w.ready)} onclick={() => (app.dialog = { kind: 'calibrate' })}>Calibrate</button>
    </div>

    {#if app.mediaKind === 'none' && !prefs.welcomed}
      <section class="card notice">
        <div class="stack">
          <h3>Add sounds and videos</h3>
          <p class="dim">Open the Magic Caster media pack as a zip. It stays in this browser and isn't uploaded anywhere. Everything else works without it.</p>
          <MediaPicker />
        </div>
        <button class="quiet" aria-label="Dismiss" onclick={() => setPref('welcomed', true)}>✕</button>
      </section>
    {/if}

    {#if app.shown.length}
      <div class="stages" style:--cols={app.shown.length === 1 ? 1 : app.shown.length <= 4 ? 2 : 3}>
        {#each app.shown as wand (wand.address)}<WandStage {wand} />{/each}
      </div>
    {:else}
      <section class={['card empty', { guided: app.target }]}>
        {#if app.target}<Trail />{/if}
        <div class="stack">
          <h2>{app.target ? `Practise ${app.target}` : 'Connect a wand to start casting'}</h2>
          <p class="dim">Switch the wand on, press Connect wand and pick it from the list. Its name starts with MCW.</p>
          <div><button class="primary" onclick={() => app.connectWand()}>Connect wand</button></div>
        </div>
      </section>
    {/if}
  </main>

  <aside class="stack">
    <section class="card last">
      {#if app.last && lastSpell}
        <div class="art"><SpellCard spell={lastSpell} sub={app.last.pronunciation} big /></div>
        {#if app.shown.length > 1}<p class="faint">by {app.last.wand_label}</p>{/if}
        <p class="dim">{app.last.count >= need ? `Mastered, cast ${app.last.count} times` : `Cast ${app.last.count} of ${need} to master`}</p>
        <progress max={need} value={Math.min(need, app.last.count)}></progress>
      {:else}<p class="label">Last spell</p><p class="dim">Cast a spell and it appears here.</p>{/if}
    </section>
    <section class="card history scroll">
      <p class="label">Recent casts</p>
      <ul class="plain">
        {#each app.history as h (h.id)}<li class={{ ok: h.ok }}><span class="faint mono">{h.time}</span> {h.ok ? '✦' : '✗'} {h.text}</li>
        {:else}<li>Nothing yet.</li>{/each}
      </ul>
    </section>
  </aside>

  {#if prefs.diagnostics}
    <aside class="stack diagnostics">
      <section class="card">
        <p class="label">Match scores</p>
        {#if app.scores?.ranked.length}
          <table class="mono"><tbody>
            {#each app.scores.ranked as m (m.key)}
              <tr class={{ hit: m.success }}><td>{m.success ? '✓' : ''}</td><td>{m.spell}</td><td>{m.score.toFixed(3)}</td><td class="faint">/{m.threshold.toFixed(2)}</td></tr>
            {/each}
          </tbody></table>
          {#if app.scores.ranked[0].margin !== null}<p class="faint">margin ×{app.scores.ranked[0].margin.toFixed(2)}</p>{/if}
        {:else}<p class="dim">{app.scores?.message ?? 'Shown after a cast.'}</p>{/if}
      </section>
      <section class="card">
        <p class="label">Motion</p>
        {#if app.imu}
          <pre class="mono">{`a ${app.imu.slice(0, 3).map((n) => fix(n, 2)).join(' ')} g\nω ${app.imu.slice(3).map((n) => fix(n * deg, 0)).join(' ')} °/s`}</pre>
        {:else}<p class="dim">No samples yet.</p>{/if}
      </section>
      <section class="card log scroll">
        <p class="label">Events</p>
        <ul class="plain mono">{#each app.log as l (l.id)}<li><span class="faint">{l.time}</span> {l.text}</li>{/each}</ul>
      </section>
    </aside>
  {/if}
</div>

<style>
  .page { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 16px; height: 100%; min-height: 0; }
  .page.diag { grid-template-columns: minmax(0, 1fr) 260px 290px; }
  main { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
  .bar { gap: 4px 16px; }
  .bar label { flex-wrap: nowrap; }
  .stages { flex: 1; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 12px; min-height: 0; }
  .empty { flex: 1; min-height: 340px; position: relative; display: grid; place-items: center; text-align: center; }
  .empty .stack { max-width: 440px; position: relative; }
  .guided { place-items: end center; }
  .notice { display: flex; justify-content: space-between; align-items: start; gap: 12px; }
  aside { min-height: 0; }
  .last { display: grid; gap: 8px; }
  .art { aspect-ratio: 1; }
  .history { flex: 1; min-height: 130px; }
  .history li { color: var(--dim); padding: 2px 0; }
  .history li.ok { color: var(--violet); font-family: var(--serif); font-size: 1.05rem; }
  .log { flex: 1; min-height: 140px; font-size: 0.8rem; overflow-wrap: anywhere; }
  table { width: 100%; font-size: 0.82rem; border-spacing: 0; }
  td:nth-child(n + 3) { text-align: right; }
  .hit { color: var(--teal); }
  pre { margin: 4px 0 0; color: var(--blue); font-size: 0.85rem; }
  @media (max-width: 1250px) and (min-height: 501px) { .page.diag { grid-template-columns: minmax(0, 1fr) 280px; overflow-y: auto; height: auto; } .diagnostics { grid-column: 1 / -1; } }
  @media (orientation: landscape) and (max-height: 500px) {
    .page, .page.diag { grid-template-columns: minmax(0, 1fr) 200px; }
    .page.diag { overflow-y: auto; height: auto; } .diagnostics { grid-column: 1 / -1; }
    main { gap: 6px; }
    .empty { min-height: 0; }
    aside { overflow-y: auto; }
    .history { flex: none; }
  }
  @media (max-width: 900px) and (orientation: portrait), (max-width: 900px) and (min-height: 501px) {
    .bar label.grow { flex: 1 0 100%; }
    .bar select { flex: 1; }
    .page, .page.diag { grid-template-columns: minmax(0, 1fr); height: auto; }
    .stages { grid-template-columns: minmax(0, 1fr); }
    .stages > :global(*) { min-height: min(62dvh, 480px); }
    .art { aspect-ratio: 1.7; }
    .history { max-height: 240px; }
  }
</style>
