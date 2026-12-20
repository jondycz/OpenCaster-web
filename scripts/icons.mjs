// One-off: draws public/icons/ from the OpenCaster app icon. Needs Edge or Chrome installed.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const svg = await readFile('OpenCaster/opencaster/gui/assets/opencaster-icon-1c-dark.svg');
const src = `data:image/svg+xml;base64,${svg.toString('base64')}`;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
for (const [name, size, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-maskable-512', 512, 0.12]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:${pad ? '#17142a' : 'transparent'}"><img src="${src}" style="display:block;width:${size * (1 - 2 * pad)}px;padding:${size * pad}px">`);
  await page.waitForFunction(() => document.images[0].complete);
  await writeFile(`public/icons/${name}.png`, await page.screenshot({ omitBackground: !pad }));
}
await browser.close();
