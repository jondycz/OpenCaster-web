// The built app in a real browser (Edge or Chrome) with a fake Web Bluetooth wand.
//   npm run build && npm run test:e2e
// BROWSER_CHANNEL picks the browser (msedge, chrome); SHOTS=<folder> saves screenshots.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { BlobWriter, TextReader, TextWriter, Uint8ArrayReader, ZipReader, ZipWriter } from '@zip.js/zip.js';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { BATTERY, NOTIFY, PACKET_MS, SERVICE, WRITE, castPackets, imuPackets, turn } from './fake-wand.mjs';

const tmp = await mkdtemp(path.join(tmpdir(), 'opencaster-e2e-'));
const SHOTS = process.env.SHOTS;
let server, context, page, url, spells;
const problems = [];

/** A silent, valid sound and a stand-in media pack, wrapped in a folder as a user might zip it. */
function wav() {
  const b = Buffer.alloc(44 + 800);
  b.write('RIFF', 0); b.writeUInt32LE(836, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(800, 40); b.fill(128, 44);
  return b;
}
const SPELLBOOK = JSON.stringify({ spells: [{ spell_name: 'Lumos', pronunciation: 'LOO-mos', difficulty: 0, spell_type: 'Charm',
  description: 'The Wand-Lighting Charm | Lights the tip of the wand.',
  config_wand: { macros_payoff: [[{ command: 'changeled', group: 0, color: 'FFC864', duration: 1 }]] } }] });
async function mediaZip() {
  const zip = new ZipWriter(new BlobWriter());
  await zip.add('pack/spellbook.json', new TextReader(SPELLBOOK));
  await zip.add('pack/sounds/sfx_lumos_cast_01.mp3', new Uint8ArrayReader(wav()));
  await zip.add('__MACOSX/pack/sounds/._sfx_lumos_cast_01.mp3', new TextReader('junk'));
  const file = path.join(tmp, 'media.zip');
  await writeFile(file, Buffer.from(await (await zip.close()).arrayBuffer()));
  return file;
}

/** Runs in the page: just enough of navigator.bluetooth, with one wand. */
function fakeBluetooth({ service, write, notify, battery }) {
  const characteristic = (uuid) => Object.assign(new EventTarget(), {
    uuid, value: null, properties: { write: uuid === write, writeWithoutResponse: uuid === write },
    async op(fn) {
      if (device.busy) throw new DOMException('GATT operation already in progress.', 'NetworkError');
      device.busy = true;
      await new Promise((r) => setTimeout(r, 1));
      device.busy = false;
      return fn?.();
    },
    startNotifications() { return this.op(() => this); },
    stopNotifications() { return this.op(); },
    writeValueWithoutResponse(d) {
      if (wand.stick) { wand.stick = false; return new Promise(() => {}); }
      return this.op(() => { wand.air(d); });
    },
    writeValueWithResponse(d) { return this.op(() => wand.air(d)); },
    readValue() { return this.op(() => new DataView(Uint8Array.of(80).buffer)); },
  });
  const chars = { [write]: characteristic(write), [notify]: characteristic(notify), [battery]: characteristic(battery) };
  const device = Object.assign(new EventTarget(), { id: 'fake-id', name: 'MCW-7E17', busy: false });
  device.gatt = {
    connected: false,
    async connect() { this.connected = true; return this; },
    disconnect() { if (this.connected) { this.connected = false; device.dispatchEvent(new Event('gattserverdisconnected')); } },
    async getPrimaryService(s) {
      const uuids = s === service ? [write, notify] : [battery];
      return { getCharacteristics: async () => uuids.map((u) => chars[u]) };
    },
  };
  const wand = window.wand = {
    writes: [], device, waiting: 0, worst: 0, sent: Promise.resolve(),
    /** A slow link: one packet per 50 ms, whoever waits for it or not. */
    air(d) {
      this.worst = Math.max(this.worst, ++this.waiting);
      return (this.sent = this.sent.then(() => new Promise((r) => setTimeout(r, 50)))
        .then(() => { this.waiting--; this.writes.push([...d]); }));
    },
    async send(packets, pace) {
      for (const p of packets) {
        const c = chars[notify];
        c.value = new DataView(Uint8Array.from(p).buffer);
        c.dispatchEvent(new Event('characteristicvaluechanged'));
        await new Promise((r) => setTimeout(r, p[0] === 0x2c ? pace : 5));
      }
    },
  };
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async (o) => { wand.asked = o.filters.map((f) => f.namePrefix); return device; } } });
}

