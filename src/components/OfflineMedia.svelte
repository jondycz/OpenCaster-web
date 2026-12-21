<script lang="ts">
  import { offline } from '../core/offline.svelte';
  const mb = (bytes: number) => Math.ceil(bytes / 1e6);
</script>

{#if offline.supported && offline.total}
  {#if offline.busy}
    <p class="dim">Downloading to this device… {mb(offline.have)} of {mb(offline.total)} MB</p>
    <progress value={offline.have / offline.total}></progress>
    <div class="row"><button onclick={() => offline.cancel()}>Stop</button></div>
  {:else if offline.complete}
    <div class="row"><span class="dim grow">Downloaded to this device ({mb(offline.total)} MB), so they also work offline.</span>
      <button class="quiet danger" onclick={() => offline.remove()}>Remove</button></div>
  {:else}
    {#if offline.waiting}<p class="dim">They download by themselves once you're off mobile data.</p>{/if}
    {#if offline.problem}<p class="problem" role="alert">{offline.problem}</p>{/if}
    <div class="row">
      <button onclick={() => offline.download()}>{offline.have ? 'Continue download' : 'Download for offline use'} ({mb(offline.total - offline.have)} MB)</button>
      {#if offline.have}<button class="quiet danger" onclick={() => offline.remove()}>Remove</button>{/if}
    </div>
  {/if}
{/if}

<style>
  .problem { color: var(--red); }
</style>
