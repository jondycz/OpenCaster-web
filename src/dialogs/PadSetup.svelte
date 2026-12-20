<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../core/app.svelte';
  import Dialog from '../components/Dialog.svelte';
  let { address }: { address: string } = $props();
  const setup = $derived(app.padSetup);
  const pads = $derived(app.stages[address]?.pads ?? 0);
  onMount(() => app.beginPads(address));
</script>

<Dialog title="Set up {app.label(address)}" onclose={() => app.endPads()}>
  <div class="setup">
    <p class="dim">Step {setup.step === 'tip' ? 1 : 2} of 2</p>
    {#if setup.step === 'tip'}
      <h3>Hold the wand by its tip</h3>
      <p>Keep your hands off the four touch pads, so the wand learns how they read when nobody touches them.</p>
    {:else}
      <h3>Now hold it as you do to cast</h3>
      <p>Put your fingers on all four pads. Each one lights up when the wand notices you.</p>
      <div class="pads" role="group" aria-label="Pads noticed">
        {#each [0, 1, 2, 3] as i}<i class={{ on: pads & (1 << i) }}></i>{/each}
      </div>
    {/if}
    <p class={['note', { bad: setup.problem }]} aria-live="polite">{setup.busy ? (setup.step === 'tip' ? 'Keep holding the tip…' : 'Checking the pads, keep holding…') : setup.problem}</p>
  </div>
  {#snippet actions()}
    {#if setup.step === 'tip'}
      <button onclick={() => app.endPads()}>Skip</button>
      <button class="primary" disabled={setup.busy} onclick={() => app.learnPads(address)}>I'm holding the tip</button>
    {:else}
      <button disabled={setup.busy} onclick={() => app.restartPads()}>Start over</button>
      <button class="primary" disabled={setup.busy} onclick={() => app.checkPads(address)}>I'm holding it</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .setup { display: grid; gap: 10px; text-align: center; }
  h3 { font-size: 1.35rem; }
  .pads { display: flex; justify-content: center; gap: 18px; padding: 12px 0; }
  i { width: 34px; height: 34px; border-radius: 50%; border: 2px solid var(--faint); transition: background 0.12s; }
  i.on { background: var(--teal); border-color: var(--teal); box-shadow: 0 0 14px var(--teal); }
  .note { min-height: 3em; color: var(--dim); } .bad { color: var(--red); }
</style>