const send = (packets) => page.evaluate(([p, pace]) => window.wand.send(p, pace), [packets.map((p) => [...p]), PACKET_MS]);
const cast = (name) => send(castPackets(spells[name]));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const nav = (name) => page.getByRole('navigation').getByRole('button', { name }).click();
const see = (text) => page.getByText(text).first().waitFor({ timeout: 20_000 });
const fits = async (what) => assert.deepEqual(await page.evaluate(() => (document.documentElement.scrollWidth <= innerWidth ? [] :
  [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => `${e.tagName}.${e.className}`))), [], `${what} scrolls sideways`);
const ready = () => page.getByRole('navigation').waitFor({ timeout: 90_000 });

before(async () => {
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  delete process.env.MEDIA_DIR;
  server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  url = server.resolvedUrls.local[0];
  context = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
    channel: process.env.BROWSER_CHANNEL ?? 'msedge', viewport: { width: 1360, height: 840 }, acceptDownloads: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  await context.addInitScript(fakeBluetooth, { service: SERVICE, write: WRITE, notify: NOTIFY, battery: BATTERY });
  page = context.pages()[0];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/404|504/.test(m.text())) problems.push(m.text()); });
  // the shapes to draw come from the spell files themselves
  spells = Object.fromEntries(await Promise.all(['Lumos', 'Incendio', 'Wingardium Leviosa', 'Aguamenti'].map(async (name) => {
    const svg = await readFile(path.join(import.meta.dirname, '../OpenCaster/spells', `${name}.svg`), 'utf8');
    const n = / d="([^"]+)"/.exec(svg)[1].match(/-?[\d.]+/g).map(Number);
    return [name, Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i] / 100 - 1, 1 - n[2 * i + 1] / 100])];
  })));
  await page.goto(url);
  await ready();
}, { timeout: 120_000 });

after(async () => { await context?.close(); await server?.close(); });

test('spells have their lore and lights without any media', async () => {
  await nav('Spellbook');
  await page.waitForFunction(() => document.querySelectorAll('.glyph image').length === 52);
  assert.equal(await page.getByRole('img', { name: 'Fire' }).count(), 3);
  await shot('spellbook-icons');
  await nav('Spellbook');
  await page.getByRole('button', { name: /^Lumos$/ }).click();
  await see('The Wand-Lighting Charm');
  await shot('no-media-spell');
  assert.ok(await page.getByRole('button', { name: 'Play sound' }).isDisabled());
  await nav('Cast');
});

test('a media zip is opened in the browser, without any upload', async () => {
  const requests = [];
  page.on('request', (r) => { if (r.method() !== 'GET') requests.push(r.url()); });
  await shot('cast-empty');
  await page.locator('input[type=file][accept*=zip]').first().setInputFiles(await mediaZip());
  await see('1 sounds and videos ready');
  assert.deepEqual(requests, []);
  await nav('Spellbook');
  await shot('spellbook');
  await page.getByRole('button', { name: /^Lumos$/ }).click();
  await see('LOO-mos');
  assert.ok(await page.getByRole('button', { name: 'Play sound' }).isEnabled());
  await shot('spell');
});

