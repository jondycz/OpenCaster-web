<script lang="ts">
  import { app, type Page } from './core/app.svelte';
  import { pwa } from './core/pwa.svelte';
  import Calibrate from './dialogs/Calibrate.svelte';
  import Calibration from './dialogs/Calibration.svelte';
  import PadSetup from './dialogs/PadSetup.svelte';
  import Settings from './dialogs/Settings.svelte';
  import Wand from './dialogs/Wand.svelte';
  import Cast from './pages/Cast.svelte';
  import Duel from './pages/Duel.svelte';
  import Environment from './pages/Environment.svelte';
  import Spellbook from './pages/Spellbook.svelte';
  const PAGES: [Page, string][] = [['cast', 'Cast'], ['spellbook', 'Spellbook'], ['duel', 'Duel'], ['environment', 'Environment']];
  const spare = $derived(Object.entries(app.found).filter(([a]) => !app.wands[a]?.connected && !app.wands[a]?.wanted));
  const boxes = $derived(Object.keys(app.boxes).length);
  let content = $state<HTMLElement>();
  $effect(() => { void app.page; content?.scrollTo(0, 0); });
</script>

{#if app.phase === 'ready'}
  <div class="shell">
    <header>
      <div class={['brand', { busy: app.shown.length }]}><img src="./icons/icon-192.png" alt="" width="34" height="34" /><h1>OpenCaster</h1></div>
      <nav aria-label="Pages">
        {#each PAGES as [id, name]}<button aria-current={app.page === id ? 'page' : undefined} onclick={() => app.show(id)}>{name}</button>{/each}
      </nav>
      <div class="row wands">
        {#each app.shown as w (w.address)}
          <button class="pill" onclick={() => (app.dialog = { kind: 'wand', address: w.address })} title="Wand settings">
            <i style:background={w.connected ? w.color : '#fbbf24'}></i>{w.label}{#if w.battery !== null}<span class="dim long">{w.battery}%</span>{/if}</button>
        {/each}
        {#if boxes}<span class="dim">{boxes} {boxes === 1 ? 'box' : 'boxes'}</span>{/if}
        {#each spare as [address, name] (address)}<button class="pill" onclick={() => app.run('connect', address)}>Connect {name}</button>{/each}
        <button class={{ primary: !app.shown.length }} onclick={() => app.connectWand()}>{app.shown.length ? 'Add wand' : 'Connect wand'}</button>
        <button onclick={() => app.connectWand('box')}>Add box</button>
        <button aria-label="Settings" title="Settings" onclick={() => (app.dialog = { kind: 'settings' })}>⚙</button>
      </div>
    </header>
    <div class="content scroll" bind:this={content}>
      {#if app.page === 'cast'}<Cast />{:else if app.page === 'spellbook'}<Spellbook />{:else if app.page === 'duel'}<Duel />{:else}<Environment />{/if}
    </div>
    <footer class="faint"><span class="grow" role="status">{app.status}</span>
      {#if pwa.update}<button onclick={() => pwa.applyUpdate()}>Update ready, restart</button>{/if}</footer>
  </div>
  {#if app.calibration}<Calibration />{:else if app.dialog?.kind === 'settings'}<Settings />{:else if app.dialog?.kind === 'calibrate'}<Calibrate />{:else if app.dialog?.kind === 'wand'}<Wand address={app.dialog.address} />{:else if app.padQueue.length}{#key app.padQueue[0]}<PadSetup address={app.padQueue[0]} />{/key}{/if}
  {#if app.toast}<div class={['toast', { bad: app.toast.bad }]} role="alert">{app.toast.text}</div>{/if}
{:else}
  <div class="splash">
    <img src="./icons/icon-192.png" alt="" width="96" height="96" class={{ spin: app.phase === 'starting' }} />
    <h1>OpenCaster</h1>
    {#if app.phase === 'starting'}<p class="dim" role="status">{app.progressText}</p><p class="faint">The first start downloads about 30 MB.</p>
    {:else if app.phase === 'elsewhere'}<p>OpenCaster is already open in another tab or window. Only one can hold your wands.</p><button class="primary" onclick={() => location.reload()}>Try again</button>
    {:else}<p>OpenCaster couldn't start: {app.error}</p><button class="primary" onclick={() => location.reload()}>Try again</button>{/if}
  </div>
{/if}

<style>
  .shell { height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left); }
  header { display: flex; align-items: center; gap: 10px 22px; padding: 12px 22px; flex-wrap: wrap; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand img { border-radius: 8px; }
  h1 { font-size: 1.6rem; color: var(--gold); }
  nav { display: flex; }
  nav button { background: none; border: 0; border-radius: 0; color: var(--dim); border-bottom: 2px solid transparent; }
  nav button:hover { color: var(--text); background: none !important; }
  nav [aria-current] { color: var(--text); border-bottom-color: var(--gold); }
  .wands { margin-left: auto; gap: 8px; justify-content: flex-end; }
  .pill { border-radius: 20px; display: inline-flex; align-items: center; gap: 8px; }
  .pill i { width: 10px; height: 10px; border-radius: 50%; }
  .content { padding: 4px 22px 14px; }
  footer { display: flex; align-items: center; min-height: 32px; padding: 2px 22px 8px; }
  .toast { position: fixed; left: 50%; bottom: 60px; translate: -50%; max-width: min(560px, calc(100vw - 32px)); padding: 12px 20px; border-radius: 14px; background: #2c2050; border: 1px solid var(--border); box-shadow: 0 8px 30px rgb(0 0 0 / 0.5); z-index: 10; }
  .toast.bad { border-color: var(--red); }
  .splash { height: 100dvh; display: grid; place-content: center; justify-items: center; gap: 14px; text-align: center; padding: 24px; }
  .splash img { border-radius: 22px; }
  .spin { animation: glow 2s ease-in-out infinite alternate; }
  @keyframes glow { to { filter: drop-shadow(0 0 22px var(--violet)); } }
  /* Phones: one header row, with the wands scrolling sideways if there are many */
  @media (max-width: 720px) and (orientation: portrait), (max-width: 720px) and (min-height: 501px), (orientation: landscape) and (max-height: 500px) {
    header { padding: 10px 14px; flex-wrap: nowrap; }
    .brand { flex: none; }
    .brand h1, .long { display: none; }
    .wands button { padding-inline: 11px; }
    .wands { flex-wrap: nowrap; justify-content: flex-start; min-width: 0; overflow-x: auto; scrollbar-width: none; }
    .wands > * { flex: none; }
  }
  @media (max-width: 480px) { .brand.busy { display: none; } }
  @media (orientation: landscape) and (max-height: 500px) {
    header { padding: 4px 14px; gap: 8px; }
    .content { padding: 4px 14px 6px; }
    footer { min-height: 22px; padding: 0 14px 4px; }
    .toast { bottom: 30px; }
  }
  @media (max-width: 720px) and (orientation: portrait), (max-width: 720px) and (min-height: 501px) {
    .content { padding: 4px 14px 14px; }
    nav { position: fixed; inset: auto 0 0; z-index: 5; background: #120b27; border-top: 1px solid var(--border); padding-bottom: env(safe-area-inset-bottom); }
    nav button { flex: 1; min-height: 54px; padding: 0 4px; border-bottom: 0; border-top: 2px solid transparent; }
    nav [aria-current] { border-top-color: var(--gold); }
    footer { padding: 2px 14px 6px; margin-bottom: calc(56px + env(safe-area-inset-bottom)); }
    .toast { bottom: 110px; }
  }
</style>
