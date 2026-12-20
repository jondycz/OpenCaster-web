// Export / import of everything saved in this browser, as one JSON file. Import also takes the
// desktop app's own files, so progress can move over from there.
import { applyPrefs, prefsSnapshot } from './prefs.svelte';

const FORMAT = 'opencaster-backup';
const CASTS = 'casts/casts.jsonl';
/** Section of the export → the core's file. Casts are kept as a list. */
const SECTIONS: Record<string, string> = {
  settings: 'settings.json', progress: 'progress.json', wand_profiles: 'wand_profiles.json', casts: CASTS,
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function buildBackup(state: Record<string, string>): Blob {
  const out: Record<string, unknown> = { format: FORMAT, version: 1, exported: new Date().toISOString() };
  for (const [section, file] of Object.entries(SECTIONS)) {
    const text = state[file];
    if (text === undefined) continue;
    out[section] = file === CASTS ? text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : JSON.parse(text);
  }
  out.web_preferences = prefsSnapshot();
  return new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
}

/** Read an exported JSON file, or single files from the desktop app's folder. The core checks
 *  what's in each section before it replaces anything. */
export async function readBackup(files: File[]): Promise<{ state: Record<string, string>; prefs: unknown }> {
  const state: Record<string, string> = {};
  let prefs: unknown = null;
  for (const file of files) {
    const text = await file.text();
    if (/\.jsonl$/i.test(file.name)) { state[CASTS] = text; continue; }
    let data: unknown;
    try { data = JSON.parse(text); } catch { throw new Error(`${file.name} is not valid JSON`); }
    if (isObject(data) && data.format === FORMAT) {
      if (data.version !== 1) throw new Error(`${file.name} was made by a newer version of this app`);
      for (const [section, name] of Object.entries(SECTIONS)) {
        const value = data[section];
        if (value === undefined) continue;
        if (name === CASTS && !Array.isArray(value)) throw new Error(`${file.name}: casts must be a list`);
        state[name] = name === CASTS ? (value as unknown[]).map((c) => JSON.stringify(c)).join('\n') : JSON.stringify(value, null, 2);
      }
      prefs = data.web_preferences ?? prefs;
    } else if (file.name !== CASTS && Object.values(SECTIONS).includes(file.name)) state[file.name] = text;
  }
  if (!Object.keys(state).length && !prefs) throw new Error('No OpenCaster progress or settings in that file');
  return { state, prefs };
}

export { applyPrefs };

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