test('a wand connects and a drawn spell is recognised', async () => {
  await nav('Cast');
  await page.getByRole('button', { name: 'Connect wand' }).first().click();
  await see('is ready: hold all four pads');
  assert.deepEqual(await page.evaluate(() => window.wand.asked), ['MCW']);       // no boxes in the wand list
  // the pads are set up first: untouched, then held
  await see('Hold the wand by its tip');
  await shot('pads-tip');
  await page.getByRole('button', { name: "I'm holding the tip" }).click();
  await page.waitForFunction(() => window.wand.writes.slice(-2).join('|') === '254,85,170|251');
  await send([Uint8Array.of(0xfb)]);
  await see('Now hold it as you do to cast');
  await send([Uint8Array.of(0x10, 0b1101)]);
  await page.getByRole('button', { name: "I'm holding it" }).click();
  await see("doesn't notice your hand on pad 2");
  await shot('pads-grip');
  await send([Uint8Array.of(0x10, 0x0f)]);
  await page.getByRole('button', { name: "I'm holding it" }).click();
  await see('The pads are ready');
  await page.locator('dialog').waitFor({ state: 'detached' });
  await send([Uint8Array.of(0x10, 0)]);
  assert.equal(await page.getByText('Casting…').count(), 0);
  // on a slow link, commands must not pile up
  assert.ok(await page.evaluate(() => window.wand.worst) <= 4, 'writes pile up');
  // one cast right after another
  for (const name of ['Lumos', 'Incendio']) {
    const drawing = cast(name);
    await see('Casting…');
    await drawing;
    await see(`✦ ${name}`);
    assert.equal(await page.getByText('What did you cast?').count(), 0);
  }
  await page.getByTitle('Wand settings').click();
  await shot('wand');
  await page.keyboard.press('Escape');
  // both calibrations can be done again
  await page.getByRole('button', { name: 'Calibrate', exact: true }).click();
  await shot('calibrate');
  await page.getByRole('button', { name: 'Touch pads' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Calibrate', exact: true }).click();
  await page.getByRole('button', { name: 'Motion', exact: true }).click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await see('Step 1 of 3');
  await page.getByRole('button', { name: 'Cancel' }).click();
  // collecting casts is opt-in
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Collect casts').check();
  await page.keyboard.press('Escape');
  await page.getByLabel('Practise').selectOption('Lumos');
  await shot('practise');
  const casting = cast('Lumos');
  await page.waitForTimeout(900);
  await shot('casting');
  await casting;
  await see('✦ Lumos');
  await see('Was that Lumos?');
  await shot('label');
  await page.getByRole('button', { name: 'Yes, Lumos' }).click();
  await see('Saved as Lumos, 1 labelled casts');
  await page.getByLabel('Practise').selectOption('');
  assert.ok(await page.evaluate(() => window.wand.writes.some((w) => w[0] === 0x68 && w.join().includes('255,200,100'))));
});

test('the environment reacts and follows the wand', async () => {
  await nav('Environment');
  await page.waitForTimeout(1200);
  await shot('environment');
  await cast('Aguamenti');
  await see('douses the candle');
  await page.waitForTimeout(700);
  await shot('environment-water');
  await cast('Wingardium Leviosa');
  await see('move your wand to steer it');
  await send(imuPackets(turn(22, 8)));
  await page.waitForTimeout(700);
  await shot('environment-steer');
});

test('a duel against the NPC', async () => {
  await nav('Duel');
  await page.getByRole('button', { name: 'Duelling Club' }).click();
  await shot('duel-setup');
  await page.getByRole('button', { name: 'Begin the duel' }).click();
  await see('MCW-7E17: attack!');
  await cast('Incendio');
  await see('NPC: answer it!');
  await page.waitForTimeout(1500);
  await shot('duel');
  await page.getByRole('button', { name: 'End duel' }).click({ timeout: 2000 }).catch(() => {});   // it may have just ended
  await page.getByRole('button', { name: 'Rematch' }).waitFor({ timeout: 30_000 });
  // attack turns show the wheel with its timer, and a won duel ends in confetti
  await page.getByRole('button', { name: 'Rematch' }).click();
  await see('MCW-7E17: attack!');
  await page.getByRole('img', { name: 'Which element beats which' }).waitFor();
  await shot('duel-wheel');
  await page.locator('canvas.confetti').waitFor({ timeout: 30_000 });       // nobody attacks, so the NPC wins
  await page.waitForTimeout(900);
  await shot('duel-won');
  // leaving the page ends the duel
  await page.getByRole('button', { name: 'Rematch' }).click();
  await see('Wands at the ready');
  await nav('Cast');
  await nav('Duel');
  await page.getByRole('button', { name: 'Begin the duel' }).waitFor();
  await page.waitForTimeout(6000);                                          // a running duel would be past its countdown
  assert.ok(await page.getByRole('button', { name: 'Begin the duel' }).isVisible());
});

test('settings, then everything survives a reload, offline', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Hogwarts house').selectOption('Ravenclaw');
  await shot('settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export', exact: true }).click()]);
  assert.match(download.suggestedFilename(), /^opencaster-[\d-]+\.zip$/);
  await download.saveAs(path.join(tmp, 'backup.zip'));
  // laid out like the desktop app's folder
  const saved = {};
  for (const entry of await new ZipReader(new Uint8ArrayReader(await readFile(path.join(tmp, 'backup.zip')))).getEntries()) {
    saved[entry.filename] = await entry.getData(new TextWriter());
  }
  assert.deepEqual(Object.keys(saved).sort(), ['casts/casts.jsonl', 'progress.json', 'settings.json', 'wand_profiles.json', 'web_preferences.json']);
  assert.equal(JSON.parse(saved['settings.json']).house, 'Ravenclaw');
  assert.equal(JSON.parse(saved['progress.json']).lumos, 2);
  assert.equal(JSON.parse(saved['casts/casts.jsonl'].split('\n')[0]).label, 'Lumos');

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(800);
  await context.setOffline(true);
  await page.reload();
  await ready();
  await nav('Spellbook');
  await page.getByRole('button', { name: /^Lumos/ }).click();
  await see('Cast 2 of 10 to master');
  await see('LOO-mos');                       // the media zip was kept too
  await context.setOffline(false);
});

