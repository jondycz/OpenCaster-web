"""
A drop-in stand-in for the parts of `bleak` that opencaster.wand uses, over
Web Bluetooth.

A page can't scan freely: it only sees devices the user has allowed in the
browser's chooser (or allowed before, where the browser remembers that).  So
"scanning" here means reporting those devices, and any advertisement the
browser delivers for them.

The browser side is a transport object set with attach():
    async connect(id), async disconnect(id)
    async write(id, uuid, data: bytes, response: bool)
    async read(id, uuid) -> bytes
    async start_notify(id, uuid), async stop_notify(id, uuid)
and it reports back through device_seen(), notified() and disconnected().
"""

import asyncio
import time
from typing import Callable, Optional

__all__ = ["BleakClient", "BleakScanner", "BleakError", "BLEDevice", "AdvertisementData"]

ADVERT_FRESH_S = 10.0       # an advertisement this recent means "in range"


class BleakError(Exception):
    pass


class BLEDevice:
    def __init__(self, address: str, name: str, device_id: str):
        self.address, self.name, self.details = address, name, device_id
        self.seen = time.monotonic()
        self.advertises = False     # the browser has delivered an advertisement for it

    @property
    def in_range(self) -> bool:
        """Without advertisements to go by, assume an allowed device is there."""
        return not self.advertises or time.monotonic() - self.seen < ADVERT_FRESH_S


class AdvertisementData:
    def __init__(self, local_name: Optional[str]):
        self.local_name = local_name
        self.rssi = None
        self.service_uuids, self.manufacturer_data, self.service_data = [], {}, {}


_transport = None
_address_for: Callable[[str], str] = lambda name: name
_devices: dict = {}         # browser device id → BLEDevice
_scanners: set = set()
_clients: dict = {}         # browser device id → connected BleakClient


# ── browser side ──────────────────────────────────────────────────────────────

def attach(transport, address_for: Optional[Callable[[str], str]] = None):
    """Set the transport, and how a device's name becomes its address (browsers
    hide the MAC address)."""
    global _transport, _address_for
    _transport = transport
    if address_for:
        _address_for = address_for


def device_seen(device_id: str, name: str, advertisement: bool = False) -> BLEDevice:
    """The user allowed this device, or it advertised."""
    device = _devices.get(device_id)
    if device is None:
        base = address = _address_for(name)
        n, taken = 2, {d.address for d in _devices.values()}
        while address in taken:             # two devices with one name
            address, n = f"{base}#{n}", n + 1
        device = _devices[device_id] = BLEDevice(address, name, device_id)
    device.seen = time.monotonic()
    device.advertises = device.advertises or advertisement
    for scanner in tuple(_scanners):
        scanner._report(device)
    return device


def notified(device_id: str, uuid: str, data: bytes):
    client = _clients.get(device_id)
    callback = client._callbacks.get(uuid.lower()) if client else None
    if callback:
        client.mtu_size = max(client.mtu_size, len(data) + 3)
        callback(uuid, bytearray(data))


def disconnected(device_id: str):
    client = _clients.pop(device_id, None)
    if client:
        client._drop()


# ── bleak API ─────────────────────────────────────────────────────────────────

class BleakScanner:
    def __init__(self, detection_callback=None, service_uuids=None, **_kw):
        self._callback = detection_callback
        self._found: dict = {}

    def _report(self, device: BLEDevice):
        adv = AdvertisementData(device.name)
        self._found[device.address] = (device, adv)
        if self._callback:
            self._callback(device, adv)

    async def start(self):
        _scanners.add(self)
        for device in tuple(_devices.values()):
            if device.in_range:
                self._report(device)

    async def stop(self):
        _scanners.discard(self)

    async def __aenter__(self):
        await self.start()
        return self

    async def __aexit__(self, *_exc):
        await self.stop()

    @property
    def discovered_devices(self) -> list:
        return [d for d, _ in self._found.values()]

    @property
    def discovered_devices_and_advertisement_data(self) -> dict:
        return dict(self._found)

    @classmethod
    async def discover(cls, timeout: float = 5.0, return_adv: bool = False, **kw):
        async with cls(**kw) as scanner:
            await asyncio.sleep(timeout)
        return scanner.discovered_devices_and_advertisement_data if return_adv \
            else scanner.discovered_devices


class BleakClient:
    def __init__(self, address_or_ble_device, disconnected_callback=None, timeout: float = 10.0, **_kw):
        if isinstance(address_or_ble_device, BLEDevice):
            self._device = address_or_ble_device
        else:
            want = str(address_or_ble_device).upper()
            self._device = next((d for d in _devices.values() if d.address.upper() == want), None)
        self.address = self._device.address if self._device else str(address_or_ble_device)
        self.mtu_size = 23          # Web Bluetooth hides it: grows with the packets that arrive
        self._disconnected_callback = disconnected_callback
        self._timeout = timeout
        self._connected = False
        self._callbacks: dict = {}

    @property
    def is_connected(self) -> bool:
        return self._connected

    def _drop(self):
        was, self._connected = self._connected, False
        self._callbacks.clear()
        if was and self._disconnected_callback:
            self._disconnected_callback(self)

    async def connect(self, **_kw) -> bool:
        if self._device is None:
            raise BleakError("not allowed in this browser yet - use Connect wand")
        device_id = self._device.details
        _clients[device_id] = self
        self._connected = True      # so a drop while connecting is noticed
        try:
            await asyncio.wait_for(_transport.connect(device_id), self._timeout)
            if not self._connected:
                raise BleakError("disconnected while connecting")
        except BaseException as e:
            self._connected = False
            if _clients.get(device_id) is self:
                del _clients[device_id]
            await self._quietly(_transport.disconnect(device_id))
            if isinstance(e, TimeoutError):
                raise BleakError("no answer - is it switched on and in range?") from None
            raise
        return True

    async def disconnect(self) -> bool:
        if self._device is not None and _clients.get(self._device.details) is self:
            del _clients[self._device.details]
            await self._quietly(_transport.disconnect(self._device.details))
        self._drop()
        return True

    @staticmethod
    async def _quietly(coro):
        try:
            await coro
        except Exception:
            pass

    def _check(self) -> str:
        if not self._connected:
            raise BleakError("not connected")
        return self._device.details

    async def write_gatt_char(self, char, data, response: Optional[bool] = None):
        await _transport.write(self._check(), str(char).lower(), bytes(data), bool(response))

    async def read_gatt_char(self, char, **_kw) -> bytearray:
        return bytearray(await _transport.read(self._check(), str(char).lower()))

    async def start_notify(self, char, callback, **_kw):
        uuid, device_id = str(char).lower(), self._check()
        self._callbacks[uuid] = callback
        try:
            await _transport.start_notify(device_id, uuid)
        except BaseException:
            self._callbacks.pop(uuid, None)
            raise

    async def stop_notify(self, char):
        uuid = str(char).lower()
        self._callbacks.pop(uuid, None)
        await _transport.stop_notify(self._check(), uuid)

    async def __aenter__(self):
        await self.connect()
        return self

    async def __aexit__(self, *_exc):
        await self.disconnect()
