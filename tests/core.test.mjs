// Contract test: the upstream core, unmodified, on our bleak shim and host, in Pyodide.
// Run it after every core update (npm run update-core does).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { loadPyodide } from 'pyodide';
import { boot } from '../src/core/boot.ts';
import { BATTERY, NOTIFY, PACKET_MS, castPackets, imuPackets, pads, still, turn } from './fake-wand.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEVICE = 'browser-device-id';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MEDIA = {
  files: ['a/sfx_lumos_cast_01.mp3', 'a/sfx_lumos_maxima_cast_01.mp3', 'lumos_video_payoff.mp4',
    'sfx_patronus_snowyowl.mp4', 'spellcasting_mishap_1.mp4'],
  spellbook: JSON.stringify({ spells: [
    { spell_name: 'Lumos', pronunciation: 'LOO-mos', difficulty: 0, description: 'Light | Makes light',
      config_wand: { macros_payoff: [[{ command: 'changeled', group: 0, color: 'FFC864', duration: 1 }]] } },
  ] }),
};

let host, events = [], writes = [], links = 0;
const of = (name) => events.filter((e) => e.name === name);
async function until(check, what, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) { const v = check(); if (v) return v; }
  assert.fail(`timed out waiting for ${what}; last events: ${events.slice(-8).map((e) => e.name)}`);
}
async function send(packets, pace = 0) {
  for (const p of packets) { host.notified(DEVICE, NOTIFY, p); await sleep(p[0] === 0x2c ? pace : 0); }
}
const outline = (name) => host.hello.library.spells.find((s) => s.name === name).outline;
const cast = (name) => send(castPackets(outline(name)), PACKET_MS);

before(async () => {
  const py = await loadPyodide({ packageCacheDir: path.join(ROOT, 'public/pyodide') });
  const info = JSON.parse(await readFile(path.join(ROOT, 'public/core/core.json'), 'utf8'));
  await py.loadPackage(info.packages, { messageCallback: () => {} });
  py.FS.mkdirTree('/data');
  py.FS.writeFile('/data/wand_profiles.json', JSON.stringify({     // as the desktop app saves it
    'F4:13:51:BC:7E:17': { name: 'MCW-7E17', last_connected: '2026-12-18T14:41:43', color: '#FF0000' } }));
  const zip = await readFile(path.join(ROOT, 'public/core/core.zip'));
  host = await boot(py, zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length), MEDIA, {
    connect: async () => { links++; }, disconnect: async () => {},
    write: async (_id, _uuid, data) => { writes.push([...data]); },
    read: async () => Uint8Array.of(80), startNotify: async () => {}, stopNotify: async () => {},
  }, (name, args) => events.push({ name, args: JSON.parse(args) }));
}, { timeout: 120_000 });

after(() => setTimeout(() => process.exit(), 100).unref());

test('the core starts, with spells and media matched by name', () => {
  const { spells, media } = host.hello.library;
  assert.ok(spells.length >= 50);
  const lumos = spells.find((s) => s.name === 'Lumos');
  assert.deepEqual(lumos.sounds, ['a/sfx_lumos_cast_01.mp3', 'a/sfx_lumos_maxima_cast_01.mp3'].slice(0, lumos.sounds.length));
  assert.equal(lumos.video, 'lumos_video_payoff.mp4');
  assert.deepEqual(media.patronuses, { 'Snowy Owl': 'sfx_patronus_snowyowl.mp4' });
  assert.deepEqual(host.hello.ble.prefixes, ['MCW', 'MCB']);
});

test('the media folder that comes with the core is used until another replaces it', () => {
  assert.equal(host.hello.library.spells.filter((s) => s.description).length, 1);   // only MEDIA's own
  host.setMedia(null);
  try {
    const { spells, media } = of('library').at(-1).args[0];
    assert.ok(spells.filter((s) => s.description && s.colors.length).length > 40);
    assert.deepEqual(media.patronuses, {});
  } finally { host.setMedia(MEDIA); }
});