test('importing replaces progress; a bad file changes nothing', async () => {
  const bad = path.join(tmp, 'progress.json');
  await writeFile(bad, '{"lumos": "many"}');
  const pickFile = async (file) => {
    await page.locator('dialog input[type=file][multiple]').setInputFiles(file);
    await page.getByRole('button', { name: 'Replace and restart' }).click();
  };
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await pickFile(bad);
  await see('Nothing was changed.');
  await writeFile(bad, '{"lumos": 12}');
  await Promise.all([page.waitForEvent('load'), pickFile(bad)]);
  await ready();
  await nav('Spellbook');
  await see('52 spells, 1 mastered');
  // the single JSON file that exports used to be
  const old = path.join(tmp, 'old.json');
  await writeFile(old, JSON.stringify({ format: 'opencaster-backup', version: 1, progress: { lumos: 12, accio: 10 } }));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await Promise.all([page.waitForEvent('load'), pickFile(old)]);
  await ready();
  await nav('Spellbook');
  await see('52 spells, 2 mastered');
  // and back to what was exported, casts included
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await Promise.all([page.waitForEvent('load'), pickFile(path.join(tmp, 'backup.zip'))]);
  await ready();
  await nav('Spellbook');
  await see('52 spells, 0 mastered');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await see('1 labelled cast');
  assert.equal(await page.getByLabel('Hogwarts house').inputValue(), 'Ravenclaw');
  await page.keyboard.press('Escape');
});

test('a stuck Bluetooth command ends in a reconnect, not a lockout', async () => {
  await nav('Cast');
  await page.getByRole('button', { name: 'Connect wand' }).first().click();
  await see('is ready: hold all four pads');
  assert.equal(await page.locator('dialog').count(), 0);      // after the reloads, the pads are still known to be set up
  await page.evaluate(() => { window.wand.stick = true; });
  await cast('Lumos');                       // its lights are the command that never finishes
  await see('reconnecting');
  await see('is ready: hold all four pads');
  await cast('Lumos');
  await see('✦ Lumos');
  await page.reload();
  await ready();
});

