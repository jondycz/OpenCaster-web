// Export / import of everything saved in this browser, as a zip laid out like the desktop app's
// folder, so it can be unpacked there. Import takes such a zip or the files on their own.
import { BlobReader, BlobWriter, TextReader, TextWriter, ZipReader, ZipWriter, type FileEntry } from '@zip.js/zip.js';
import './media';                                        // configures zip.js
import { applyPrefs, prefsSnapshot } from './prefs.svelte';

const CASTS = 'casts/casts.jsonl';
const CORE_FILES = ['settings.json', 'progress.json', 'wand_profiles.json', CASTS];
const PREFS = 'web_preferences.json';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parse(text: string, name: string): unknown {
  try { return JSON.parse(text); } catch { throw new Error(`${name} is not valid JSON`); }
}

export async function buildBackup(state: Record<string, string>): Promise<Blob> {
  const zip = new ZipWriter(new BlobWriter('application/zip'));
  for (const name of CORE_FILES) if (state[name] !== undefined) await zip.add(name, new TextReader(state[name]));
  await zip.add(PREFS, new TextReader(JSON.stringify(prefsSnapshot(), null, 2)));
  return zip.close();
}

/** The backup's files in a zip, also when they're inside a folder in it. */
async function readZip(file: File): Promise<Record<string, string>> {
  const zip = new ZipReader(new BlobReader(file));
  try {
    const entries = (await zip.getEntries()).filter((e): e is FileEntry => !e.directory)
      .sort((a, b) => a.filename.split('/').length - b.filename.split('/').length);
    const out: Record<string, string> = {};
    for (const name of [...CORE_FILES, PREFS]) {
      const entry = entries.find((e) => `/${e.filename}`.endsWith(`/${name}`));
      if (entry) out[name] = await entry.getData(new TextWriter());
    }
    return out;
  } catch (e) {
    throw new Error(`${file.name} can't be read as a zip`, { cause: e });
  } finally { await zip.close(); }
}

/** The single JSON file that exports used to be. */
function readOldBackup(data: Record<string, unknown>, name: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of ['settings', 'progress', 'wand_profiles', 'web_preferences']) {
    if (data[section] !== undefined) out[`${section}.json`] = JSON.stringify(data[section], null, 2);
  }
  if (data.casts !== undefined) {
    if (!Array.isArray(data.casts)) throw new Error(`${name}: casts must be a list`);
    out[CASTS] = data.casts.map((c) => JSON.stringify(c)).join('\n');
  }
  return out;
}

/** Read an exported zip, or files from the desktop app's folder. The core checks what's in
 *  each file before it replaces anything. */
export async function readBackup(files: File[]): Promise<{ state: Record<string, string>; prefs: unknown }> {
  const found: Record<string, string> = {};
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) { Object.assign(found, await readZip(file)); continue; }
    const text = await file.text();
    if (/\.jsonl$/i.test(file.name)) { found[CASTS] = text; continue; }
    const data = parse(text, file.name);
    if (isObject(data) && data.format === 'opencaster-backup') Object.assign(found, readOldBackup(data, file.name));
    else if (file.name === PREFS || CORE_FILES.includes(file.name)) found[file.name] = text;
  }
  const { [PREFS]: prefs, ...state } = found;
  if (!Object.keys(found).length) throw new Error('No OpenCaster progress or settings in that file');
  return { state, prefs: prefs === undefined ? null : parse(prefs, PREFS) };
}

export { applyPrefs };

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
