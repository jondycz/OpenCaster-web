<script lang="ts">
  import { app } from '../core/app.svelte';
  import { prefs, setPref } from '../core/prefs.svelte';
  import type { DuelSnap } from '../core/types';
  import Confetti from '../components/Confetti.svelte';
  import ElementIcon from '../components/ElementIcon.svelte';
  import ElementWheel from '../components/ElementWheel.svelte';
  import TimerRing from '../components/TimerRing.svelte';
  import SpellCard from '../components/SpellCard.svelte';
  import Trail from '../components/Trail.svelte';
  import Video from '../components/Video.svelte';

  const cfg = $derived(app.hello.duel);
  const names = $derived(app.hello.elements.names);
  const MODES: Record<string, [string, string]> = {
    race: ['Quick-draw', 'Both wizards are shown the same spell. The first to cast it wins the round; first to three wins.'],
    clash: ['Clash', 'After “Cast!” each wizard secretly casts any battle spell. The elements decide the round; first to three wins.'],
    club: ['Duelling Club', 'Turn by turn, answer each attack with a spell that beats it, or block it with a shield and attack in turn. One slip and it’s over.'],
  };
  const POOLS: Record<string, string> = { cast: "Spells you've cast", all: 'All spells' };
  const NO_ONE = '';

  let seats = $state<string[]>([]);
  let pools = $state<Record<string, number>>({});
  let setup = $state(true);
  const seatCount = $derived(prefs.duel_mode === 'club' ? cfg.club_max : 2);
  const castS = $derived(prefs.duel_cast_s[prefs.duel_mode] ?? cfg.cast_s[prefs.duel_mode]);
  const ready = $derived(app.connected.filter((w) => w.ready));
  // seats: what was picked, if still possible, else the next free wand, then the NPC
  const seated = $derived.by(() => {
    const out: string[] = [];
    for (let i = 0; i < seatCount; i++) {
      const want = seats[i];
      const free = [...ready.map((w) => w.address), cfg.npc].filter((a) => !out.includes(a));
      out.push(want === NO_ONE && i >= 2 ? NO_ONE : want && free.includes(want) ? want : i < 2 ? free[0] ?? NO_ONE : NO_ONE);
    }
    return out;
  });
  const players = $derived(seated.filter(Boolean));
  const canStart = $derived(players.length >= 2 && players.some((p) => p !== cfg.npc));

  $effect(() => { if (setup || !app.duelling) void app.call('duel_pools').then((p) => { pools = p; }); });
  $effect(() => { if (app.duelling) setup = false; });
  const pick = (i: number, value: string) => {
    const next = [...seated], other = next.indexOf(value);
    if (value && other >= 0) next[other] = next[i];
    next[i] = value;
    seats = next;
  };
  const begin = () => app.run('start_duel', players, prefs.duel_pool, prefs.duel_mode, prefs.duel_order, prefs.duel_level, castS);

  const d = $derived(app.duel);
  const label = (p: string | null | undefined) => d?.player_info.find((w) => w.address === p)?.label ?? '';
  const over = $derived(!!d && ['finished', 'cancelled'].includes(d.phase));
  const headline = $derived.by(() => {
    if (!d) return '';
    if (d.phase === 'intro') return 'Wands at the ready';
    if (d.phase === 'countdown') return String(d.count);
    if (d.phase === 'finished') return d.winner ? `${label(d.winner)} wins the duel!` : 'No winner this time';
    if (d.phase === 'cancelled') return 'Duel ended';
    if (d.phase === 'result') return d.mode === 'club' ? `${label(d.loser)} slips up` : d.round_winner ? `${label(d.round_winner)} takes the round` : 'No point';
    if (d.mode === 'club') return `${label(d.turn)}: ${d.turn_kind === 'counter' ? 'answer it!' : 'attack!'}`;
    return d.overtime ? 'Finishing…' : 'Cast!';
  });
  const shownSpell = $derived(d && (d.mode === 'club' ? d.incoming ?? (d.phase === 'racing' ? null : d.chain?.at(-1)?.spell) : d.mode === 'race' ? d.spell : null));
  const answers = $derived(d?.mode === 'club' && d.phase === 'racing' && d.incoming_element
    ? Object.entries(app.hello.elements.beats).filter(([, loses]) => d.incoming_element! in loses).map(([e]) => e) : []);
  const wheel = $derived(!!d && d.mode !== 'race' && ['countdown', 'racing'].includes(d.phase) && !shownSpell);

  let left = $state(0);
  const urgent = $derived(left * (d?.window_s ?? d?.cast_s ?? 0) < 1.5);
  $effect(() => {
    const total = (d?.window_s ?? d?.cast_s ?? 0) * 1000, from = app.duelAt;
    if (d?.phase !== 'racing' || !total) return;
    let id = 0;
    const tick = () => { left = Math.max(0, 1 - (performance.now() - from) / total); id = requestAnimationFrame(tick); };
    tick();
    return () => cancelAnimationFrame(id);
  });
  const result = (s: DuelSnap, p: string) => s.mode === 'clash' && s.picks?.[p];
</script>

