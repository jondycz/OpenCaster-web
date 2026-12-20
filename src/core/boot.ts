// Starts the Python host inside a loaded Pyodide. Shared by the worker and the Node tests,
// so a core update is tested along the same path the browser uses.
import type { PyodideInterface } from 'pyodide';

/** What Python needs from the page's Web Bluetooth (see python/bleak). */
export interface Transport {
  connect(id: string): Promise<void>;
  disconnect(id: string): Promise<void>;
  write(id: string, uuid: string, data: Uint8Array, response: boolean): Promise<void>;
  read(id: string, uuid: string): Promise<Uint8Array>;
  startNotify(id: string, uuid: string): Promise<void>;
  stopNotify(id: string, uuid: string): Promise<void>;
}

/** A mounted or zipped media folder as the core sees it: names only, the files stay where they
 *  are. It replaces the media folder that comes with the core; null means that one is used. */
export interface MediaIndex {
  files: string[];
  spellbook: string | null;
}

export interface CoreHost {
  hello: any;
  call(name: string, args: unknown[]): any;
  /** Swap the media folder (a zip was opened or removed) without a restart. */
  setMedia(media: MediaIndex | null): void;
  notified(id: string, uuid: string, data: Uint8Array): void;
  disconnected(id: string): void;
}

export async function boot(
  py: PyodideInterface, core: ArrayBuffer, media: MediaIndex | null,
  transport: Transport, post: (name: string, args: string) => void,
): Promise<CoreHost> {
  py.unpackArchive(core, 'zip', { extractDir: '/app' });
  writeMediaIndex(py, media);
  py.runPython(`
import sys
sys.path[:0] = ["/app/web", "/app"]
`);
  const mod = py.pyimport('webhost');
  const host = mod.create(post, transport);
  return {
    hello: JSON.parse(host.start()),
    call: (name, args) => JSON.parse(host.call(name, JSON.stringify(args))),
    setMedia: (index) => {
      py.runPython('import shutil; shutil.rmtree("/media", ignore_errors=True)');
      writeMediaIndex(py, index);
      host.call('reload', '[]');
    },
    notified: (id, uuid, data) => mod.notified(id, uuid, data),
    disconnected: (id) => mod.disconnected(id),
  };
}

/** Empty files stand in for the sounds and videos: the core only matches their names. */
function writeMediaIndex(py: PyodideInterface, media: MediaIndex | null) {
  if (!media) {
    py.runPython('import shutil; shutil.copytree("/app/media", "/media", dirs_exist_ok=True)');
    return;
  }
  py.FS.mkdirTree('/media');
  for (const file of media.files) {
    const parts = file.split('/');
    if (parts.some((p) => !p || p === '.' || p === '..')) continue;
    py.FS.mkdirTree(`/media/${parts.slice(0, -1).join('/')}`);
    py.FS.writeFile(`/media/${file}`, '');
  }
  if (media.spellbook !== null) py.FS.writeFile('/media/spellbook.json', media.spellbook);
}
