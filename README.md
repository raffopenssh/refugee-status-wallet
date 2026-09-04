# refugeestatus.eu

Anonymous, tamper-evident tracking of refugee whereabouts. A refugee gets a
free anonymous ID (`RS-XXXX-XXXX`) and a hash-chained history of their own
journey. Nobody — not staff, not the server operator — can silently rewrite
what was recorded. Nobody sees names, GPS, documents, or notes without the
person's explicit consent.

**ALPHA** — early test version. Not a substitute for legal counsel.

Open source under the [MIT licence](LICENSE); third-party data sources are
listed below the licence text and on the in-app page `#/license`.

## Who uses it, and how

### Refugee
1. **Register** — one tap, no name, no papers. Gets: anonymous ID, a one-time
   secret token (kept in the browser), a rejoin QR/link, and a 6-digit PIN.
2. **Check in** — status (reception / detention / free / …), optional center,
   note, GPS. Works **offline**: check-ins are queued on the phone and sent
   automatically when connectivity returns (original time is preserved).
3. **Documents** — photograph official letters (Bescheid, Ladung, …). Stored
   AES-256-GCM encrypted at rest; never public.
4. **Appointments** — deadlines with overdue flags and `.ics` calendar export
   (phone reminds 2 days + 3 hours before; no email/phone number needed).
5. **Share** — issue an expiring, revocable consent code so an NGO/lawyer can
   see the private case. Every access is logged and visible to the owner.
6. **Offline proof** — generate a signed QR snapshot of ID + status +
   chain head. Anyone can verify it later **without internet**.
7. **Erase** — wipes private data (GPS/notes/documents), revokes all share
   codes, leaves a tombstone; the chain stays intact.
8. **Rejoin** — on any phone: scan the rejoin QR (or printed invite sticker)
   and enter the PIN. Old token is rotated out.
9. **Locked by default** — "My case" asks for the PIN even on the phone that
   created it (session unlock, 1 h idle, one-tap "Lock"). A borrowed, shared or
   confiscated phone shows nothing but a PIN screen.
10. **Family** — link the cases of people travelling together (see below).

### NGO / lawyer / caseworker
- Open a case read-only via consent code (`/?id=…&share=…` QR).
- Verify offline proofs (Help tab): scan/paste → Ed25519 signature checked
  locally on the device, works with no network.
- Audit any case: `GET /api/audit/:anonId` recomputes the hash chain.

### Staff (reception centers, NGOs) — requires a staff key
- **Pre-printed invite stickers** (Help tab): generate a batch of one-time
  first-login QR codes to stick on paper files. Codes are inactive until a
  person claims one with their own PIN; the server never learns which sticker
  belongs to which case. Batch status shows used/unused per sticker with claim
  time truncated to the day (unlinkability).
- Staff keys are bearer secrets, stored hashed. The first key is written to
  `staff-bootstrap.key` next to the DB on first start; more keys are minted
  and revoked by delegation (`/api/staff/keys`).

### Public
- Anonymous aggregate table: ID, status, days in system, days held, activity
  sparkline, and a confirmation tier. No GPS, no notes, no documents.
- Statistics: EU Pact thresholds (decisions > 6 months, detention > 60 days),
  missing 30+ days, by-status/by-center breakdowns, plus a **data quality**
  block showing how many cases are counted and why.

## Family linking

A family is transferred, detained and released as a unit, but each member is a
separate anonymous case — and a mother cannot keep her toddler's record at all.
Households fix that without giving anyone power over anyone else:

- **No extra visibility.** Members see exactly what the public table shows about
  each other (ID, status, centre, last-seen day). Never GPS, notes, documents or
  appointments. Linking reveals the grouping, nothing else.
- **Consent in person.** Joining needs a single-use 6-character code that expires
  in 10 minutes and must be typed by the joiner. Nobody is added in absentia.
- **Exit is unilateral and instant.** One tap, no confirmation, no owner, no
  admin, nothing to block it with — the escape hatch if a relative or smuggler
  turns hostile. The others stop seeing the case immediately.
