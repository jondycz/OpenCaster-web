export interface Icon { src: string; width: number; height: number; box: string }
const icons = new Map<string, Promise<Icon>>();
const PAD = 6;

/** An icon with the box around its visible stroke, so every icon fills its card the same way. */
export function loadIcon(src: string): Promise<Icon> {
  let icon = icons.get(src);
  if (!icon) {
    icon = measure(src);
    icon.catch(() => icons.delete(src));
    icons.set(src, icon);
  }
  return icon;
}

async function measure(src: string): Promise<Icon> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const { naturalWidth: width, naturalHeight: height } = img;
  const c = new OffscreenCanvas(width, height).getContext('2d')!;
  c.drawImage(img, 0, 0);
  const { data } = c.getImageData(0, 0, width, height);
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] <= 24) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = y;
  }
  const box = x1 < x0 ? [0, 0, width, height] : [x0 - PAD, y0 - PAD, x1 - x0 + 2 * PAD, y1 - y0 + 2 * PAD];
  return { src, width, height, box: box.join(' ') };
}
