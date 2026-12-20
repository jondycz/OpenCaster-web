# OpenCaster Web

[OpenCaster](https://github.com/Blues-Hailfire/OpenCaster) in the browser. Connect Magic Caster wands and boxes over Bluetooth, cast spells, practise, duel and play with the jack-o'-lantern. It can be installed as an app and works offline.

It runs OpenCaster's original Python code, unmodified, inside the browser. The server only hands out files: your progress, settings and casts stay in your browser.

## Run it with Docker

```bash
git clone --recurse-submodules <this repository>
cd opencaster-web
docker compose up -d --build
```

Open <http://localhost:8080> in Chrome or Edge, press **Connect wand** and pick your wand. Its name starts with `MCW`. A wand talks to one device at a time, so disconnect it in other apps first.

When a new wand connects, the app walks you through setting up its touch pads: hold it by the tip, confirm, then hold it as you do to cast and confirm. The browser remembers that it's done. To set up the pads again, or to calibrate the motion sensors, press **Calibrate** on the Cast page.

For sounds and videos, open the media pack in the app or mount it as a folder ([more below](#sounds-and-videos)). To use another port, change it in `docker-compose.yml`.

GitHub Actions also builds an image for every push to `main` and every `v*` tag, in this repository and in forks: `ghcr.io/<owner>/<repository>`. To use it, put that name in `image:` in `docker-compose.yml` and remove `build: .`.

### Opening it from another device

Browsers allow Bluetooth and app installation only on `https://` addresses and on `localhost`. Opening `http://192.168.x.x:8080` on a phone shows the app, but wands can't connect.

Put the container behind a reverse proxy with a certificate. With [Caddy](https://caddyserver.com) that is:

```
opencaster.example.com {
    reverse_proxy localhost:8080
}
```

The wand connects to the device the browser runs on, not to the server.

To try it on an Android phone without a certificate, use a USB cable:

1. Turn on USB debugging on the phone and connect it to the computer running the app.
2. In Chrome on the computer, open `chrome://inspect/#devices` (`edge://inspect/#devices` in Edge), choose **Port forwarding** and forward port `8080` to `localhost:8080`.
3. Open `http://localhost:8080` in Chrome on the phone.

## Sounds and videos

Every spell's wand lights, vibration, colours and lore are included: they come from OpenCaster's own `spellbook.json`. The casting sounds, videos and patronuses are in a separate media pack of about 530 MB, which is not part of this repository or the Docker image. There are two ways to add it:

- **Mount a folder.** Copy the contents of a full media folder into `media`, next to `docker-compose.yml`, such as the `media` folder of a desktop OpenCaster with the media pack installed, so that `spellbook.json` and `zz_spell_assets` are directly inside. Then uncomment the `volumes` lines in `docker-compose.yml` and run `docker compose up -d`. Everyone who opens the app then gets its sounds and videos, and the app doesn't offer to open a zip.
- **Open a zip.** If no folder is mounted, or it's empty, the app asks for a zip of the same files and links to the media pack. The zip is read and kept in your browser and is never sent to the server.

Either one replaces the included media completely, so it needs its own `spellbook.json`. Without it, spells get simple lights and no lore.

## Browsers

| Browser | Works |
| --- | --- |
| Chrome and Edge on Windows, macOS, ChromeOS and Android | Yes |
| Chrome and Edge on Linux | Not by default: Web Bluetooth is still experimental there |
| Firefox, Safari, every browser on iPhone and iPad | No wands: they don't support Web Bluetooth |

Most browsers forget allowed wands when the page closes, so you pick your wand again each time.

## Your data

Mastery, wand colours and calibration, labelled casts and settings are saved in the browser. Clearing the site's data deletes them, so export a copy now and then.

**Settings → Export** saves one JSON file with all of it and **Import…** restores it, on this or any other device. You can also import desktop OpenCaster's own `settings.json`, `progress.json`, `wand_profiles.json` and `casts.jsonl`. An import replaces what is there. Files are checked first, and a damaged one changes nothing.

Desktop OpenCaster knows a wand by its Bluetooth address, which browsers hide. Imported wand profiles are matched by the wand's name instead.

## Updating the core

The original library is the git submodule `OpenCaster/`.

```bash
npm ci                          # once
npm run update-core             # newest version
npm run update-core -- v1.2.3   # or a tag, branch or commit
git add OpenCaster && git commit -m "Update the OpenCaster core"
docker compose up -d --build
```

The script runs the new version against a simulated wand. If something the web app needs has changed, it puts the old version back and shows what failed. New spells and recognition changes arrive this way; new desktop screens don't, as the web app has its own interface.

## Development

Needs Node 22.12 or newer. The first run downloads NumPy and SciPy for the browser.

```bash
npm ci
npm run dev                                # http://localhost:5173
MEDIA_DIR=OpenCaster/media npm run dev     # with a mounted media folder

npm run check       # types
npm test            # the Python core with a simulated wand
npm run build
npm run test:e2e    # the built app in Edge; BROWSER_CHANNEL=chrome for Chrome
```

| Folder | Contents |
| --- | --- |
| `OpenCaster/` | The original library (submodule, never edited here) |
| `python/bleak/` | Stands in for the `bleak` Bluetooth library and passes calls to Web Bluetooth |
| `python/webhost.py` | Connects the core to the page: events out, commands in |
| `python/steady.py` | Keeps a cast going when a touch pad drops out for a moment |
| `src/core/` | Python worker, Bluetooth, media, backup, app state |
| `src/pages/`, `src/dialogs/`, `src/components/` | The interface (Svelte) |
| `scripts/` | Packs the core for the browser, updates it, draws the icons |

The core runs on [Pyodide](https://pyodide.org) in a web worker.

## Credits

- [OpenCaster](https://github.com/Blues-Hailfire/OpenCaster) by Blues-Hailfire: the core and all the hard work with the wands
- [uuyyyuu/magic-caster-spellbook](https://github.com/uuyyyuu/magic-caster-spellbook): spell data and media
- [eigger/hass-magic-caster-wand](https://github.com/eigger/hass-magic-caster-wand): the gesture diagrams on the spell cards and behind the spell shapes (MIT)

Magic Caster is a Warner Bros. product. This is an unofficial project, not affiliated with or endorsed by Warner Bros.
