// A virtual Magic Caster wand at the Bluetooth level: the packets a real one sends,
// packed as in opencaster.wand.protocol (gyro before accel, 19 samples per packet).
export const SERVICE = '57420001-587e-48a0-974c-544d6163c577';
export const WRITE = '57420002-587e-48a0-974c-544d6163c577';
export const NOTIFY = '57420003-587e-48a0-974c-544d6163c577';
export const BATTERY = '00002a19-0000-1000-8000-00805f9b34fb';
const RATE = 220, PER_PACKET = 19;
const ACCEL = 0.00048828125, GYRO = 0.0010908308;

export const pads = (mask) => Uint8Array.of(0x10, mask);
export const PACKET_MS = (PER_PACKET / RATE) * 1000;

/** samples: [ax, ay, az (g), gx, gy, gz (rad/s)] → IMU packets */
export function imuPackets(samples) {
  const out = [];
  for (let i = 0; i < samples.length; i += PER_PACKET) {
    const chunk = samples.slice(i, i + PER_PACKET);
    const data = new DataView(new ArrayBuffer(4 + chunk.length * 12));
    data.setUint8(0, 0x2c); data.setUint16(1, out.length, true); data.setUint8(3, chunk.length);
    chunk.forEach(([ax, ay, az, gx, gy, gz], n) => {
      [gx / GYRO, gy / GYRO, gz / GYRO, ax / ACCEL, ay / ACCEL, az / ACCEL].forEach((v, k) =>
        data.setInt16(4 + n * 12 + k * 2, Math.max(-32768, Math.min(32767, Math.round(v))), true));
    });
    out.push(new Uint8Array(data.buffer));
  }
  return out;
}

export const still = (seconds) => Array(Math.round(seconds * RATE)).fill([0, 0, 1, 0, 0, 0]);

/** Turn the tip this far right/up, in degrees. */
export function turn(right, up, seconds = 0.5) {
  const r = (d) => (d * Math.PI) / 180 / seconds;
  return Array(Math.round(seconds * RATE)).fill([0, 0, 1, r(up), 0, -r(right)]);
}

/** Move a level wand's tip along a spell's outline ([x, y] with y up, about -1..1). */
export function gesture(outline, size = 40, seconds = 1.4) {
  const n = Math.round(seconds * RATE), cum = [0];
  for (let i = 1; i < outline.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(outline[i][0] - outline[i - 1][0], outline[i][1] - outline[i - 1][1]));
  }
  const at = (d) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const k = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [0, 1].map((c) => (outline[i - 1][c] + (outline[i][c] - outline[i - 1][c]) * k) * (size / 2));
  };
  const rad = Math.PI / 180, total = cum.at(-1), out = [];
  for (let i = 0; i < n; i++) {
    const a = at((total * i) / n), b = at((total * (i + 1)) / n);
    out.push([0, 0, 1, (b[1] - a[1]) * rad * RATE, 0, -(b[0] - a[0]) * rad * RATE]);
  }
  return out;
}

/** Everything a wand sends for one cast. */
export const castPackets = (outline) =>
  [pads(0x0f), ...imuPackets([...still(0.1), ...gesture(outline), ...still(0.1)]), pads(0)];
