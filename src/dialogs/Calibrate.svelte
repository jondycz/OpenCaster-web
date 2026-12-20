<script lang="ts">
  import { app } from '../core/app.svelte';
  import Dialog from '../components/Dialog.svelte';
  const wands = $derived(app.connected.filter((w) => w.ready));
</script>

<Dialog title="Calibrate" onclose={() => (app.dialog = null)}>
  <div class="stack">
    {#each wands as w (w.address)}
      <div class="row"><span class="label grow">{w.label}</span>
        <button onclick={() => app.setUpPads(w.address)}>Touch pads</button>
        <button onclick={() => app.startCalibration(w.address)}>Motion</button></div>
    {:else}<p class="dim">Connect a wand first.</p>{/each}
    <p class="faint">Touch pads: when the wand misses your fingers, or thinks it's held when it isn't. Motion: when the trail drifts or doesn't follow your hand.</p>
  </div>
</Dialog>
