// One player per wand, so two wands casting at once don't cut each other off.
const players = new Map<string, { audio: HTMLAudioElement; token: number }>();

export async function playSound(key: string, url: Promise<string | null> | null, volume = 0.9, loop = false) {
  if (!url) return;
  let p = players.get(key);
  if (!p) players.set(key, (p = { audio: new Audio(), token: 0 }));
  const token = ++p.token;
  const src = await url;
  if (!src || token !== p.token) return;
  p.audio.src = src;
  p.audio.volume = volume;
  p.audio.loop = loop;
  p.audio.play().catch((e) => console.debug('sound not played', e));
}

export function stopSound(key: string) {
  const p = players.get(key);
  if (p) { p.token++; p.audio.pause(); }
}