- **Small and capped.** 8 members per household, 4 dependents per guardian, one
  household per case. A household is a family, never a handler's fleet.
- **Children without phones** get a full case of their own (own ID, token, PIN,
  chain). Everything a guardian does is recorded in the *child's* chain as done
  by a guardian, and "hand over" gives the person fresh secrets the guardian
  never learns and cannot revoke.
- **No trust transfer.** Membership never upgrades a case's tier, so one staff
  sticker cannot legitimise seven invented relatives.

## Data quality: what stops a room full of fake cases

An anonymous register that anyone can write to can be spammed. Rather than
pretend otherwise, three layers make it expensive, worthless and visible — and
none of them asks for a name:

| Layer | Mechanism |
|---|---|
| Cost | Proof of work per registration; difficulty rises with the number of cases already created from the same network that day, capped so a real person always gets through. Staff invite stickers skip it. |
| Worth | Public figures count only *confirmed* cases: created from a staff sticker, or corroborated by activity on several days over time. New cases are shown, listed and counted separately. |
| Detection | Hourly correlation scan over signals bulk creation cannot avoid (same network + same day bursts, identical GPS cell and minute). Clusters drop out of the figures — never deleted, and un-flagged again once the case behaves like a real person. |

The counting rule and the per-tier counts are public (`/api/integrity`, and
`/api/stats?include=all` for the unweighted numbers). Families count as one
creator in the burst rule, so an arriving family of six is not mistaken for a
spam run. IP addresses are never stored: only `sha256(daily rotating pepper +
IP)`, with pepper and hash deleted after 7 days.

## Trust model

| Mechanism | Guarantee |
|---|---|
| Append-only event log, `hash = sha256(prev_hash + payload)` | History cannot be silently edited or deleted, by anyone |
| Public audit endpoint | Anyone can recompute the chain |
| Secret tokens stored as sha256; PIN as scrypt + lockout | Server compromise does not leak credentials |
| Documents encrypted (AES-256-GCM, per-case HKDF subkey) | DB file leak does not expose documents |
| Ed25519-signed offline proofs (`rsp1.…`) | Status snapshot verifiable with no server, no network |
| Consent codes: expiring, revocable, access-logged | Owner controls and sees all private-data access |
| PWA + offline queue | Works in detention/camps with no or flaky connectivity |
| PIN lock on the device's own case | A borrowed or seized phone reveals nothing |
| Family links are consent-based, capped, and exitable at any moment | Nobody can be tracked, held or hidden by a "relative" |

## Architecture

- `web/` — Vite + React + TypeScript PWA (port **8000**). Mobile-first app UI
  (bottom tab bar on phones, segmented nav on desktop; SVG donut/bar/sparkline
  charts, no chart dependency). Service worker:
  cache-first app shell, network-first public API with cache fallback;
  authenticated responses are never cached. Offline outbox in localStorage.
  8 languages (en de ar fa so ps fr uk), RTL-aware. No emojis in the UI.
- `server/` — Express + better-sqlite3 (127.0.0.1:**8787**). Single append-only
  `events` table plus centers, share codes, invites, staff keys.
  `server/keys.json` (gitignored, mode 600) holds the AES master key and the
  Ed25519 signing keypair — **back it up together with the DB**.

## Run

```bash
cd server && npm install && node index.js   # API :8787
cd web && npm install && npm run dev        # frontend :8000

# production (systemd units refugee-api / refugee-web already installed)
sudo systemctl restart refugee-api refugee-web

# tests + typecheck
cd server && npm test
cd web && npx tsc -b && npm run build
```

Environment: `RS_DB` (db path), `RS_KEYS` (keys path), `PORT`, `RS_REG_LIMIT`,
`RS_POW_BITS` / `RS_POW_MAX` (proof-of-work difficulty; `0` disables),
`RS_BURST_MIN` / `RS_CLONE_MIN` (correlation-scan thresholds).

See `AGENTS.md` for contributor conventions.