test('a picked wand connects and keeps its desktop profile', async () => {
  const address = host.call('device', [DEVICE, 'MCW-7E17', false, true]);
  assert.equal(address, 'F4:13:51:BC:7E:17');
  await until(() => of('ready').length, 'the wand to be ready');
  assert.ok(writes.some((w) => w.length === 1 && w[0] === 0x31) && writes.some((w) => w[0] === 0x30), 'IMU started');
  const info = of('wand_info').at(-1).args[0];
  assert.equal(info.color, '#FF0000');
  assert.equal(of('battery').at(-1).args[1], 80);
});

test("connecting plays the core's own greeting", () => {
  assert.ok(writes.some((w) => w[0] === 0x68 && w[1] === 0x50), 'a buzz');
});

test('the pads get the sensitivity OpenCaster sets', () => {
  assert.deepEqual(writes.filter((w) => w[0] === 0xdc).map((w) => w.slice(1)).sort(),
    [[0, 7], [1, 7], [2, 7], [3, 7], [4, 10], [5, 10], [6, 10], [7, 10]]);
});

test('the pads are recalibrated on request, and the answer is reported', async () => {
  writes = [];
  host.call('recalibrate_pads', ['F4:13:51:BC:7E:17']);
  await until(() => writes.length >= 2, 'the commands');
  assert.deepEqual(writes, [[0xfe, 0x55, 0xaa], [0xfb]]);
  assert.equal(of('pads_calibrated').length, 0);
  host.notified(DEVICE, NOTIFY, Uint8Array.of(0xfb));
  assert.deepEqual(of('pads_calibrated').map((e) => e.args), [['F4:13:51:BC:7E:17', true]]);
  assert.throws(() => host.call('recalibrate_pads', ['nobody']), /isn't connected/);
});

test('holding the pads while setting them up casts nothing, and makes them sensitive if needed', async () => {
  const wand = 'F4:13:51:BC:7E:17', checked = () => of('pads_checked').map((e) => e.args[1]);
  events = []; writes = [];
  host.call('pause_casting', [wand, true]);
  await send([pads(0x0f)]);
  host.call('check_pads', [wand]);
  await until(() => checked().length, 'the check');
  assert.deepEqual([checked(), writes], [[0x0f], []]);
  await send([pads(0x0b)]);
  host.call('check_pads', [wand]);
  await until(() => checked().length > 1, 'the second check');
  assert.equal(checked()[1], 0x0b);
  assert.deepEqual(of('pads_checked').map((e) => e.args[2]), [false, true]);
  assert.deepEqual(writes, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0xdc, i, i < 4 ? 5 : 8]));
  await send([pads(0x0f)]);
  host.call('pause_casting', [wand, false]);
  await send([pads(0)]);
  assert.equal(of('window_open').length, 0);
});

test('keepalive challenges are answered', async () => {
  writes = [];
  host.notified(DEVICE, NOTIFY, Uint8Array.of(0x01));
  await until(() => writes.some((w) => w.length === 1 && w[0] === 0x01), 'the pong');
});

test('a gesture is recognised, lights the wand and counts', async () => {
  writes = [];
  await cast('Lumos');
  const spell = (await until(() => of('spell')[0], 'a spell')).args[0];
  assert.equal(spell.name, 'Lumos');
  assert.equal(spell.count, 1);
  assert.equal(spell.video, 'lumos_video_payoff.mp4');
  await until(() => writes.some((w) => w[0] === 0x68 && w.join().includes('255,200,100')), "Lumos's own light");
  assert.ok(of('trail').length > 5);
  assert.equal(JSON.parse(host.call('export_state', [])['progress.json']).lumos, 1);
});