test('a second tab leaves the wands to the first', async () => {
  const other = await context.newPage();
  await other.goto(url);
  await other.getByText('already open in another tab').waitFor({ timeout: 15_000 });
  await other.close();
});

test('it fits a phone', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['Cast', 'Spellbook', 'Duel', 'Environment']) {
    await nav(name);
    await page.waitForTimeout(300);
    await shot(`phone-${name.toLowerCase()}`);
    await fits(name);
  }
  // and while it's being used: a wand connected, casting, labelling, duelling
  await nav('Cast');
  await page.getByRole('button', { name: 'Connect wand' }).first().click();
  await see('is ready: hold all four pads');
  for (const name of ['Add wand', 'Add box', 'Settings']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, `${name} is off screen`);
  }
  const casting = cast('Lumos');
  await page.waitForTimeout(900);
  await shot('phone-casting');
  await casting;
  await see('What did you cast?');
  await fits('labelling');
  await shot('phone-label');
  assert.ok(await page.getByRole('button', { name: 'Discard' }).isVisible());
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.waitForTimeout(300);
  await fits('settings');
  await shot('phone-settings');
  await page.keyboard.press('Escape');
  await nav('Spellbook');
  await page.getByRole('button', { name: /^Lumos/ }).click();
  await fits('a spell');
  await shot('phone-spell');
  await nav('Duel');
  await page.getByRole('button', { name: 'Duelling Club' }).click();
  await page.getByRole('button', { name: 'Begin the duel' }).click();
  await see('MCW-7E17: attack!');
  await cast('Incendio');
  await see('NPC: answer it!');
  await page.waitForTimeout(1500);
  await fits('a duel');
  await shot('phone-duelling');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  await shot('phone-landscape-duel');
  await page.getByRole('button', { name: 'End duel' }).click({ timeout: 2000 }).catch(() => {});
  await page.getByRole('button', { name: 'Rematch' }).waitFor({ timeout: 30_000 });
  await nav('Cast');
  await page.waitForTimeout(300);
  await fits('landscape');
  await cast('Lumos');
  await see('What did you cast?');
  assert.ok(await page.getByText('What did you cast?').evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), 'the question is below the fold');
  await shot('phone-landscape-cast');
  await nav('Environment');
  await page.waitForTimeout(400);
  await shot('phone-landscape-environment');
});

