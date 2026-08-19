# refugeestatus.eu

Anonymous, tamper-evident tracking of refugee whereabouts. Refugees register
and receive a public anonymous ID (RS-XXXX-XXXX) plus a one-time secret token.
They check in with timestamp/center/status, upload documents, and issue
consent share codes for NGOs. Public sees only anonymous aggregates.

## Architecture

- `web/` — Vite + React + TypeScript frontend. Dev server on port **8000**
  (exe.dev proxy default: https://refugeestatus.exe.xyz/). Proxies `/api` to the backend.
- `server/` — Express + better-sqlite3 API on **127.0.0.1:8787**.
  DB file: `server/refugeestatus.db` (WAL mode).

## Conventions

- **No emojis anywhere in the UI.** Plain-text markers only (`[rs]`, `[doc]`, `!`, `OK`);
  the few icons are inline stroked SVG (`Icon`, `CloseIcon` in `App.tsx`).
- **No coordinates are stored. Anywhere.** A check-in records timestamp, status
  and *facility*; `/api/checkin` and `/api/family/checkin` **discard** any
  `lat`/`lon` in the body rather than store it (old bundles and offline-queued
  check-ins still send them). The facility is resolved **on the device**:
  `web/src/geo.ts` (`distM`, `MATCH_M` 900 m, `matchCenters`, `coarse`) matches
  the position against the public centres list, which is ~6 KB and downloaded
  anyway — so the inference costs no transmission. A self-reported lat/lon was
  never independent corroboration (it is this phone saying where this phone was,
  which picking the facility already says) but it *was* a permanent movement
  history of people obliged to be somewhere. `scripts/strip-coords.mjs` removed
  the coordinates from all pre-existing rows (resealing `priv`, recomputing
  `priv_commit` and rechaining; safe only because those were test rows).
  The **one exception** is `POST /api/centers/propose` and `/:id/confirm`: putting
  a *place* on a public map, chosen by the user, still `coarse()`-rounded (~110 m)
  and stored on the facility row, never beside the case. Confirm must check the
  position server-side or anyone could vouch for a camp from across the country.
  `GET /api/centers/near` survives for old clients only, marked `Deprecation`.
- **Facility (Einrichtung) from the position**: the check-in does not hand people
  a dropdown of every camp in the country. `MyCase` holds one shared position
  (`pos`/`locate`, one permission prompt for both check-in and picker; `locate()`
  coarsens at the source, so a precise fix never exists in the app);
  `CenterPicker` matches locally and offers the facility the position falls
  inside, else the nearest few as tappable rows with distances plus a search box. Motion is stateful, not decorative:
  `.radar` sweeps while the fix is taken, `.pop`/`.optIn` on arrival, the pin
  tick draws itself once chosen; everything collapses under
  `prefers-reduced-motion`.
- **Community-proposed facilities**: `POST /api/centers/propose` (owner token +
  GPS required, 3/day/case, near-duplicate names within the radius return the
  existing row) inserts a centre with `status='proposed'`. It is usable for
  check-ins immediately but marked everywhere. `POST /api/centers/:id/confirm`
  counts only people whose own GPS is inside the radius; `RS_CENTER_CONFIRMS`
  (default 3) independent confirmations promote it to `confirmed`, or staff
  decide via `POST /api/centers/:id/review` (`X-Staff-Key`); `status='rejected'`
  rows are filtered out of `listCenters()` (pass `all` for the review tool) —
  otherwise a rejected facility stays pickable for ever. Confirmations are
  stored as `sha256(center_id|anon_id)` — enough to stop double voting, not
  enough to read back a case. The proposal lands in the proposer's chain as
  `center_proposed` with the name only, no coordinates.
- **"I am somewhere else entirely"**: when the nearest known facility is further
  than `FAR_M` (5 km, `geo.ts`) the picker does not open with a list of camps in
  other towns. `elsewhere` swaps the order: an accent card states the distance and
  offers **"add the place I am in"** as the primary button, with the list demoted
  to a link (`locOrList`). Inside `FAR_M` the list comes first, as before — the
  nearest place is then plausibly the answer. `locRetry` calls `detect(true)`,
  which takes a **fresh** fix (`maximumAge: 0`); with the cached `pos` the retry
  re-matched the same coordinates and looked broken.
- **`AddCenter` is a form, not a consent wall.** GDPR basis is consent
  (Art. 6(1)(a)) and the tap *is* the consent: one line above the button says what
  becomes public (name, kind, ~110 m position) and that nothing links the entry to
  the case, with a link to Datenschutz 3.1 for the rest. It used to be two
  bulleted lists ("published" / "not published") which pushed the button below the
  fold — restating our restraint at every step is not more compliant, it is a
  screen and a half people scroll past. **No Art. 9 gate here**: a place name and
  a rounded coordinate are not special-category data (unlike a photographed
  decision, which keeps its gate). The kind of place is five labelled radio
  chips, nothing preselected — a `<select>` defaulting to "reception" is how a
  detention centre lands on the public map as a reception centre.
- **Picker compactness rules** (a phone screen is the budget): the chosen facility
  is *one* card — name + `locChange` link on one baseline row, chips, and the
  proposed-facility confirmation folded in below a hairline. Not a card, then a
  second box repeating "unconfirmed", then a third line of bold green success
  text. `centerAdded`/`centerName` were trimmed for the same reason (the card
  already carries the `unconfirmed` chip and the hint).
- **Overflow rules learned on a real Android phone** (test at 360px, `.wrap` has
  `overflow-x: clip`, so damage shows as truncation, not a scrollbar):
  `.chip` is `max-width: 100%` + ellipsis, but a facility name is a *fact* and
  gets `.chip-place` (wraps, never truncates) — the receipt exists so the person
  can check we recorded the right place. `h1` is `clamp(17px, 5.3vw, 20px)`:
  "refugeestatus.eu" has no break opportunity and ran under the language picker.
  The bottom tab bar has its own short labels (`tabPublic`), because
  "Öffentliche Tabelle" wrapped to two lines. `.accline.quiet .acc-s` wraps:
  its sentence is the whole point of the line.
- `.linkish` + `.picker-acts`: link-weight actions inside a form. A `.btnrow` of
  three `ghost` buttons on a phone stretched each to a third of the width, so
  "—" (now `locNoFacility`, a sentence) looked like a main action.
- **About page** (`web/src/About.tsx`, footer + Help): DE/EN toggle, explains
  the mechanism and the flows for each kind of user (refugees, NGOs/lawyers,
  staff, public/press) plus what the project deliberately cannot do. Prose
  lives in the component, not in `i18n.ts` — it is two languages by design.
  **Everything it promises must exist in the product**; the server tests
  `consent: a share code opens…` and `erasure clears every private field…`
  exist to keep the page honest. If you change a promise there, change the code
  (or the promise) in the same commit.
- **Helper (NGO/lawyer) entry**: a share code is usable without a link.
  `HelperEntry` ("I have a share code", on the `StartHint` and on the new-case
  screen) takes anonymous ID + code, or a pasted `?id=&share=` link, and opens
  the read-only `Caseworker` view. The code is never persisted, only held in
  component state. `Caseworker` shows the timeline newest-first with document
  downloads, the JSON dossier and the `.ics` file, all fetched with the code and
  saved as blobs (`saveUrl`), and a "Close case" button. Wrong codes are counted
  per peppered IP hash: 20 misses/h then silence — successful reads never count,
  so an adviser working through a case all afternoon is not locked out.
- **Staff facility review** in the UI: `ReviewTool` in the Help tab lists
  `status='proposed'` centres and approves/rejects them with the staff key from
  `localStorage` (same key as the sticker batches).
- **Favicon/app icon**: Lucide `map-pin-check` on `--accent` (`web/public/favicon.svg`,
  `mark.svg` is the same glyph unboxed). Raster sizes are generated from it:
  `convert -background none -density 400 favicon.svg -resize NxN icon-N.png`
  (plus `apple-touch-icon.png` and a multi-size `favicon.ico`). Theme colour is
  `#0a7d5f` in `index.html` and the manifest.
- **SEO / link previews**: the deployed origin is `https://refugeestatus.exe.xyz`
  (`RS_ORIGIN` overrides it in the generator). `web/index.html` carries the
  canonical link, the description, Open Graph/Twitter tags, `hreflang` for all
  14 languages (as `?lang=xx` — `detectLang()` reads the query first, so those
  URLs are real), JSON-LD (`WebSite` + `WebApplication`) and a `<noscript>`
  summary so a crawler with no JS does not see an empty div.
  - Because the app is one static file, index.html can only say one language.
    `web/src/head.ts` (`useHead`) keeps `<title>`, the description and
    `og:locale` in step with the chosen language and the current tab, from the
    locale files (`seoTitle`, `seoDesc`) — never hardcoded, and never anything
    from a case: a title travels in screenshots and screen recordings.
  - `npm run seo` regenerates `public/robots.txt` and `public/sitemap.xml`
    (`scripts/make-seo.mjs`); the language list is parsed out of `src/i18n.ts`,
    so a new language cannot silently miss the sitemap. Only `/` and the
    `?lang=` variants are listed: every other screen has a *fragment* address
    (see `route.ts`) and a fragment is not a separate document to a crawler.
    robots.txt disallows `/api/` but re-allows the anonymous read endpoints.
  - `npm run og` regenerates the cards `public/og.png` (EN),
    `public/og-de.png`, `public/og-square.png` from `scripts/og.html`, rendered
    by the local headless browser (`scripts/shot.mjs`, CDP over a websocket) so
    the card uses the same tokens and type as the app. Card copy is DE/EN only,
    like the About and Legal prose. Commit the PNGs — a crawler fetches files,
    it does not run our toolchain.
- **Design system lives in `web/src/index.css`** — CSS custom properties for
  color/radius/shadow/easing (`--accent`, `--r-md`, `--sh-1`, `--ease`, …).
  Use them; do not hardcode hex values or ad-hoc radii in components.
  Buttons: base + `.primary` / `.danger` / `.ghost` / `.sm` / `.wide`.
  Every interactive control is >= 44px tall on touch.
- **Every screen has an address** (`web/src/route.ts`, `web/src/anchor.tsx`).
  Hash routing: `#/<tab>[/<sub>]` — `#/public`, `#/centers/directory`,
  `#/mycase/docs`, `#/help/verify`, `#/about/en/ngos`, `#/datenschutz/daten-3-5`.
  The hash and not a path because the app is a static bundle (a deep path would
  404 without rewrites) and because a fragment is never sent to the server, so
  no proxy log learns which screen of "my case" someone was on. **Nothing
  identifying goes in the hash** — ids, rejoin/invite keys and share codes stay
  in the query string; a bookmarked `#/mycase/docs` still hits the PIN lock
  first and lands on the asked-for screen afterwards. `useRoute()` (a
  `useSyncExternalStore` over `hashchange`) is the single source of truth for
  the tab and for `View` inside `MyCase`; `navigate(path, replace)` for
  redirects (post-check-in "back home" is a `replace`, so the back button does
  not walk into the form again). Long pages carry per-section anchors via
  `AnchorH` + `useAnchorScroll` — the About sections keep the same ids in both
  languages, so switching DE/EN holds your place and a link sent to a colleague
  survives being read in the other language.
- **Four tabs**: public / my case / centers / help. "Centers" (`Overview`) is the
  merged former Einrichtungen + Statistik tab: KPIs, data quality, status donut,
  then the full facility directory — one row per known facility with kind,
  operator and its counted cases/avg days, including facilities with zero cases.
  The public table carries a facility column (`CenterTag`) plus a facility filter
  built from the centres that actually occur in the data. Long names are
  shortened word by word (`shortCenter`, never the last word — that is the place
  name), full name in `title`.
- **Mobile-first**: `nav` becomes a fixed frosted bottom tab bar below 640px;
  the public case table switches to a card list (`useMedia('(max-width: 640px)')`)
  where the facility tag joins the meta row and is hidden when empty; the
  facility directory collapses to one column. Desktop keeps the table, widens at
  720px and again at 1040px so the facility column fits without side-scrolling.
  `.wrap` has `overflow-x: clip` — nothing may push the page sideways at 360px.
- **Charts are hand-rolled SVG/CSS**, no chart library: `Spark` (status band +
  event ticks), `Donut` (status split), `.bar`/`.kpi` (per-facility rows, KPIs).
- There is **no emergency alarm feature** (removed): no `/api/alert*` endpoints,
  no `has_alert` field. Legacy `alert` events in old chains stay untouched.
- **Test records are labelled** (`cases.demo`, `DemoTag` in `App.tsx`,
  `.demotag`): during the alpha most of the public table is us and `seed.js`, and
  an anonymous register whose rows *might* be fiction is worse than one that says
  which rows are. `RS_DEMO=1` (set on `refugee-api.service`) marks every case the
  instance creates; the one-time migration in `db.js` marked all pre-existing
  rows. It is a **per-instance** flag, never a request field — a client cannot
  claim its own case is real, nor mark someone else's as fake — and it changes no
  counting (the trust tiers already do that), only what the reader is told. The
  chip is deliberately the quietest thing on the row (hairline outline, no fill,
  no colour), and `alphaNote` in all 14 locales names it for people who never
  hover a chip. Tests: `test records are marked by the instance, not by the
  client`, `the test-record badge exists in every language`.
- **Append-only event log**: never UPDATE/DELETE rows in `events`. Each event is
  hash-chained (`hash = sha256(prev_hash + canonical payload)`) → tamper-evident,
  publicly auditable via `GET /api/audit/:anonId`.
- **Privacy**: secret tokens stored only as sha256. Public endpoint exposes no
  notes or documents (and there are no coordinates to expose). Private data requires `X-Case-Token` (owner) or
  `X-Share-Code` (NGO consent, expiring, revocable). **No IP is stored anywhere,
  including in memory**: the registration rate limiter is keyed by the same
  peppered, 7-day-expiring `ipHash()` as the sybil signals, and the app writes no
  access log of its own (Datenschutz 3.4 says exactly that).
- **Every read of private data by anyone but the owner is an event in the chain**
  (`kind:'access'`). The hook is `dekFor()` in `server/db.js` — the single place a
  per-case key is unwrapped — so no endpoint, script or future route can produce
  plaintext without the person seeing it. Do not add a second decryption path.
  - The context travels in an `AsyncLocalStorage` (`withAccess`/`setAccess`), set
    once per request (`actionOf(req.path)` → `case|document|export|appointments|
    calendar`) and narrowed by `auth()` (`via:'owner'`) or `consentAccess()`
    (`via:'consent'`, `key_ref`). **The default is `via:'operator'`** on purpose:
    a forgotten context produces a visible extra entry, never a silent read.
    Writes run inside `withAccess({via:'write'})` — writing is not reading, and it
    also stops `appendEvent` re-entering the recorder.
  - **Key references, never credentials**: `K-XXXX` minted per share code at
    `POST /api/consent`, `OP-XXXX` derived from the master key
    (`OPERATOR_KEY_REF`). Printable, citable in a court filing, useless as a key.
    The share code itself never enters the chain — the consent/revoke notes name
    the reference.
  - Owner reads are **not** recorded (the log would be all noise and the one
    foreign read would drown), and repeats coalesce per
    (case, via, key_ref, action) for `RS_ACCESS_WINDOW_MS` (15 min) — a lawyer
    opening eleven documents is one entry.
  - Access events never move `last_seen`, never appear in the public table or
    `/api/public/:anonId`, and never count as activity or trust: **being read must
    not make someone look present.** `GET /api/audit/:anonId` keeps the row (the
    chain must verify) but returns `kind: null` to non-owners — "this person has a
    lawyer" is itself a disclosure.
  - Facts are stored twice: the sealed, hash-covered `priv` note
    (authoritative) and plaintext `events.acc_via/acc_key_ref/acc_action`, which
    `readPriv` reconstructs so **access entries survive erasure unredacted**.
    `priv_salt` outlives erasure, so `priv_commit` still catches an edit to the
    plaintext copy. If erasure wiped these, a read could be laundered by
    encouraging the person to erase.
  - UI: `AccessLine` on the case home (quiet when nothing happened), slim
    `.tl-acc` rows in the timeline, and the `access` view (`#/mycase/access`,
    per-key list with revoke + the chained timeline). Operator entries are the
    only ones with a colour. Promised in Legal 3.3/3.6 and About; kept honest by
    the two `access ledger:` server tests.
  - **Honest residual risk, stated in Legal 3.6 and About**: whoever holds the DB
    file *and* `keys.json` decrypts outside this process, and nothing in-process
    can see that. The claim is "no read *through this service* is invisible", not
    "nobody can read".
- **An erased case is a tombstone**: `blockWritesToErasedCases` (middleware, so a
  new endpoint cannot forget it) refuses every authenticated non-GET on a case
  with `erased=1` with **410 + `case_erased`**. Before this, a post-erasure
  check-in returned 200: the private half was dropped (no key) while the public
  status and last-seen still moved, so an erased case could be made to look alive
  — and a phone replaying its offline queue did exactly that unintentionally.
  410 is deliberately 4xx so `flushQueue` drops the item instead of retrying
  forever. `/api/erase` itself is exempt (idempotent). **Reads stay open**: people
  must be able to see their own tombstone and the chain that still verifies.
- **Erasure clears the device too**: `wipeLocal()` in `offline.ts` removes the
  offline queue (which held typed notes *and* the case token in plain
  localStorage), the token/anon_id/rejoin_key, `doc_consent`, all of
  sessionStorage and all Cache Storage. `KEEP` is an explicit allow-list
  (`lang`, `gps_off`, `how_seen`, `start_hint_hidden_until`, `proof_pubkey`,
  `device_anchor`) — never `localStorage.clear()`, and each survivor is justified
  in a comment there. `anonId` stays in memory only, so the receipt can still name
  the case.
- **Art. 9 consent gate before the first document** (`Consent9` / `Consent9Line`
  in `App.tsx`, `doc9*` keys in all 14 locales): a photographed decision or
  summons is special-category data, so the upload control is *replaced* by a
  plain-language notice until the person answers it (`localStorage.doc_consent`,
  cleared by `wipeLocal`). Not a checkbox under the button — the point of
  "explicit" is that it was read. The notice states exactly the three facts the
  decision hangs on (per-case key; only the owner and share-code holders; erasure
  destroys the key), then the limit (not end-to-end; no passports/IDs/health
  records/photos of people) in its own tinted row, then two **equal** exits —
  "Not now" is a normal outcome, not a grey afterthought. Accepting moves focus
  to the picker (`pickRef`), because the control the notice just promised is
  somewhere else on the screen.
  It stays **re-readable and withdrawable**: `Consent9Line` sits above the
  upload button with "read again or withdraw", which reopens the same component
  in `review` mode (`danger` withdraw + confirm). Withdrawal restores the gate
  and works forward only — already-uploaded documents go via erasure, and the
  confirm text says so. Deliberately **not** recorded server-side: consent is
  demonstrable from the gate plus the act, and logging "accepted the Art. 9
  notice" would be a new record about a person we otherwise avoid making. The
  server test `the Art. 9 consent notice exists in every language` keeps the
  notice from silently falling back to English, which would not be informed
  consent.
- **Security/privacy headers** are part of the product, not ops trivia, and the
  privacy notice promises them (3.4):
  - `Referrer-Policy: no-referrer` **everywhere** (`server/index.js` middleware,
    `vite.config.ts` for dev *and* `preview`, plus `<meta name="referrer">` in
    `index.html` so it survives a dumb static host). Credentials ride in the
    fragment now, but old printed stickers still carry `?rejoin=` — and "came
    from refugeestatus.eu" is itself a disclosure for these users.
  - **CSP**: the app policy lives in `vite.config.ts` (`csp(dev)`) and is baked
    into the built HTML by the `cspMeta()` plugin. It can be strict because the
    app loads *nothing* external — no fonts, CDN, analytics, maps, iframes. Do
    not add an external resource without changing this policy deliberately;
    `'unsafe-inline'` for styles is React's `style={{}}` and is the one known
    hole. API responses get `default-src 'none'; sandbox` — a JSON body or a
    decrypted document must be inert if opened as a page.
  - **Caching**: every API response is `no-store` except an explicit prefix list
    (`PUBLIC_CACHEABLE`) of the anonymous reads. New private endpoints are safe
    by default because they were not named.
  - **Documents are served defensively**: `safeMime()` allows only image/PDF/text
    (anything else becomes `application/octet-stream`) and `contentDisposition()`
    strips CR/LF/path separators and percent-encodes via RFC 6266 `filename*`.
    A file name and MIME type come from a phone's file picker, i.e. from the
    network, and the reader may be an NGO with a share code.
  - `Permissions-Policy` grants only `geolocation`/`camera` to self (both used
    on-device) and denies the rest. Tests: `every response carries the privacy
    headers the notice promises`, `private responses are never cacheable, public
    reads are`, `a document is served inert, whatever it claims to be`.
- **Erasure** (`POST /api/erase`) blanks lat/lon/note/doc_* on every event
  **except `kind='access'`** (see the access ledger above),
  **deletes appointments** (their titles are free text people typed), revokes all
  share codes and cuts family links. Anything added later that stores user prose
  must be erased here too.
- **Exports must be independently verifiable**: `/api/export` carries the exact
  canonical-payload recipe (key order, nulls, conditional `doc_type`) so an
  opposing party can recompute every hash without this codebase. A test follows
  that recipe literally — keep them in sync with `appendEvent` in `server/db.js`.
- IDs use a confusion-free alphabet (no 0/O/1/I/L).
- **i18n**: one flat JSON file per language in `web/src/locales/`, wired up by
  `web/src/i18n.ts`. English (`en.json`) is the source of truth: its keys define
  the `Keys`/`Strings` type and any key a language is missing falls back to the
  English string, so a half-translated file never renders a blank button. The
  14 languages follow the BMI asylum statistics for Austria plus the country's
  own: en, de, ar, fa (Farsi/Dari), ps, ckb (Sorani), ku (Kurmanji), tr, ru, uk,
  so, hi, pa, fr. RTL (`ar`, `fa`, `ps`, `ckb`) via `dir`; `LANG_ALIAS` maps
  prs/pes→fa, kmr→ku, sdh→ckb, pnb→pa, ur→hi. The rotating mission statement
  lives in the same files under `why`.
  **Nothing user-visible may be hardcoded in a component** — that includes
  aria-labels, the alpha banner, print-sheet headings and the safeguard list.
  Server errors carry a stable machine `code` next to their English `error`
  text; the client renders `t['e_' + code]` via `errMsg()`, so new API errors
  need an `e_<code>` entry in every locale. The long prose pages
  (`About.tsx`, `Legal.tsx`) stay DE/EN only, by design; `Legal.tsx` carries the
  same DE/EN toggle as About, language as an optional route segment
  (`#/datenschutz/en/daten-3-3`), section/paragraph anchors identical in both.
  The chosen UI language lives only on the device (`localStorage.lang`) — it is
  **never sent to or stored by the server**: a language beside a case is a proxy
  for origin. `cases.lang` is a dead column kept only for old rows (reset by a
  guarded migration in `db.js`).
- Centers seeded in `server/db.js` (Austria: reception, detention/PAZ,
  federal care incl. container-only facilities). Add countries there; anything
  missing can also be proposed from the app (see facility notes above).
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
- **Staff keys**: `POST /api/invites` and `/api/centers/:id/review` require
  `X-Staff-Key`. Keys stored as sha256 in `staff_keys`; bootstrap key written
  once to `staff-bootstrap.key` next to the DB; mint/list/revoke via
  `/api/staff/keys` (delegation). Keys handed out for the pilot are in
  `staff-keys-handout.txt` (gitignored, mode 600) — the server cannot show a
  key again, so that file is the only copy.
- **Docs encrypted at rest**: AES-256-GCM with per-case HKDF subkey from the
  master key in `server/keys.json` (gitignored, mode 600, `RS_KEYS` override;
  back up with the DB). Format `RSE1|iv|tag|ct`; legacy plaintext blobs are
  encrypted in place at startup (chain unaffected — hash covers doc_name only).
  **EXIF is stripped on the device before upload** (`stripJpegMeta` in
  `web/src/exif.ts`, tested in `exif.test.mjs`): camera JPEGs carry GPS + capture
  time in APP1, so "no coordinates are stored" must hold inside the blobs too.
  Whole-segment drop (APP1/APP13/COM), lossless, no re-encode; non-JPEGs and
  malformed files pass through verbatim. Do not add an upload path that skips it.
- **PIN lock on "My case"**: the token in `localStorage` alone never opens a case.
  `Unlock` asks for the PIN (`POST /api/unlock`, 5 tries per 15 min), and the
  unlocked state lives in `sessionStorage` with a 1 h sliding idle window plus a
  manual "Lock" button. Offline, the local session opens the case (the data is
  already on the device). Pre-PIN legacy cases open and get nudged to set one.
- **Anti-sybil** (`server/sybil.js`), three layers, none of which asks for a name:
  1. *cost* — proof of work per registration (`GET /api/pow`, sha256 leading-zero
     bits, single-use challenge, 10 min TTL). Base `RS_POW_BITS` (14 ≈ 1 s on a
     cheap phone), +2 bits per case already created from the same network in 24 h,
     +2 bits per case from the same **device anchor** in 48 h (capped at
     `RS_ANCHOR_CAP`, default 3 steps), overall cap `RS_POW_MAX` (24).
     Invite-sticker claims skip PoW entirely, so a whole centre behind one NAT
     still works. Client: `web/src/pow.ts`.
  2. *worth* — trust tiers `verified` (staff sticker) > `active` (activity on ≥3
     days spanning ≥7 days, or artefact + ≥2 days) > `new` > `flagged`. Only
     verified+active count in `/api/stats`; `data_quality` and `/api/integrity`
     publish the counting rule and the per-tier counts. `?include=all` returns the
     unweighted figures so the filter itself is auditable.
  3. *detection* — hourly correlation scan: same-network same-day bursts
     (`RS_BURST_MIN`, default 6 creators) and same-facility/10-min clones
     (`RS_CLONE_MIN`, default 3) — keyed on `center_id`, which the public case
     table already shows, so the scan reads nothing that is not already public.
     `cellHash()` is a retired no-op; check-ins carry no position to hash. Flags exclude a case from public table and
     figures but never delete it, and are reversed once the case behaves like a
     real person.
  Privacy: no raw IP is stored, only `sha256(daily pepper + ip)`; pepper and hash
  are deleted after 7 days (`ip_peppers`, `forgetOldSignals()`).
- **No device fingerprinting.** The *device anchor* is deliberately not one: the
  browser generates a random string into `localStorage` (`deviceAnchor()` in
  `pow.ts`, silent — the user is never asked and never sees it) and sends it in
  the `X-Device` header on `/api/pow` and `/api/register`. The server keeps only
  `sha256(daily pepper + anchor)` in `device_anchors`, **never beside a case**
  and only for 2 days, so it cannot link two cases to each other and cannot feed
  the correlation scan. It reads no device properties (no canvas/font/hardware/UA
  entropy) — that is out of scope permanently, both because it is the exact
  technique used against people trying not to be tracked and because it would
  outlive our own deletion routines. All it does is price registrations: it
  closes the mobile-data hole a per-IP counter leaves open. Dependent creation
  (`/api/family/dependent`) deliberately does **not** count against the anchor —
  one phone, four children is normal. Difficulty plateaus low on purpose: a
  volunteer registering a queue on one phone must stay workable; the answer for
  that case is staff invite stickers (no PoW at all), and bulk fakes are
  ultimately defeated by being worthless (tier `new` is not counted), not by
  bricking a device.
- **Family linking** (`server/family.js`, `Family` in `App.tsx`): households group
  the cases of people who travel together. Deliberately flat and defensive — no
  owner, no admin, nothing an abusive relative or smuggler can hold over anyone:
  - members see only what the public table already shows (id, status, centre,
    last-seen **day**); never notes, documents or appointments;
  - joining needs a single-use 6-character code, valid 10 minutes, typed by the
    joiner (`/api/family/code`, `/api/family/join`, 5 attempts/h);
  - leaving is unilateral and instant, no confirmation, no notice
    (`/api/family/leave`); erasing a case also cuts its links;
  - caps: 8 members per household, 4 dependents per guardian, one household per
    case;
  - membership never raises a trust tier. A `dependent` (small child, no phone)
    inherits its guardian's tier, capped at `active`;
  - a guardian's actions go into the **child's** chain marked `by guardian`, and
    `/api/family/release` hands the case over with a fresh token/PIN the guardian
    does not learn and cannot revoke;
  - the sybil scan counts a household as **one** creator, so a real family of six
    registering together is not flagged; each member still pays their own PoW.
- **Offline proof**: `GET /api/proof/:anonId` (owner token) returns an
  Ed25519-signed `rsp1.<b64u payload>.<b64u sig>` snapshot (id, status, center,
  chain head/len — no notes). Verified in-browser via WebCrypto with cached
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

# regenerate SEO artefacts (only when languages/branding change)
cd web && npm run seo && npm run og

# smoke test
curl -s -X POST localhost:8787/api/register -H 'Content-Type: application/json' -d '{}'
curl -s localhost:8787/api/public
curl -s localhost:8787/api/audit/<ANON_ID>   # chain_intact must be true
```

## Deployment notes

- Vite `allowedHosts` must include `refugeestatus.exe.xyz` (see `web/vite.config.ts`).
- Dev server binds 0.0.0.0:8000; API deliberately binds 127.0.0.1 only.
- For production, replace the Vite dev service with `npm run build` + static serving.
- **Saving files** (`web/src/save.ts`): never reach for `navigator.share` first.
  Android gets a real download (`<a download>` → /Download, visible in Files and
  Gallery); iOS/Safari gets the share sheet because it is the only route to
  Photos. "Send to someone" is a separate button, so nobody accidentally chats
  their recovery key to a stranger. QR images are saved as a small poster
  (`qrCardPng`: site, purpose, ID, "your PIN is not on this picture"), never a
  bare code. Authenticated files (`/api/export`, `calendar.ics`) are fetched
  with `X-Case-Token` and saved as blobs — never `window.open(...?token=)`.
- **Check-in feedback**: the button is always "Check in" (`t.checkin`), shows a
  spinner while sending, and produces a `Receipt` — drawn tick, what was
  recorded, when. The offline branch gets the same receipt in the warn colour.
  A successful check-in **returns to `view: 'home'` and scrolls to the top**:
  the old form left people staring at an unchanged screen (nothing visibly
  happened on Android) and they tapped again. `appendEvent` returns `seq`;
  the history is loaded on open (no "Load" button) and marks that row `justNow`.
  Event kinds and server-written notes are translated for display
  (`eventLabel`/`eventNote`) — the stored chain text is never rewritten.
- **My case is a hub, one screen at a time** (`View` in `App.tsx`):
  `home | checkin | docs | share | appts | family | history | proof | key`.
  Home is the standing answer to "am I done?": `LastCheckin` (today/yesterday/
  N days + status + centre, warn styling past 7 days) or the fresh `Receipt`,
  the check-in button (not `primary` right after a check-in — that is the
  double-tap being cured), the last three history entries with "show
  everything", then `HubTile` rows for everything else with live counts. Every
  sub-screen carries the same `back` button in the same place. Do not add a
  feature to the case that is not reachable from the hub.
- **Timeline**: spine + coloured marker (`EventIcon` per kind) + card, one
  component for both layouts. Vertical on phones; `rail` (≥ 900px, the history
  screen) lays the same cards along a horizontal spine, **oldest left, today
  right**, opens scrolled to today and is moved by two labelled buttons
  (`railOlder`/`railNewer`, disabled at the ends). Swiping works but is never
  the only way in: our users are frequently on a phone for the first time.
- **Two text lengths**: phones get the label, desktop gets the sentence.
  `tx(key)` in `MyCase` returns `t[key + 'Long']` from 640px (`useMedia`) and
  falls back to `t[key]`. Add a `…Long` key only where the extra words earn
  their space; never make the short one long.
- **Location toggle**: `Toggle` component, on by default, opt-out persisted in
  `localStorage.gps_off`. It now means "use my location *on this phone* to fill
  in the facility" — the copy (`gpsOn`/`gpsWhy`/`gpsWhyLong`, all 14 locales)
  must not imply a position is sent or saved, because none is. Off simply means
  the user picks the facility from the list; the check-in counts the same. Do not
  turn it back into a checkbox, and do not re-add a "with your location" chip to
  the `Receipt` — it would describe something that did not happen.
- **First-run `HowCard`**: three steps, of which step 2 (check in) is marked as
  repeating — the single thing users get wrong. Shown until the second check-in,
  reopenable via "?" in the case header.
