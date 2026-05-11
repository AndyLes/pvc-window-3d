// Screenshot driver: launches system Chrome via puppeteer-core, navigates to
// the running Vite dev server with URL params that drive the scene's leva
// initial values (handlePos, camera, outdoorAnthracite, indoorAnthracite,
// showFloor), waits for the canvas + a settling delay, then writes PNGs to
// scripts/renders/.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, 'renders');
const BASE = 'http://127.0.0.1:5174/';

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe';

const SHOTS = [
  {
    file: '01-outdoor-closed-white.png',
    q: { camera: 'outdoor', handlePos: 'closed', outdoorAnthracite: 'false', indoorAnthracite: 'false' },
  },
  {
    file: '03-indoor-closed-white.png',
    q: { camera: 'interior', handlePos: 'closed', outdoorAnthracite: 'false', indoorAnthracite: 'false' },
  },
  {
    file: '09-outdoor-mid-tilt.png',
    q: { camera: 'outdoor', handlePos: 'tilt', outdoorAnthracite: 'false', indoorAnthracite: 'false' },
  },
  {
    file: '10-outdoor-mid-open.png',
    q: { camera: 'outdoor', handlePos: 'open', outdoorAnthracite: 'false', indoorAnthracite: 'false' },
  },
  // Per user spec 2026-05-12: handle 'open' angle mirrors with hingeSide.
  // Capture indoor view (where the handle is visible) for both DIN-LEFT
  // (hingeSide='right', handle on LEFT stile, lever points RIGHT) and
  // DIN-RIGHT (hingeSide='left', handle on RIGHT stile, lever points
  // LEFT) so the lever direction is verifiable.
  {
    file: '11-indoor-open-hingeRight.png',
    q: { camera: 'interior', handlePos: 'open', hingeSide: 'right', outdoorAnthracite: 'false', indoorAnthracite: 'false' },
  },
  {
    file: '12-indoor-open-hingeLeft.png',
    q: { camera: 'interior', handlePos: 'open', hingeSide: 'left', outdoorAnthracite: 'false', indoorAnthracite: 'false' },
  },
];

function buildUrl(q) {
  const sp = new URLSearchParams(q);
  return `${BASE}?${sp.toString()}`;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle'],
    defaultViewport: { width: 1280, height: 900, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error' || t === 'warning') console.log(`[${t}]`, m.text());
  });

  for (const shot of SHOTS) {
    const url = buildUrl(shot.q);
    process.stdout.write(`-> ${shot.file}  (${url})\n`);
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60_000 });
    await page.waitForSelector('canvas', { timeout: 30_000 });
    // Hide leva panel for cleaner screenshots.
    await page.addStyleTag({
      content: '#leva__root, .leva-c-kWgxhW, [class*="leva"] { display: none !important; }',
    });
    // Give three.js + animations a moment to settle (the open/tilt animations
    // run for ~1.6 s in the demo cycle but the static handlePos snap should be
    // near-instant; still wait so shadows/IBL/etc. render at full quality).
    await new Promise((r) => setTimeout(r, 2500));
    const out = path.join(OUT_DIR, shot.file);
    await page.screenshot({ path: out, type: 'png' });
    console.log(`   wrote ${out}`);
  }

  await browser.close();
  console.log('done');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