test('a mounted media folder is used, and then there is no zip option', async () => {
  const media = process.env.TEST_MEDIA ?? path.join(tmp, 'media');
  if (!process.env.TEST_MEDIA) {
    await mkdir(path.join(media, 'sounds'), { recursive: true });
    await writeFile(path.join(media, 'spellbook.json'), SPELLBOOK);
    await writeFile(path.join(media, 'sounds/sfx_lumos_cast_01.mp3'), wav());
  }
  process.env.MEDIA_DIR = media;
  const mounted = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  delete process.env.MEDIA_DIR;
  try {
    await page.setViewportSize({ width: 1360, height: 840 });
    await page.goto(mounted.resolvedUrls.local[0]);
    await ready();
    assert.equal(await page.locator('input[type=file][accept*=zip]').count(), 0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await see("Provided by this server's media folder");
    assert.equal(await page.getByRole('button', { name: /zip/i }).count(), 0);
    await shot('server-settings');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Connect wand' }).first().click();
    await see('is ready: hold all four pads');
    await page.getByRole('button', { name: 'Skip' }).click();
    const sound = page.waitForResponse((r) => /\/media\/.*lumos.*mp3/i.test(r.url()), { timeout: 20_000 });
    await cast('Lumos');
    assert.ok((await sound).ok());
    await page.waitForTimeout(2500);
    await shot('server-cast');
    await nav('Spellbook');
    await page.waitForTimeout(500);
    await shot('server-spellbook');
  } finally { await mounted.close(); }
});

test('mounted media can be downloaded, which the installed app does by itself', async () => {
  const media = path.join(tmp, 'offline-media'), sound = path.join(media, 'sounds/sfx_lumos_cast_01.mp3');
  await mkdir(path.dirname(sound), { recursive: true });
  await writeFile(path.join(media, 'spellbook.json'), SPELLBOOK);
  await writeFile(sound, wav());
  process.env.MEDIA_DIR = media;
  const mounted = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  delete process.env.MEDIA_DIR;
  const settings = () => page.getByRole('button', { name: 'Settings', exact: true }).click();
  const kept = () => page.evaluate(async () => (await (await caches.open('opencaster-media-files')).keys()).length);
  const fetched = [];
  const watch = (r) => { if (/\.mp3/.test(r.url()) && !r.url().startsWith('blob:')) fetched.push(r.url()); };
  try {
    // a browser tab waits for the button
    await page.goto(mounted.resolvedUrls.local[0]);
    await ready();
    await page.evaluate(() => navigator.serviceWorker.ready);
    assert.equal(await kept(), 0);
    await settings();
    await page.getByRole('button', { name: /Download for offline use/ }).click();
    await see('Downloaded to this device');
    await shot('offline-media');
    assert.equal(await kept(), 1);
    // it plays from the copy, without a connection
    await page.reload();
    await ready();
    page.on('request', watch);
    await context.setOffline(true);
    await page.reload();
    await ready();
    await page.getByRole('button', { name: 'Connect wand' }).first().click();
    await see('is ready: hold all four pads');
    await page.getByRole('button', { name: 'Skip' }).click();
    const played = page.waitForRequest((r) => r.url().startsWith('blob:'), { timeout: 20_000 });
    await cast('Lumos');
    await played;
    assert.deepEqual(fetched, []);
    await context.setOffline(false);
    // removing it lasts, also in the installed app
    await settings();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByRole('button', { name: /Download for offline use/ }).waitFor();
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q.includes('standalone') ? Object.assign(new EventTarget(), { matches: true, media: q }) : real(q));
    });
    await page.reload();
    await ready();
    await page.waitForTimeout(1000);
    assert.equal(await kept(), 0);
    // the installed app downloads by itself, and again when a file changes
    await page.evaluate(() => localStorage.removeItem('opencaster.offline_media'));
    await page.reload();
    await see('All sounds and videos are on this device now');
    const before = await page.evaluate(async () => (await (await caches.open('opencaster-media-files')).keys())[0].url);
    await writeFile(sound, Buffer.concat([wav(), Buffer.alloc(100)]));
    await page.reload();
    await see('All sounds and videos are on this device now');
    assert.equal(await kept(), 1);
    assert.notEqual(await page.evaluate(async () => (await (await caches.open('opencaster-media-files')).keys())[0].url), before);
  } finally {
    page.off('request', watch);
    await context.setOffline(false);
    await mounted.close();
  }
});

test('the wand test page shows pads and movement, and sends only what is pressed', async () => {
  await page.goto(`${url}test.html`);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.locator('#state', { hasText: 'Connected to MCW-7E17' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.wand.writes), [[0x31], [0x30, 0, 0x80]]);
  await send([Uint8Array.of(0x10, 0b0101)]);
  assert.deepEqual(await page.locator('#pads .on').allInnerTexts(), ['Pad 1', 'Pad 3']);
  await send(castPackets(spells.Lumos).slice(0, -1));
  await shot('test-page');
  await see('80%');
  await page.getByRole('button', { name: 'Vibrate' }).click();
  await page.waitForFunction(() => window.wand.writes.some((w) => w.join() === '104,80,100,0'));
  await page.getByRole('button', { name: 'Recalibrate pads' }).click();
  await page.waitForFunction(() => window.wand.writes.slice(-2).join('|') === '254,85,170|251');
  await send([Uint8Array.of(0xfb)]);
  await page.locator('#log', { hasText: 'pads recalibrated' }).waitFor();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await see('Not connected');
  assert.equal(await page.locator('#pads .on').count(), 0);
});

test('nothing failed along the way', () => assert.deepEqual(problems.filter((p) => !p.includes('progress.json')), []));
