<script lang="ts">
  import { app } from '../core/app.svelte';
  import Dialog from '../components/Dialog.svelte';
  const address = $derived(app.calibration!.address);
  const s = $derived(app.calibration!.state);
</script>

<Dialog title="Calibrate {app.label(address)}" onclose={() => app.endCalibration(false)}>
  <div class="cal">
    <p class="dim">{!s ? '' : s.done ? 'All steps done' : `Step ${s.step + 1} of ${s.steps}`}</p>
    <div class={['icon', { done: s?.done }]}>{s?.icon ?? '✦'}</div>
    <h3>{s?.title ?? 'Motion calibration'}</h3>
    <p class="text">{s?.instruction ?? 'Three quick steps, about 20 seconds.\nEach step advances on its own once the wand is held right.'}</p>
    <progress value={s?.progress ?? 0}></progress>
    <p class="text status {s?.status_kind ?? ''}" aria-live="polite">{s?.status ?? ''}</p>
  </div>
  {#snippet actions()}
    <button onclick={() => app.endCalibration(false)}>Cancel</button>
    {#if !s}<button class="primary" onclick={() => app.run('start_calibration', address)}>Begin</button>
    {:else}<button class="primary" disabled={!s.done} onclick={() => app.endCalibration(true)}>{s.done ? 'Save' : 'Waiting…'}</button>{/if}
  {/snippet}
</Dialog>

<style>
  .cal { display: grid; gap: 10px; text-align: center; }
  .icon { font-size: 3.6rem; line-height: 1.2; color: var(--blue); }
  .done { color: var(--teal); }
  h3 { font-size: 1.35rem; }
  .text { white-space: pre-line; }
  .status { min-height: 3em; color: var(--dim); } .ok { color: var(--teal); } .error { color: var(--red); } .ready { color: var(--blue); }
</style>
