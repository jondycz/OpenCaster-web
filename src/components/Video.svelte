<script lang="ts">
  // Plays videos back to back over its container; a click skips the rest.
  import { app } from '../core/app.svelte';
  let { paths, ondone }: { paths: string[]; ondone: () => void } = $props();
  let queue = $derived(paths);
  let index = $state(0);
  let src = $state<string | null>(null);

  $effect(() => { void queue; index = 0; });
  $effect(() => {
    const path = queue[index];
    let current = true;
    src = null;
    if (!path) { ondone(); return; }
    void app.url(path).then((u) => { if (current) { if (u) src = u; else index++; } });
    return () => { current = false; };
  });
</script>

{#if src}
  <button onclick={ondone} aria-label="Skip video">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video {src} autoplay playsinline onended={() => index++} onerror={() => index++}
      onloadstart={(e) => { e.currentTarget.volume = 0.7; }}></video>
  </button>
{/if}

<style>
  button { position: absolute; inset: 0; z-index: 2; padding: 0; border: 0; border-radius: inherit; background: #000 !important; overflow: hidden; animation: in 0.35s; }
  video { width: 100%; height: 100%; object-fit: contain; display: block; }
  @keyframes in { from { opacity: 0; } }
</style>
