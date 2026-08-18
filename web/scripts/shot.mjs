// Render an HTML file to PNG with the headless browser on this box.
// Used to build the social-card images from scripts/og.html — a real browser,
// so the same CSS tokens, the same fonts and the same RTL shaping as the app.
//
//   node scripts/shot.mjs <file.html> <out.png> [width] [height] [scale]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [file, out, W = 1200, H = 630, scale = 2] = process.argv.slice(2);
if (!file || !out) { console.error('usage: shot.mjs in.html out.png [w] [h] [scale]'); process.exit(2); }

const BIN = process.env.HEADLESS_SHELL || '/headless-shell/headless-shell';
const profile = mkdtempSync(join(tmpdir(), 'shot-'));
const port = 9500 + Math.floor(Math.random() * 400);
const proc = spawn(BIN, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${port}`, `--window-size=${W},${H}`, 'about:blank'],
  { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function target() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/list`); const j = await r.json();
      const p = j.find(x => x.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('browser did not start');
}

const ws = new WebSocket(await target());
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const waiting = new Map(); const events = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); }
  if (m.method && events.has(m.method)) { events.get(m.method)(); events.delete(m.method); }
});
const send = (method, params = {}) => new Promise(r => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const once = m => new Promise(r => events.set(m, r));

await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: +scale, mobile: false });
await send('Page.enable');
const loaded = once('Page.loadEventFired');
await send('Page.navigate', { url: /^https?:/.test(file) ? file : pathToFileURL(file).href });
await Promise.race([loaded, sleep(8000)]);
await send('Runtime.evaluate', { expression: 'document.fonts && document.fonts.ready', awaitPromise: true });
await sleep(250);
const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
  clip: { x: 0, y: 0, width: +W, height: +H, scale: +scale } });
writeFileSync(out, Buffer.from(data, 'base64'));
ws.close(); proc.kill();
console.log(`${out} ${W}x${H} @${scale}x`);
process.exit(0);
