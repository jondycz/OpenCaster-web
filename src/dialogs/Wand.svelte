<script lang="ts">
  import { app } from '../core/app.svelte';
  import Dialog from '../components/Dialog.svelte';
  let { address }: { address: string } = $props();
  const wand = $derived(app.wands[address]);
</script>

{#if wand}
  <Dialog title={wand.label} onclose={() => (app.dialog = null)}>
    <div class="stack">
      <p class="dim">{wand.name}{wand.battery !== null ? `, battery ${wand.battery}%` : ''}{wand.connected ? '' : ', reconnecting…'}</p>
      <div class="row"><label class="label grow" for="nick">Nickname</label>
        <input id="nick" type="text" maxlength="30" value={wand.nickname} placeholder={wand.name} onchange={(e) => app.run('set_nickname', address, e.currentTarget.value)} /></div>
      <div class="row"><label class="label grow" for="wcolour">Colour</label>
        <input id="wcolour" type="color" value={wand.color} onchange={(e) => app.run('set_wand_color', address, e.currentTarget.value)} />
        <button class="quiet" disabled={!wand.own_color} onclick={() => app.run('set_wand_color', address, null)}>Use default</button></div>
      <label class="check"><input type="checkbox" checked={!!wand.display_mode} onchange={(e) => app.run('set_display_mode', address, e.currentTarget.checked)} />Display mode</label>
      <p class="faint">Glows in its colour after connecting, until its pads are pressed.</p>
      <div class="row"><span class="label grow">Touch pads</span>
        <button disabled={!wand.ready} onclick={() => app.setUpPads(address)}>Set up pads…</button></div>
      <p class="faint">For pads that miss your fingers or light up by themselves.</p>
    </div>
    {#snippet actions()}
      <button class="danger" onclick={() => { app.run('disconnect', address); app.dialog = null; }}>Disconnect</button>
      <button disabled={!wand.ready} onclick={() => app.startCalibration(address)}>Calibrate motion…</button>
    {/snippet}
  </Dialog>
{/if}
