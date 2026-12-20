"""
Hosts the unmodified opencaster core in a browser worker: events out as
JSON, commands in by name.  This is the web counterpart of the desktop's
opencaster.gui (bridge, state and the environment page's glue); every rule
stays in the opencaster package.
"""

import asyncio
import dataclasses
import json
import logging
import math
import re
from pathlib import Path

import bleak
import numpy as np

import steady
from opencaster import core as core_module
from opencaster import elements, npc
from opencaster.casting import CastResult, CastSizes, spell_key
from opencaster.casting.session import MIN_GESTURE_DEG
from opencaster.core import MODES, POOLS, OpenCaster
from opencaster.duel import CAST_S_RANGE, CLUB_MAX_PLAYERS, CLUB_ORDERS, ClashDuel, ClubDuel, Duel
from opencaster.environment import LEVITATING, Outcome, Pumpkin
from opencaster.settings import HOUSES
from opencaster.spellbook import MASTERY_CASTS, SpellInfo
from opencaster.wand import DeviceInfo, protocol

LEVIOSA = "Wingardium Leviosa"
TRAIL_POINTS = 400                      # live trails are thinned to about this many points
STATE_FILES = ("settings.json", "progress.json", "wand_profiles.json", "casts/casts.jsonl")
core_module.CastSession = steady.SteadySession

PADS_REPLY_S = 10                       # how long a wand may take to recalibrate its pads
PADS_NOTICE_S = 1.5                     # and to notice that they're held
# The wand's own pad thresholds, more sensitive than the ones the core sets.
SENSITIVE_PADS = tuple(bytes([protocol.Msg.BUTTON_SET_THRESHOLD, pad, 5 if pad < 4 else 8]) for pad in range(8))
_MAC = re.compile(r"([0-9A-F]{2}:){5}[0-9A-F]{2}")


