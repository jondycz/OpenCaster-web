"""
A CastSession that rides out flickering touch pads.

The core ends a cast the moment any pad reads as released, but a pad can drop
out for a moment while it's held.  Here a release during a cast counts only
once it has lasted RELEASE_S.  Motion received meanwhile waits: if the pad comes
back it joins the cast, otherwise the cast ends exactly where the pad was let go.
"""

import asyncio

from opencaster.casting import CastSession

RELEASE_S = 0.35


class SteadySession(CastSession):
    def __init__(self, *args, **kw):
        super().__init__(*args, **kw)
        self.paused = False             # pads are shown but open no casts (while setting them up)
        self._raw = 0                   # the pads as the wand reports them
        self._let_go: dict = {}         # pad → (when, timer), for releases not yet believed
        self._waiting: list = []        # (when, samples) received since the first of them

    def feed_buttons(self, mask: int):
        before, self._raw = self._raw, mask & 0x0F
        if self.paused:
            self._mask = self._raw
            self._emit("pads", self.pads)
            return
        if not self.active:
            self._forget()
            super().feed_buttons(self._raw)
            return
        now = self.clock()
        for pad in range(4):
            bit = 1 << pad
            if self._raw & bit and pad in self._let_go:
                at, timer = self._let_go.pop(pad)
                timer.cancel()
                self._emit("flicker", (pad, now - at))
            elif before & ~self._raw & ~self._overrides & bit:
                self._let_go[pad] = (now, asyncio.get_running_loop().call_later(
                    RELEASE_S, self._released, pad))
        if not self._let_go:
            self._catch_up()

    def feed_imu(self, samples):
        if self._let_go and self.active:
            self._waiting.append((self.clock(), samples))
        else:
            super().feed_imu(samples)

    @property
    def pads(self) -> int:
        return self._raw | self._overrides

    def pause(self, on: bool):
        if on and self.active:
            self.reset()
        self.paused = on

    def reset(self):
        self._forget()
        self.paused = False
        self._raw = 0
        super().reset()

    def set_motion(self, motion):
        self._forget()
        super().set_motion(motion)

    def _released(self, pad: int):
        """The pad stayed released: end the cast as of the moment it was let go."""
        at, _ = self._let_go[pad]
        self._catch_up(at)
        rest, self._waiting = self._waiting, []
        self._forget()
        clock, self.clock = self.clock, lambda: at
        try:
            super().feed_buttons(self._raw)
        finally:
            self.clock = clock
        for _, samples in rest:
            super().feed_imu(samples)

    def _catch_up(self, until: float = float("inf")):
        while self._waiting and self._waiting[0][0] <= until:
            super().feed_imu(self._waiting.pop(0)[1])

    def _forget(self):
        for _, timer in self._let_go.values():
            timer.cancel()
        self._let_go.clear()
        self._waiting.clear()
