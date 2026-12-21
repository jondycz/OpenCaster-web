<script lang="ts">
  import { app } from '../core/app.svelte';
  import { prefs, setPref } from '../core/prefs.svelte';
  import { pwa } from '../core/pwa.svelte';
  import Choices from '../components/Choices.svelte';
  import Dialog from '../components/Dialog.svelte';
  import MediaPicker from '../components/MediaPicker.svelte';
  import OfflineMedia from '../components/OfflineMedia.svelte';
  import Video from '../components/Video.svelte';
  let preview = $state.raw<string[]>([]);
  let chosen = $state.raw<File[]>([]);
  let importError = $state('');
  let importing = $state(false);
  let casts = $state(0);
  let input: HTMLInputElement;
  void app.call<number>('cast_count').then((n) => { casts = n; });
  const remembers = 'bluetooth' in navigator && 'getDevices' in navigator.bluetooth;
  const doImport = async () => {
    importing = true;
    importError = '';
    try { await app.importAll(chosen); }
    catch (e) { importError = e instanceof Error ? e.message : String(e); importing = false; chosen = []; }
  };
  const MEDIA: ['mishaps' | 'cast_loop' | 'wand_awake', string][] = [
    ['mishaps', 'Mishap videos after failed casts'], ['cast_loop', 'Wand movement sound while casting'], ['wand_awake', 'Sound when a wand connects']];
</script>

<Dialog title="Settings" onclose={() => (app.dialog = null)}>
  <div class="sections">
    {#if app.ble !== 'ok'}
      <section class="warn">
        <h3>Wands can't connect here</h3>
        {#if app.ble === 'insecure'}<p>Browsers only allow Bluetooth on secure pages. Open this app over <b>https://</b>, or at <b>http://localhost</b> on the computer running it.</p>
        {:else}<p>This browser has no Web Bluetooth. Use Chrome or Edge on Windows, macOS, ChromeOS or Android.</p>{/if}
      </section>
    {/if}

    <section>
      <h3>Wands</h3>
      <div class="row"><label class="label grow" for="colour">Default wand colour</label>
        <input id="colour" type="color" value={app.settings.default_color} onchange={(e) => app.run('set_default_color', e.currentTarget.value)} />
        <button class="quiet" onclick={() => app.run('set_default_color', '#0000FF')}>Reset to blue</button></div>
      <div class="row"><span class="label grow">Magic Caster box</span>
        <button disabled={app.ble !== 'ok'} onclick={() => app.connectWand('box')}>Connect box</button></div>
      <Choices house patronus onpreview={(p) => (preview = [p])} />
      {#if preview.length}<div class="preview"><Video paths={preview} ondone={() => (preview = [])} /></div>{/if}
      <label class="check"><input type="checkbox" checked={app.settings.passive_mode} onchange={(e) => app.run('set_passive_mode', e.currentTarget.checked)} />Passive mode</label>
      <label class="check"><input type="checkbox" checked={prefs.pad_setup} onchange={(e) => setPref('pad_setup', e.currentTarget.checked)} />Set up the touch pads when a new wand connects</label>
      <p class="faint">Passive mode keeps connecting every wand and box you've allowed in this browser, also after they've been off.
        {#if app.ble === 'ok' && !remembers}This browser forgets allowed wands when the page closes, so press Connect wand once each time.{/if}</p>
    </section>

    <section>
      <h3>Sounds and videos</h3>
      {#if app.mediaKind === 'server'}<p class="dim">Provided by this server's media folder.</p>
        <OfflineMedia />
      {:else}
        <p class="dim">{app.mediaKind === 'zip' ? 'Playing from the zip kept in this browser.' : "Open the media pack as a zip for casting sounds and videos. It stays in this browser and isn't uploaded."}</p>
        <MediaPicker />
      {/if}
      {#each MEDIA as [key, text]}<label class="check"><input type="checkbox" checked={prefs[key]} onchange={(e) => setPref(key, e.currentTarget.checked)} />{text}</label>{/each}
    </section>

    <section>
      <h3>Progress and settings</h3>
      <p class="dim">Everything is saved in this browser only: mastery, wand colours and calibration, {casts} labelled {casts === 1 ? 'cast' : 'casts'} and these settings. Export them as a zip to back them up or move them to another device. The zip also works with the desktop app: unpack it into the OpenCaster folder, or import that folder's files here.</p>
      {#if chosen.length}
        <p>Replace what's saved here with <b>{chosen.map((f) => f.name).join(', ')}</b>? This can't be undone.</p>
        <div class="row"><button class="primary" disabled={importing} onclick={doImport}>Replace and restart</button><button disabled={importing} onclick={() => (chosen = [])}>Cancel</button></div>
      {:else}
        <div class="row"><button onclick={() => app.exportAll()}>Export</button><button onclick={() => input.click()}>Import…</button>
          <button class="quiet" disabled={!casts} onclick={() => app.exportCasts()}>Export casts only</button></div>
      {/if}
      <label class="check"><input type="checkbox" checked={prefs.collect_casts} onchange={(e) => app.setLabelling(e.currentTarget.checked)} />Collect casts for tuning recognition (asks what each one was)</label>
      {#if importError}<p class="error" role="alert">Nothing was changed. {importError}</p>{/if}
      <input bind:this={input} type="file" multiple hidden accept=".zip,.json,.jsonl" onchange={(e) => { importError = ''; chosen = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; }} />
    </section>

    <section>
      <h3>App</h3>
      {#if pwa.installable}<div class="row"><span class="dim grow">Install OpenCaster to open it like any other app, also offline.</span><button onclick={() => pwa.install()}>Install</button></div>{/if}
      <label class="check"><input type="checkbox" checked={prefs.diagnostics} onchange={(e) => app.setDiagnostics(e.currentTarget.checked)} />Diagnostics on the Cast page</label>
      <div class="row"><button onclick={() => app.copyLog()}>Copy log</button><a href="./test.html">Wand test page</a></div>
      <p class="faint">OpenCaster core {app.version}. An unofficial project, not affiliated with Warner Bros.
        <a href="https://github.com/Blues-Hailfire/OpenCaster" target="_blank" rel="noreferrer">OpenCaster on GitHub</a></p>
    </section>
  </div>
</Dialog>

<style>
  .sections { display: grid; gap: 24px; }
  .preview { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; }
  section { display: grid; gap: 8px; }
  h3 { color: var(--gold); font-size: 1.15rem; }
  .warn { background: rgb(251 138 155 / 0.12); border: 1px solid var(--red); border-radius: 12px; padding: 12px 16px; }
  .warn h3, .error { color: var(--red); }
</style>