class Host:
    def __init__(self, post, transport, data_dir="/data", media_dir="/media"):
        """post(name, json_args) delivers an event to the page."""
        self._post = post
        self.data, self.media_dir = Path(data_dir), Path(media_dir)
        bleak.attach(transport, self._address_for)
        self.core = OpenCaster(
            media_dir=self.media_dir, casts_file=self.data / "casts" / "casts.jsonl",
            profiles_file=self.data / "wand_profiles.json", progress_file=self.data / "progress.json",
            settings_file=self.data / "settings.json", use_api=False)
        # Allowed devices are reported at once, so scans needn't last; and there's
        # nothing to rescan for until the user or the browser brings a device.
        self.core.manager.auto_connect = False
        self.core.manager.SCAN_S = 0.3
        self.sizes = CastSizes(self.core.cast_log.load(), MIN_GESTURE_DEG)
        self.diagnostics = False
        self.env_open = False
        self.pumpkin = Pumpkin()
        self._steer = None              # the wand steering the floating pumpkin
        self._expiry = None
        self._pads_timers: dict = {}    # wands recalibrating their pads → timeout
        self._sensitive: set = set()    # wands that need SENSITIVE_PADS
        self._tasks: set = set()
        self.core.events.on("*", self._on_event)

    # ── lifecycle ─────────────────────────────────────────────────────────────

    def start(self) -> str:
        self._spawn(self.core.run())
        return self._json(self.hello())

    def _spawn(self, coro):
        task = asyncio.ensure_future(coro)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def hello(self) -> dict:
        return {
            "ble": {"service": protocol.SERVICE_UUID, "battery": protocol.BATTERY_UUID,
                    "prefixes": [protocol.WAND_PREFIX, protocol.BOX_PREFIX]},
            "settings": self.core.settings.snapshot(), "progress": self.core.progress.counts,
            "library": self.library(), "houses": HOUSES, "mastery_casts": MASTERY_CASTS,
            "elements": {"names": elements.NAMES, "beats": elements.BEATS, "spells": elements.SPELLS},
            "duel": {"modes": MODES, "pools": POOLS, "orders": CLUB_ORDERS, "levels": npc.LEVELS,
                     "npc": npc.NPC, "club_max": CLUB_MAX_PLAYERS, "cast_s_range": CAST_S_RANGE,
                     "cast_s": {d.mode: d.default_cast_s for d in (Duel, ClashDuel, ClubDuel)}},
            "media_pack": self._media_pack(), "env": self._env_state(),
        }

    @staticmethod
    def _media_pack():
        """Where upstream gets the media pack, for a download link."""
        try:
            from opencaster import media_pack
            return {"url": media_pack.URL, "size": media_pack.SIZE}
        except Exception:
            return None

    def _address_for(self, name: str) -> str:
        """Browsers hide MAC addresses, so a wand is known by its name – or by
        the MAC a profile imported from the desktop app has for that name."""
        try:
            profiles = json.loads((self.data / "wand_profiles.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return name
        hits = [(e.get("last_connected", ""), a) for a, e in profiles.items()
                if isinstance(e, dict) and e.get("name") == name and _MAC.fullmatch(a)]
        return max(hits)[1] if hits else name

    # ── commands from the page ────────────────────────────────────────────────

    def call(self, name: str, args: str) -> str:
        """A host command (cmd_<name>) or any public method of the core."""
        fn = getattr(self, f"cmd_{name}", None)
        if fn is None:
            fn = None if name.startswith("_") else getattr(self.core, name, None)
            if not callable(fn):
                raise KeyError(f"unknown command {name!r}")
        return self._json(fn(*json.loads(args)))

    def cmd_device(self, device_id: str, name: str, advertisement: bool, connect: bool):
        """A device the user picked (connect), or one the browser remembers."""
        address = bleak.device_seen(device_id, name, advertisement).address
        manager = self.core.manager
        if connect and not name.startswith(protocol.BOX_PREFIX):
            async def link():
                await manager.scan()
                self.core.connect(address)
            self._spawn(link())
        elif not manager.is_wanted(address):
            manager.request_scan()          # connects boxes and the wands used last time
        return address

    def _wand(self, address: str):
        wand = self.core.manager.wands.get(address)
        if wand is None:
            raise ValueError("The wand isn't connected")
        return wand

    def cmd_pause_casting(self, address: str, on: bool):
        session = self.core.sessions.get(address)
        if session:
            session.pause(on)

    def cmd_set_sensitive_pads(self, addresses: list):
        self._sensitive = set(addresses)

    def cmd_check_pads(self, address: str):
        """The user is holding all four pads: are they noticed? If not, make them more sensitive."""
        wand, session = self._wand(address), self.core.sessions[address]

        async def noticed():
            for _ in range(round(PADS_NOTICE_S / 0.05)):
                if session.pads == 0x0F:
                    return True
                await asyncio.sleep(0.05)
            return False

        async def check():
            if not await noticed() and address not in self._sensitive:
                self._sensitive.add(address)
                await self._set_sensitive(wand)
                await noticed()
            self._emit("pads_checked", address, session.pads, address in self._sensitive)
        self._spawn(check())

    @staticmethod
    async def _set_sensitive(wand):
        try:
            for command in SENSITIVE_PADS:
                await wand.write(command)
                await asyncio.sleep(protocol.HW_INIT_GAP_S)
        except Exception as e:              # the link went; it's set again on reconnecting
            logging.getLogger(__name__).debug("pad sensitivity: %s", e)

    def cmd_recalibrate_pads(self, address: str):
        """Make the wand learn what untouched pads are like; it answers when it's done."""
        wand = self._wand(address)
        if address in self._pads_timers:
            return
        self._pads_timers[address] = asyncio.get_running_loop().call_later(
            PADS_REPLY_S, self._pads_done, address, False)

        async def ask():
            try:
                await wand.write(bytes([protocol.Msg.FACTORY_UNLOCK, 0x55, 0xAA]))
                await wand.write(bytes([protocol.Msg.BUTTON_CALIBRATION_BASELINE]))
            except Exception:
                self._pads_done(address, False)
        self._spawn(ask())

    def _pads_done(self, address: str, ok: bool):
        timer = self._pads_timers.pop(address, None)
        if timer:
            timer.cancel()
            self._emit("pads_calibrated", address, ok)

    def cmd_typical(self, spell=None) -> float:
        return self.sizes.typical(spell)

    def cmd_cast_count(self) -> int:
        return self.core.cast_log.count()

    def cmd_set_diagnostics(self, on: bool):
        self.diagnostics = bool(on)

    def cmd_export_state(self) -> dict:
        return {f: (self.data / f).read_text(encoding="utf-8")
                for f in STATE_FILES if (self.data / f).is_file()}

    def cmd_import_state(self, files: dict):
        """Replace saved state; the page must restart the core afterwards.
        Everything is checked before anything is written."""
        clean = {}
        for name, text in files.items():
            if name not in STATE_FILES:
                raise ValueError(f"unexpected file {name}")
            if name.endswith(".jsonl"):
                lines = [line for line in text.splitlines() if line.strip()]
                for i, line in enumerate(lines, 1):
                    if not isinstance(self._parse(line, f"{name}, cast {i}").get("trail"), list):
                        raise ValueError(f"{name}, cast {i}: not a recorded cast")
                text = "".join(line + "\n" for line in lines)
            else:
                data = self._parse(text, name)
                if name == "progress.json" and not all(type(v) is int and v >= 0 for v in data.values()):
                    raise ValueError("progress.json: cast counts must be whole numbers")
                if name == "wand_profiles.json" and not all(isinstance(v, dict) for v in data.values()):
                    raise ValueError("wand_profiles.json: not a list of wands")
            clean[name] = text
        self.core.stop()
        for name, text in clean.items():
            path = self.data / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")

    @staticmethod
    def _parse(text: str, where: str) -> dict:
        try:
            data = json.loads(text)
        except ValueError as e:
            raise ValueError(f"{where}: not valid JSON ({e})") from None
        if not isinstance(data, dict):
            raise ValueError(f"{where}: unexpected content")
        return data

    # environment page ------------------------------------------------------------

    def cmd_open_environment(self, on: bool):
        self.env_open = bool(on)
        if not on:
            self._stop_steer()
        self.core.set_free_cast(on)
        return self._env_state()

    def cmd_reset_environment(self):
        self._stop_steer(drop=False)
        self.pumpkin.reset()
        self._env_changed()

    def _env_state(self) -> dict:
        colour = None
        if self._steer:
            info = self.core.spellbook.get(LEVIOSA)
            colour = info.colors[0] if info and info.colors else self.core.wand_color(self._steer)
        return {**dataclasses.asdict(self.pumpkin), "present": self.pumpkin.present, "steering": colour}

    def _env_changed(self, out=None, before=None, wand=None):
        self._emit("env", {"state": self._env_state(), "outcome": out, "before": before, "wand": wand})
        if self._expiry:
            self._expiry.cancel()
            self._expiry = None
        at = self.pumpkin.next_expiry()
        if at is not None:
            self._expiry = asyncio.get_running_loop().call_later(
                max(0.01, at - self.pumpkin.clock()) + 0.03, self._env_expire)

    def _env_expire(self):
        self.pumpkin.expire()
        self._env_changed()

    def _env_spell(self, spell: dict):
        m, wand = self.pumpkin, spell["wand"]
        m.house_color = HOUSES.get(self.core.settings.house)
        before = {"contents": m.contents, "pose": m.pose}
        out = m.cast(spell["name"])
        if spell_key(out.spell) == spell_key(LEVIOSA) and m.pose == LEVITATING and not out.blocked \
                and wand in self.core.wands:
            if self._steer and self._steer != wand:
                self.core.set_aim(self._steer, False)
            self._steer = wand
            self.core.set_aim(wand, True, LEVIOSA)
            out = Outcome(out.spell, out.text + " – move your wand to steer it", out.fx, out.blocked)
        elif self._steer and (m.pose != LEVITATING or m.movable):
            self._stop_steer()              # knocked down, bound or glued
        self._env_changed(out, before, wand)

    def _stop_steer(self, drop: bool = True):
        wand, self._steer = self._steer, None
        if not wand:
            return
        self.core.set_aim(wand, False)
        before = {"contents": self.pumpkin.contents, "pose": self.pumpkin.pose}
        self._env_changed(self.pumpkin.let_go() if drop else None, before, wand)

    # ── events to the page ────────────────────────────────────────────────────

    def _on_event(self, name: str, *args):
        if name == "imu" and not self.diagnostics or name == "aim" and args[0] != self._steer:
            return
        if name == "library":
            args = (self.library(),)
        elif name == "log":
            if args[1] == protocol.CalibrationDone("button"):
                self._pads_done(args[0].address, True)
            args = (args[0], protocol.describe(args[1]))
        elif name == "trail":
            args = (args[0], self._thin(args[1]))
        elif name == "label_needed":        # the page only asks about it: no raw motion
            r = args[1]
            args = (args[0], {"predicted": r["predicted"], "accepted": r["accepted"],
                              "target": r["target"], "scores": r["scores"][:5]})
        elif name == "labelled":
            label, total, record = args[1]
            if label is not None:
                self.sizes.add(dict(record, label=label))
            args = (args[0], {"label": label, "total": total})
        elif name == "window_open" and args[0] == self._steer:
            self._stop_steer()              # a new cast lets go of the charm
        elif name == "ready" and args[0].address in self._sensitive:
            self._spawn(self._set_sensitive(self._wand(args[0].address)))
        elif name == "disconnected":
            self._pads_done(args[0].address, False)
            if args[0].address == self._steer:
                self._stop_steer()
        elif name == "spell":
            args = (self._spell_event(args[0]),)
        self._emit(name, *args)
        if name == "spell" and self.env_open and args[0]["wand"] != npc.NPC \
                and not (self.core.duel and self.core.duel.active):
            self._env_spell(args[0])

    def _spell_event(self, s: dict) -> dict:
        info = s.get("info")
        return {**{k: v for k, v in s.items() if k != "info"},
                "colors": info.colors if info else (),
                "pronunciation": info.pronunciation if info else "",
                "sound": info.sound() if info else None, "video": info.video if info else None}

    @staticmethod
    def _thin(trail):
        step = math.ceil(len(trail) / TRAIL_POINTS)
        return trail if step <= 1 else np.vstack([trail[:-1:step], trail[-1:]])

    def library(self) -> dict:
        book, spells = self.core.spellbook, []
        for t in self.core.library.templates:
            i = book.get(t.name) or SpellInfo(t.name, t.key)
            spells.append({
                "name": t.name, "key": t.key, "outline": t.outline, "element": elements.element_of(t.name),
                "pronunciation": i.pronunciation, "subtitle": i.subtitle, "description": i.description,
                "notable_uses": i.notable_uses, "type": i.spell_type,
                "difficulty": i.difficulty_name if i.description else "",
                "color": i.color, "colors": i.colors, "effects": bool(i.wand_macros),
                "sounds": i.sounds, "video": i.video})
        return {"spells": spells, "media": book.media}

    def _emit(self, name: str, *args):
        self._post(name, self._json(args))

    def _json(self, value) -> str:
        return json.dumps(self._plain(value), allow_nan=False)

    def _plain(self, v):
        """Anything the core hands out → plain JSON values."""
        if v is None or isinstance(v, (bool, int, str)):
            return v
        if isinstance(v, (float, np.floating)):
            return round(float(v), 4) if math.isfinite(v) else None
        if isinstance(v, np.integer):
            return int(v)
        if isinstance(v, np.ndarray):
            return np.round(v.astype(float), 3).tolist()
        if isinstance(v, Path):             # media files, as a path inside the media folder
            return v.relative_to(self.media_dir).as_posix() if v.is_relative_to(self.media_dir) else str(v)
        if isinstance(v, DeviceInfo):
            return {"name": v.name, "address": v.address, "kind": v.kind}
        if isinstance(v, CastResult):
            ranked = list(v.ranked[:5])
            target = v.score_of(v.target) if v.target else None
            if target and target not in ranked:
                ranked.append(target)
            return self._plain({"trail": v.trail, "gate": v.gate, "ranked": ranked, "target": v.target,
                                "accepted": v.accepted, "spell": v.spell, "message": v.message(),
                                "best": v.best.spell if v.best else None})
        if isinstance(v, dict):
            return {str(k): self._plain(x) for k, x in v.items()}
        if isinstance(v, (list, tuple, set, frozenset)):
            return [self._plain(x) for x in v]
        if dataclasses.is_dataclass(v):
            return {f.name: self._plain(getattr(v, f.name)) for f in dataclasses.fields(v)}
        return str(v)


class JsTransport:
    """bleak's transport over the worker's JavaScript bridge (promises, typed arrays)."""

    def __init__(self, js):
        self._js = js

    async def connect(self, device_id):
        await self._js.connect(device_id)

    async def disconnect(self, device_id):
        await self._js.disconnect(device_id)

    async def write(self, device_id, uuid, data, response):
        from pyodide.ffi import to_js
        await self._js.write(device_id, uuid, to_js(data), response)

    async def read(self, device_id, uuid):
        return (await self._js.read(device_id, uuid)).to_bytes()

    async def start_notify(self, device_id, uuid):
        await self._js.startNotify(device_id, uuid)

    async def stop_notify(self, device_id, uuid):
        await self._js.stopNotify(device_id, uuid)


def create(post, js_transport) -> Host:
    logging.basicConfig(level=logging.WARNING, format="%(name)s: %(message)s")
    return Host(post, JsTransport(js_transport))


def notified(device_id, uuid, data):
    bleak.notified(device_id, uuid, data.to_bytes())


def disconnected(device_id):
    bleak.disconnected(device_id)
