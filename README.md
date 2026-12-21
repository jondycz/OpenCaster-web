# OpenCaster Web

[OpenCaster](https://github.com/Blues-Hailfire/OpenCaster) in the browser: connect Magic Caster wands and boxes over Bluetooth, cast spells, practise, duel and play with the jack-o'-lantern. It installs as an app and works offline.

It runs OpenCaster's original Python code in the browser. Your progress and settings stay there too; the server only hands out files.

## Install

> **Bluetooth only works on `localhost` or over `https://`.** This is a browser rule. At an address like `http://192.168.1.10:8080` the app opens, but wands can't connect. See [HTTPS](#https).

**Docker run**

```bash
docker run -d --name opencaster-web --restart unless-stopped -p 8080:80 ghcr.io/jondycz/opencaster-web
```

**Docker Compose**: save this as `docker-compose.yml` and run `docker compose up -d`.

```yaml
services:
  opencaster:
    image: ghcr.io/jondycz/opencaster-web
    restart: unless-stopped
    ports:
      - "8080:80"
    # Uncomment to serve sounds and videos from ./media
    # volumes:
    #   - ./media:/srv/media:ro
```

To update, run `docker compose pull && docker compose up -d`. With `docker run`, run `docker pull ghcr.io/jondycz/opencaster-web`, then `docker rm -f opencaster-web` and the command above again.

## Use

1. Open <http://localhost:8080> in Chrome or Edge.
2. Press **Connect wand** and pick your wand. Its name starts with `MCW`. If it isn't listed, disconnect it in other apps first.
3. Follow the touch pad setup, which appears the first time a wand connects.
4. Hold all four pads, draw a spell and let go.

If the wand misses your fingers or the trail drifts, press **Calibrate** on the Cast page.

## Sounds and videos

Wand lights, vibration and spell lore are included. Casting sounds, videos and patronuses need OpenCaster's media pack (about 530 MB). Add it in one of two ways:

- **In the browser:** open the pack as a zip in the app, which also links to the download. It stays in your browser and isn't uploaded.
- **On the server:** put the media files in `./media`, with `spellbook.json` directly inside. Then uncomment `volumes` in the compose file, or add `-v "$PWD/media:/srv/media:ro"` to `docker run`. Everyone who opens the app gets them, and the zip option disappears. The installed app downloads them to the device by itself so they work offline (not on mobile data). In a browser tab, press **Settings → Download for offline use**.

Either one replaces the included spell data, so keep the pack's `spellbook.json` in it.

## HTTPS

You need this to use the app on a phone, or on any computer other than the one running the container. The wand connects to the device the browser runs on, not to the server.

[docker-compose.caddy.yml](docker-compose.caddy.yml) adds [Caddy](https://caddyserver.com), which gets a certificate by itself:

1. Point your domain at the server, and make sure ports 80 and 443 can be reached from the internet.
2. Save the file next to `docker-compose.yml` and put your domain in it.
3. Run `docker compose -f docker-compose.caddy.yml up -d`.

If you already have a reverse proxy with a certificate, point it at port 8080 instead.

## Browsers

| Browser | Wands |
| --- | --- |
| Chrome and Edge on Windows, macOS, ChromeOS and Android | Yes |
| Chrome and Edge on Linux | Not by default: Web Bluetooth is still experimental there |
| Firefox, Safari, and every browser on iPhone and iPad | No: they don't support Web Bluetooth |

## Your data

Everything is saved in the browser, so clearing the site's data deletes it. **Settings → Export** saves it all as a zip, and **Import…** restores it on any device.

The zip has the same files as desktop OpenCaster: `settings.json`, `progress.json`, `wand_profiles.json` and `casts.jsonl`. To move to the desktop app, close it and unpack the zip into its folder, which replaces what it has saved. To move from it, import those files here, zipped or one by one.

## Development

Needs Node 22.12 or newer.

```bash
git clone --recurse-submodules https://github.com/jondycz/OpenCaster-web
cd OpenCaster-web
npm ci
npm run dev                             # http://localhost:5173
MEDIA_DIR=OpenCaster/media npm run dev  # with a media folder

npm run check                           # types
npm test                                # the Python core with a simulated wand
npm run build && npm run test:e2e       # the built app in Edge; BROWSER_CHANNEL=chrome for Chrome
docker compose up -d --build            # your own image
```

`OpenCaster/` is the original library, as an unmodified submodule. To update it:

```bash
npm run update-core             # newest version, or: npm run update-core -- <tag, branch or commit>
git commit -am "Update the OpenCaster core"
```

This tests the new version with a simulated wand and puts the old one back if something breaks.

| Folder | Contents |
| --- | --- |
| `python/` | Connects the core to the page, and stands in for its `bleak` Bluetooth library |
| `src/` | The interface (Svelte), Web Bluetooth, and the worker that runs Python with [Pyodide](https://pyodide.org) |
| `scripts/` | Packs the core for the browser, updates it, draws the app icons |

GitHub Actions publishes an image for every push to `main` and every `v*` tag. In a fork, it goes to `ghcr.io/<owner>/<repository>`.

## Credits

- [OpenCaster](https://github.com/Blues-Hailfire/OpenCaster) by Blues-Hailfire: the core and all the hard work with the wands
- [uuyyyuu/magic-caster-spellbook](https://github.com/uuyyyuu/magic-caster-spellbook): spell data and media
- [eigger/hass-magic-caster-wand](https://github.com/eigger/hass-magic-caster-wand): the gesture diagrams on the spell cards and behind the spell shapes (MIT)

Magic Caster is a Warner Bros. product. This is an unofficial project, not affiliated with or endorsed by Warner Bros.
