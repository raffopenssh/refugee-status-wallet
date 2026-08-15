# refugeestatus.eu

Anonymous, tamper-evident tracking of refugee whereabouts. Refugees register
and receive a public anonymous ID (RS-XXXX-XXXX) plus a one-time secret token.
They check in with timestamp/GPS/center/status, upload documents, and issue
consent share codes for NGOs. Public sees only anonymous aggregates.

## Architecture

- `web/` — Vite + React + TypeScript frontend. Dev server on port **8000**
  (exe.dev proxy default: https://refugeestatus.exe.xyz/). Proxies `/api` to the backend.
- `server/` — Express + better-sqlite3 API on **127.0.0.1:8787**.
  DB file: `server/refugeestatus.db` (WAL mode).

## Conventions

- **No emojis anywhere in the UI.** Plain-text markers only (`[rs]`, `[doc]`, `!`, `OK`);
  the few icons are inline stroked SVG (`Icon`, `CloseIcon` in `App.tsx`).
- **Design system lives in `web/src/index.css`** — CSS custom properties for
  color/radius/shadow/easing (`--accent`, `--r-md`, `--sh-1`, `--ease`, …).
  Use them; do not hardcode hex values or ad-hoc radii in components.
  Buttons: base + `.primary` / `.danger` / `.ghost` / `.sm` / `.wide`.
  Every interactive control is >= 44px tall on touch.
- **Mobile-first**: `nav` becomes a fixed frosted bottom tab bar below 640px;
  the public case table switches to a card list (`useMedia('(max-width: 640px)')`).
  Desktop keeps the table and widens the container at 720px+.
- **Charts are hand-rolled SVG/CSS**, no chart library: `Spark` (status band +
  event ticks), `Donut` (status split), `.bar`/`.kpi` (per-center, KPIs).
- There is **no emergency alarm feature** (removed): no `/api/alert*` endpoints,
  no `has_alert` field. Legacy `alert` events in old chains stay untouched.
- **Append-only event log**: never UPDATE/DELETE rows in `events`. Each event is
  hash-chained (`hash = sha256(prev_hash + canonical payload)`) → tamper-evident,
  publicly auditable via `GET /api/audit/:anonId`.
- **Privacy**: secret tokens stored only as sha256. Public endpoint exposes no GPS,
  notes, or documents. Private data requires `X-Case-Token` (owner) or
  `X-Share-Code` (NGO consent, expiring, revocable).
- IDs use a confusion-free alphabet (no 0/O/1/I/L).
- i18n in `web/src/i18n.ts` (en, de, ar, fa, so, ps, fr, uk); RTL handled via `dir`.
- Centers seeded in `server/db.js` (Austria: reception, detention/PAZ,
  federal care incl. container-only facilities). Add countries there.
- **One-stop My case**: no welcome/two-step. New visitors land on "pick a
  6-digit PIN" and the case exists (`POST /api/register` with the chosen PIN);
  the result is a single `KeepCard` (QR + link + PIN) with real save actions
  (share-sheet/PNG download, copy, print) and a nudge before continuing.
  Returning users go through `Rejoin` (QR/photo/link + PIN). Inside the case,
  "my key" (`MyKey`) shows the same card and can **change the PIN without
  invalidating the QR** (`POST /api/pin` keeps `rejoin_hash`); rotating the
  QR/link requires `{ new_link: true }` plus a confirm.
- A dismissible `StartHint` on the public tab points first-time visitors at
  "My case" (hidden for 7 days after "Not now"; suppresses the duplicate
  add-case card while visible).
- **Pre-printed invites**: staff (Help tab) generate batches of one-time
  first-login QR stickers (`POST /api/invites`, plain keys shown once, stored
  as hashes only, no anon_id link). Refugee scans `/?invite=KEY`, picks a PIN
  (`POST /api/invite/claim`); the printed QR then doubles as the rejoin QR.
  Batch status (`GET /api/invites/:batchId`) shows per-sticker used/unused with
  claim time truncated to the day, so stickers stay unlinkable to cases.
- **Staff keys**: `POST /api/invites` requires `X-Staff-Key`. Keys stored as
  sha256 in `staff_keys`; bootstrap key written once to `staff-bootstrap.key`
  next to the DB; mint/list/revoke via `/api/staff/keys` (delegation).
- **Docs encrypted at rest**: AES-256-GCM with per-case HKDF subkey from the
  master key in `server/keys.json` (gitignored, mode 600, `RS_KEYS` override;
  back up with the DB). Format `RSE1|iv|tag|ct`; legacy plaintext blobs are
  encrypted in place at startup (chain unaffected — hash covers doc_name only).
- **Offline proof**: `GET /api/proof/:anonId` (owner token) returns an
  Ed25519-signed `rsp1.<b64u payload>.<b64u sig>` snapshot (id, status, center,
  chain head/len — no GPS/notes). Verified in-browser via WebCrypto with cached
  `/api/proof-key`, or server fallback `POST /api/proof/verify`.
- **PWA/offline**: `web/public/sw.js` (never caches authenticated responses),
  `web/src/offline.ts` localStorage outbox replays queued check-ins on
  reconnect, tagging notes with the original offline timestamp.

## Build / run / test

```bash
# deps (node lives in ~/node, symlinked into ~/.local/bin)
cd web && npm install
cd server && npm install

# run (systemd, already enabled)
sudo systemctl restart refugee-api refugee-web
journalctl -u refugee-api -f

# run manually
node server/index.js          # API :8787
cd web && npm run dev         # frontend :8000

# typecheck / production build
cd web && npx tsc -b && npm run build

# smoke test
curl -s -X POST localhost:8787/api/register -H 'Content-Type: application/json' -d '{}'
curl -s localhost:8787/api/public
curl -s localhost:8787/api/audit/<ANON_ID>   # chain_intact must be true
```

## Deployment notes

- Vite `allowedHosts` must include `refugeestatus.exe.xyz` (see `web/vite.config.ts`).
- Dev server binds 0.0.0.0:8000; API deliberately binds 127.0.0.1 only.
- For production, replace the Vite dev service with `npm run build` + static serving.
