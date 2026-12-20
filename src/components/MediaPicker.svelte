<script lang="ts">
  // Hidden when the server provides the media folder.
  import { app } from '../core/app.svelte';
  const pack = $derived(app.hello.media_pack);
  let input: HTMLInputElement;
</script>

{#if app.mediaBusy !== null}
  <p class="dim">Copying the media pack into this browser… {Math.round(app.mediaBusy * 100)}%</p>
  <progress value={app.mediaBusy}></progress>
{:else}
  <div class="row">
    <button onclick={() => input.click()}>{app.mediaKind === 'zip' ? 'Open another zip' : 'Open media zip'}</button>
    {#if app.mediaKind === 'zip'}<button class="quiet danger" onclick={() => app.removeMedia()}>Remove</button>
    {:else if pack}<a href={pack.url} rel="noreferrer">Get the media pack ({Math.round(pack.size / 1e6)} MB)</a>{/if}
  </div>
{/if}
<input bind:this={input} type="file" accept=".zip,application/zip" hidden
  onchange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void app.openMediaZip(f); e.currentTarget.value = ''; }} />