{#if setup || !d}
  <div class="setup stack">
    <h2>Wizard's Duel</h2>
    <div class="segmented" role="group" aria-label="Duel mode">
      {#each cfg.modes as m}<button aria-pressed={prefs.duel_mode === m} onclick={() => setPref('duel_mode', m)}>{MODES[m]?.[0] ?? m}</button>{/each}
    </div>
    <p class="dim rules">{MODES[prefs.duel_mode]?.[1]}</p>
    <section class="card form">
      {#each seated as who, i}
        {const w = $derived(app.wands[who])}
        <label for="seat{i}">Wizard {i + 1}</label>
        <div class="row seat"><i style:background={w?.color ?? (who ? '#b8c2d6' : 'transparent')}></i>
          <select id="seat{i}" value={who} onchange={(e) => pick(i, e.currentTarget.value)}>
            {#if i >= 2 || !who}<option value="">no one</option>{/if}
            {#each ready as r (r.address)}<option value={r.address}>{r.label}</option>{/each}
            <option value={cfg.npc}>NPC, a computer wizard</option>
          </select></div>
      {/each}
      {#if players.includes(cfg.npc)}
        <span>NPC skill</span>
        <div class="segmented" role="group" aria-label="NPC skill">
          {#each cfg.levels as l}<button class="cap" aria-pressed={prefs.duel_level === l} onclick={() => setPref('duel_level', l)}>{l}</button>{/each}</div>
      {/if}
      {#if prefs.duel_mode === 'race'}
        <label for="pool">Spells</label>
        <div><select id="pool" value={prefs.duel_pool} onchange={(e) => setPref('duel_pool', e.currentTarget.value)}>
          {#each cfg.pools as p}<option value={p}>{POOLS[p] ?? p} ({pools[p] ?? '…'})</option>{/each}</select></div>
      {:else if prefs.duel_mode === 'club'}
        <span>Who answers</span>
        <div class="segmented" role="group" aria-label="Who answers">
          {#each cfg.orders as o}<button aria-pressed={prefs.duel_order === o} onclick={() => setPref('duel_order', o)}>{o === 'random' ? 'Random' : 'In order'}</button>{/each}</div>
      {/if}
      <label for="cast_s">Seconds to cast</label>
      <div><input id="cast_s" type="number" min={cfg.cast_s_range[0]} max={cfg.cast_s_range[1]} value={castS}
        onchange={(e) => setPref('duel_cast_s', { ...prefs.duel_cast_s, [prefs.duel_mode]: Math.min(cfg.cast_s_range[1], Math.max(cfg.cast_s_range[0], +e.currentTarget.value || cfg.cast_s[prefs.duel_mode])) })} /></div>
    </section>
    <div class="row">
      <button class="primary" disabled={!canStart} onclick={begin}>Begin the duel</button>
      {#if !ready.length}<button onclick={() => app.connectWand()}>Connect wand</button><span class="dim">A duel needs at least one wand.</span>{/if}
    </div>
    {#if prefs.duel_mode !== 'race'}
      <section class="card">
        <table>
          <thead><tr><th>Element</th><th>Beats</th><th>Spells</th></tr></thead>
          <tbody>{#each Object.entries(app.hello.elements.spells) as [e, list]}
            <tr><th scope="row" class="elements"><ElementIcon element={e} />{names[e]}</th><td>{Object.keys(app.hello.elements.beats[e] ?? {}).map((x) => names[x]).join(', ') || 'blocks everything'}</td><td class="dim">{list.join(', ')}</td></tr>
          {/each}</tbody>
        </table>
      </section>
    {/if}
  </div>
{:else}
  <div class="arena">
    <div class="centre card">
      <h2 class={{ count: d.phase === 'countdown' }} aria-live="assertive">{headline}</h2>
      {#if d.mode !== 'club'}<p class="dim">Round {d.round}, first to {d.wins_needed}</p>{/if}
      {#if shownSpell && app.spell(shownSpell) && d.phase !== 'countdown' && d.phase !== 'intro'}
        <div class="spell">{#if d.phase === 'racing'}<TimerRing {left} {urgent} />{/if}<SpellCard spell={app.spell(shownSpell)!} sub={d.mode === 'race' ? app.spell(shownSpell)!.pronunciation : names[app.spell(shownSpell)!.element ?? ''] ?? ''} /></div>
      {/if}
      {#if wheel}<div class="wheel"><ElementWheel />{#if d.phase === 'racing'}<TimerRing {left} {urgent} round />{/if}</div>{/if}
      {#if answers.length}<p class="elements">Beaten by {#each answers as e, i}{i ? ' or ' : ''}<ElementIcon element={e} />{names[e]}{/each}</p>{/if}
      {#if d.line}<p class="dim">{d.line}</p>{/if}
      {#if d.mode === 'club' && d.chain?.length}<p class="faint elements">Rally: {#each d.chain as c, i}{i ? ' › ' : ''}{#if app.spell(c.spell)?.element}<ElementIcon element={app.spell(c.spell)!.element!} />{/if}{c.spell}{/each}</p>{/if}
      <div class="row actions">
        {#if over}
          <button class="primary" disabled={!canStart} onclick={begin}>Rematch</button><button onclick={() => (setup = true)}>Change the duel</button>
        {:else}
          {#if d.mode === 'race' && d.phase === 'racing'}<button onclick={() => app.run('skip_round')}>Skip spell</button>{/if}
          <button class="danger" onclick={() => app.run('cancel_duel')}>End duel</button>
        {/if}
      </div>
      {#if d.phase === 'finished' && d.winner && !app.duelVideos.length}
        <Confetti colors={[app.wands[d.winner]?.color ?? d.player_info.find((w) => w.address === d.winner)?.color ?? '#e6c46f', '#e6c46f', '#ffffff', '#b49cff']} />
      {/if}
      {#if app.duelVideos.length}<Video paths={app.duelVideos} ondone={() => (app.duelVideos = [])} />{/if}
    </div>
    <div class="players">
      {#each d.player_info as w (w.address)}
        {const stage = $derived(app.stage(w.address))}
        {const pickd = $derived(result(d, w.address))}
        <section class={['card player', { turn: d.phase === 'racing' && d.turn === w.address, won: (over ? d.winner : d.round_winner) === w.address }]} style:--wand={w.color}>
          <header class="row"><i style:background={w.color}></i><strong class="serif grow">{w.label}</strong>
            {#if d.mode !== 'club'}<span class="score" aria-label="{d.scores[w.address]} rounds won">{#each Array(d.wins_needed) as _, i}<b class={{ got: i < d.scores[w.address] }}></b>{/each}</span>{/if}
          </header>
          <div class="view">
            {#if pickd && app.spell(pickd)}<SpellCard spell={app.spell(pickd)!} sub={names[app.spell(pickd)!.element ?? ''] ?? ''} />
            {:else}<Trail {stage} accent={w.color} guide={false} />{/if}
          </div>
          <p class={['note', { bad: stage.tone === 'bad' }]}>{d.locked?.includes(w.address) && d.phase === 'racing' ? 'Spell chosen' : stage.live && !over ? 'Casting…' : stage.tone === 'gold' ? '' : stage.title}</p>
        </section>
      {/each}
    </div>
  </div>
{/if}

<style>
  .setup { max-width: 720px; gap: 14px; }
  .setup > .segmented { align-self: start; }
  .rules { max-width: 62ch; }
  .form { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px 20px; align-items: center; }
  i { width: 14px; height: 14px; border-radius: 50%; flex: none; }
  .seat { flex-wrap: nowrap; }
  .seat select { flex: 1; min-width: 0; }
  .cap { text-transform: capitalize; }
  input[type='number'] { width: 90px; }
  table { border-spacing: 0; width: 100%; } th, td { text-align: left; vertical-align: top; padding: 7px 14px 7px 0; } thead th { color: var(--dim); font-size: 0.87rem; } tbody th { color: var(--gold); font-weight: 400; white-space: nowrap; }
  .arena { display: grid; grid-template-columns: minmax(280px, 360px) minmax(0, 1fr); gap: 16px; height: 100%; min-height: 0; }
  .centre { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; min-height: 380px; }
  .centre h2 { font-size: 1.8rem; } .centre h2.count { font-size: 5.5rem; line-height: 1; }
  .spell { position: relative; width: min(230px, 70%); aspect-ratio: 0.9; margin: 10px; }
  .wheel { position: relative; width: min(260px, 75%); aspect-ratio: 1; margin: 10px; }
  .elements > :global(svg) { width: 1.25em; height: 1.25em; vertical-align: -0.25em; margin-right: 0.3em; }
  .actions { justify-content: center; }
  .players { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; min-height: 0; }
  .player { display: flex; flex-direction: column; gap: 6px; min-height: 230px; transition: border-color 0.2s, box-shadow 0.2s; }
  .turn { border-color: var(--gold); box-shadow: 0 0 22px rgb(230 196 111 / 0.3); } .won { border-color: var(--teal); }
  .view { position: relative; flex: 1; min-height: 140px; }
  .note { min-height: 1.5em; text-align: center; color: var(--dim); } .bad { color: var(--red); }
  .score { display: flex; gap: 5px; } .score b { width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid var(--gold); } .score .got { background: var(--gold); }
  @media (max-width: 900px) and (orientation: portrait), (max-width: 900px) and (min-height: 501px) {
    .arena { grid-template-columns: minmax(0, 1fr); height: auto; }
    .centre { min-height: 0; gap: 8px; padding-block: 12px; }
    .spell { width: 136px; } .wheel { width: 220px; }
    .players { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .arena { grid-template-columns: 250px minmax(0, 1fr); gap: 10px; }
    .centre { min-height: 0; gap: 6px; padding: 8px 12px; overflow-y: auto; justify-content: safe center; }
    .centre h2 { font-size: 1.3rem; } .centre h2.count { font-size: 4rem; }
    .spell { width: 112px; flex: none; } .wheel { width: 170px; flex: none; }
    .players { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
    .player { min-height: 0; padding: 8px 12px; } .view { min-height: 90px; }
  }
</style>
