<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, onclose, children, actions }: { title: string; onclose: () => void; children: Snippet; actions?: Snippet } = $props();
  let el: HTMLDialogElement;
  $effect(() => { el.showModal(); });
</script>

<dialog bind:this={el} {onclose} onclick={(e) => { if (e.target === el) el.close(); }} aria-label={title}>
  <div class="inner">
    <header><h2>{title}</h2><button class="quiet" onclick={() => el.close()} aria-label="Close">✕</button></header>
    <div class="body scroll">{@render children()}</div>
    {#if actions}<footer class="row">{@render actions()}</footer>{/if}
  </div>
</dialog>

<style>
  dialog { color: var(--text); background: #1a1233; border: 1px solid var(--border); border-radius: 20px; padding: 0; width: min(560px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); }
  dialog::backdrop { background: rgb(4 3 14 / 0.72); }
  .inner { display: flex; flex-direction: column; max-height: calc(100dvh - 26px); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 14px 12px 6px 24px; }
  .body { padding: 6px 24px 22px; }
  footer { justify-content: flex-end; padding: 12px 24px 18px; border-top: 1px solid var(--border); }
</style>