test('flickering pads do not break up a cast', async () => {
  events = [];
  const packets = castPackets(outline('Lumos'));
  const flicker = { 5: 0b1101, 6: 0x0f, 9: 0b1110, 10: 0b0110, 11: 0b0111, 12: 0x0f };
  for (const [i, p] of packets.entries()) {
    if (flicker[i] !== undefined) await send([pads(flicker[i])]);
    await send([p], PACKET_MS);
  }
  const done = (await until(() => of('cast')[0], 'the cast')).args[1];
  assert.equal(done.spell, 'Lumos');
  assert.equal(of('window_open').length, 1);
  assert.equal(of('cast').length, 1);
  assert.ok(of('flicker').length >= 3);
  // what the wand does after letting go isn't part of the cast
  events = [];
  await send(packets.slice(0, -1), PACKET_MS);
  await send([pads(0)]);
  await send(imuPackets(turn(60, 60, 0.3)), PACKET_MS);
  assert.equal((await until(() => of('cast')[0], 'the second cast')).args[1].spell, 'Lumos');
  // a quick touch is still no cast
  events = [];
  await send([pads(0x0f)]); await sleep(250); await send([pads(0)]);
  await until(() => of('tap').length, 'the tap');
  assert.equal(of('cast').length, 0);
});

test('casts are labelled and exported', async () => {
  host.call('set_label_casts', [true]);
  await cast('Incendio');
  await until(() => of('label_needed').length, 'the label question');
  host.call('label', ['F4:13:51:BC:7E:17', 'Incendio']);
  host.call('set_label_casts', [false]);
  const state = host.call('export_state', []);
  const record = JSON.parse(state['casts/casts.jsonl'].trim());
  assert.equal(record.label, 'Incendio');
  assert.ok(record.imu.data.length > 1000);
});

test('the environment reacts, and Leviosa follows the wand', async () => {
  host.call('open_environment', [true]);
  await cast('Wingardium Leviosa');
  const env = (await until(() => of('env').find((e) => e.args[0].outcome), 'the pumpkin')).args[0];
  assert.equal(env.state.pose, 'levitating');
  assert.ok(env.state.steering);
  await send(imuPackets(turn(20, 5)), PACKET_MS);
  await until(() => of('aim').some((e) => e.args[1] > 10), 'steering');
  host.call('open_environment', [false]);
  assert.equal(of('env').at(-1).args[0].state.pose, 'upright');
});

test('a duel against the NPC runs', async () => {
  events = [];
  host.call('start_duel', [['F4:13:51:BC:7E:17', 'npc'], 'all', 'club', 'in_order', 'hard', 5]);
  await until(() => of('duel').some((e) => e.args[0].phase === 'racing'), 'the first turn');
  host.call('cancel_duel', []);
  assert.equal(of('duel').at(-1).args[0].phase, 'cancelled');
});

test('a lost link is reconnected', async () => {
  events = []; writes = [];
  const was = links;
  host.disconnected(DEVICE);
  await until(() => of('ready').length, 'the reconnection');
  assert.equal(links, was + 1);
  await until(() => writes.some((w) => w.join() === '220,7,8'), 'the sensitive pads to be set again');
  await send(imuPackets(still(0.2)));
  host.notified(DEVICE, NOTIFY, pads(0));
  host.notified(DEVICE, BATTERY, Uint8Array.of(55));
  assert.equal(of('battery').at(-1).args[1], 55);
});

test('imports are checked before anything is replaced', () => {
  const before = host.call('export_state', []);
  assert.throws(() => host.call('import_state', [{ 'settings.json': '{}', 'progress.json': '{"lumos": "x"}' }]));
  assert.throws(() => host.call('import_state', [{ '../evil': '{}' }]));
  assert.throws(() => host.call('import_state', [{ 'casts/casts.jsonl': '{"nope": 1}' }]));
  assert.deepEqual(host.call('export_state', []), before);
  host.call('import_state', [{ 'progress.json': '{"lumos": 7}' }]);
  assert.equal(host.call('export_state', [])['progress.json'], '{"lumos": 7}');
});
