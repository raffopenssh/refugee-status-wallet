// Regenerate the social-card images from scripts/og.html.
//   node scripts/make-og.mjs
// Output: public/og.png (EN, 1200x630), public/og-de.png, public/og-square.png.
// Kept in git because the crawler has to fetch a file, not run our toolchain.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// A file:// page cannot read its own query string reliably across engines, so
// serve the source on a throwaway port instead. The renderer runs as an async
// child: with spawnSync the parent's event loop would be blocked and this very
// server could never answer the browser's request.
const srv = createServer(async (req, res) => {
  const body = await readFile(join(root, 'scripts', 'og.html'));
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
}).listen(0);
await new Promise(r => srv.once('listening', r));
const base = `http://127.0.0.1:${srv.address().port}/og.html`;

const shots = [
  ['?l=en', 'public/og.png', 1200, 630],
  ['?l=de', 'public/og-de.png', 1200, 630],
  ['?l=en&v=square', 'public/og-square.png', 1200, 1200],
];
for (const [q, out, w, h] of shots) {
  const code = await new Promise(res => spawn(process.execPath,
    [join(root, 'scripts/shot.mjs'), base + q, join(root, out), w, h, 1],
    { stdio: 'inherit' }).on('exit', res));
  if (code !== 0) { srv.close(); process.exit(code ?? 1); }
}
srv.close();
