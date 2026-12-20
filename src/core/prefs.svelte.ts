// Preferences of the interface only (the core keeps its own settings.json).
const KEY = 'opencaster.prefs';
const DEFAULTS = {
  collect_casts: false, sound: true, video: true, mishaps: true, cast_loop: true, wand_awake: true,
  pad_setup: true, diagnostics: false, welcomed: false,
  duel_mode: 'race', duel_pool: 'cast', duel_order: 'in_order', duel_level: 'medium',
  duel_cast_s: {} as Record<string, number>,
  pads: {} as Record<string, 'normal' | 'sensitive'>,      // wands whose pads are set up
};
export type Prefs = typeof DEFAULTS;

function clean(stored: any): Prefs {
  const out: any = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    if (stored && typeof stored[k] === typeof out[k] && stored[k] !== null) out[k] = stored[k];
  }
  return out;
}

function load(): Prefs {
  try { return clean(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return clean(null); }
}

export const prefs = $state<Prefs>(load());
export const prefsSnapshot = () => $state.snapshot(prefs);
export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs[key] = value;
  localStorage.setItem(KEY, JSON.stringify(prefs));
}
export function applyPrefs(stored: unknown) {
  Object.assign(prefs, clean(stored));
  localStorage.setItem(KEY, JSON.stringify(prefs));
}
