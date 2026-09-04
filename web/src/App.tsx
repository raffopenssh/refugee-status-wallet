import { useEffect, useMemo, useRef, useState, Fragment, type ReactNode } from 'react';
import Legal from './Legal';
import License from './License';
import About from './About';
import { QRCodeSVG } from 'qrcode.react';
import { LANGS, RTL, T, WHY, type Lang, type Strings } from './i18n';
import { decodeQrFile, scanCamera, parseRejoin } from './qr';
import { enqueue, flushQueue, getQueue, wipeLocal } from './offline';
import { verifyProof, type ProofPayload } from './proof';
import { solvePow, deviceHeaders } from './pow';
import { saveBlob, shareFile, shareText, saveUrl, canShareFiles, canShareText, platform, qrCardPng } from './save';
import { matchCenters, coarse, FAR_M } from './geo';
import { stripJpegMeta } from './exif';
import { useRoute, navigate } from './route';
import { creds, credsCameFromQuery, scrubUrl, credLink, shareLink, caseLink } from './link';
import { useHead } from './head';
import { AnchorH, useAnchorScroll } from './anchor';
import './index.css';

type Trust = 'verified' | 'active' | 'new' | 'flagged';

// 'centers' is the merged Facilities & figures tab (former "Centers" + "Statistics").
type Tab = 'public' | 'mycase' | 'centers' | 'help' | 'about' | 'impressum' | 'datenschutz' | 'license';
// Screens inside an open case. One at a time, always reachable from 'home'.
type View = 'home' | 'checkin' | 'docs' | 'share' | 'appts' | 'family' | 'history' | 'proof' | 'key' | 'access';
const TABS: Tab[] = ['public', 'mycase', 'centers', 'help', 'about', 'impressum', 'datenschutz', 'license'];
// German alias for the licence page; resolved before the tab lookup.
const TAB_ALIAS: Record<string, Tab> = { lizenz: 'license' };
const VIEWS: View[] = ['home', 'checkin', 'docs', 'share', 'appts', 'family', 'history', 'proof', 'key', 'access'];
type PubRow = {
  anon_id: string; status: string | null; last_seen: string | null; checkins: number;
  center: string | null; center_type: string | null; days_in_system: number;
  days_held: number; activity: [string, string][]; trust?: Trust; demo?: number;
};
type Center = {
  id: number; country: string; name: string; type: string; operator: string; notes: string;
  // added with the GPS/community facility feature
  status?: 'confirmed' | 'proposed' | 'rejected'; confirmations?: number;
  distance_m?: number | null; near?: boolean; lat?: number | null; lon?: number | null;
};
type Appt = { id: number; due_ts: string; title: string; done: number };

const STATUSES = ['free', 'reception', 'detention', 'deported', 'released', 'unknown'] as const;
const SCOL: Record<string, string> = {
  detention: '#be123c', deported: '#9a3412', reception: '#d97706',
  released: '#0a7d5f', free: '#0a7d5f', unknown: '#94a3b8', registered: '#94a3b8',
  document: '#1d4ed8', erased: '#64748b',
};
const NEUTRAL = '#94a3b8';

function fmt(ts?: string | null) { return ts ? new Date(ts).toLocaleDateString() : '—'; }
function fmtT(ts?: string | null) { return ts ? new Date(ts).toLocaleString() : '—'; }

// Minimal line-glyph icons for the mobile tab bar (no emoji, no icon font).
function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
  );
}

function Icon({ name }: { name: string }) {
  const d: Record<string, string> = {
    public: 'M3 5h18M3 12h18M3 19h12',
    mycase: 'M4 7h16v13H4zM9 7V4h6v3',
    centers: 'M3 20h18M6 20V9l6-4 6 4v11M10 20v-5h4v5',
    stats: 'M4 19V10M10 19V5M16 19v-6M22 19H2',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5A2.5 2.5 0 1 1 12 12v2M12 17.2v.1',
  };
  return (
    <svg className="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={d[name] || ''} />
    </svg>
  );
}

// Activity sparkline: a soft status band over time plus event ticks. Renders
// crisply at any width (viewBox + preserveAspectRatio=none on the band).
function Spark({ act, from }: { act: [string, string][]; from: string }) {
  const w = 108, h = 22, pad = 3;
  const t0 = Date.parse(from) || Date.now() - 864e5;
  const t1 = Date.now();
  const span = Math.max(t1 - t0, 864e5);
  const x = (ts: string) => pad + ((Date.parse(ts) - t0) / span) * (w - 2 * pad);
  // status segments: each status event colors the track until the next one
  const segs = act.map(([ts, st], i) => ({
    x0: x(ts), x1: i + 1 < act.length ? x(act[i + 1][0]) : w - pad, st,
  }));
  const last = act[act.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="spark" aria-hidden="true">
      <rect x={pad} y={h / 2 - 3} width={w - 2 * pad} height={6} rx={3} fill="#eef1f5" />
      {segs.map((s, i) => (
        <rect key={i} x={s.x0} y={h / 2 - 3} width={Math.max(2, s.x1 - s.x0)} height={6} rx={3}
          fill={SCOL[s.st] || NEUTRAL} opacity={0.28} />
      ))}
      {act.map(([ts, st], i) => (
        <circle key={i} cx={x(ts)} cy={h / 2} r={2.2} fill={SCOL[st] || NEUTRAL} />
      ))}
      {last && <circle cx={x(last[0])} cy={h / 2} r={3.4} fill={SCOL[last[1]] || NEUTRAL}
        stroke="#fff" strokeWidth={1.5} />}
    </svg>
  );
}

// Donut chart for status distribution — pure SVG, no chart dependency.
function Donut({ data, size = 132 }: { data: { key: string; n: number; color: string }[]; size?: number }) {
  const total = data.reduce((s, d) => s + d.n, 0) || 1;
  const r = size / 2 - 9, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut" aria-hidden="true">
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef1f5" strokeWidth={13} />
        {data.map(d => {
          const len = (d.n / total) * c;
          const el = (
            <circle key={d.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color}
              strokeWidth={13} strokeLinecap="round"
              strokeDasharray={`${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}`}
              strokeDashoffset={-off} />
          );
          off += len;
          return el;
        })}
      </g>
      <text x="50%" y="50%" textAnchor="middle" dy="0.06em"
        style={{ fontSize: 22, fontWeight: 700, fill: '#0f172a', letterSpacing: '-0.03em' }}>{total}</text>
    </svg>
  );
}

// Server errors carry a stable machine `code` next to the English developer
// text. The code is what gets translated (`e_<code>` in the locale files); the
// English text is only the fallback for a server that is newer than the app.
function errMsg(t: Record<string, string>, d: any): string {
  if (!d) return t.e_not_found;
  return t['e_' + d.code] || d.error || t.e_not_found;
}

// Human labels for the event kinds. The history is the main surface now, so
// raw column values like "registered" or "appointment" must not leak into it.
function eventLabel(e: any, t: Record<string, string>) {
  switch (e.kind) {
    case 'checkin': return t['st_' + e.status] || e.status || e.kind;
    case 'document': return `${t.ev_document}${e.doc_type ? `: ${t['dt_' + e.doc_type] || e.doc_type}` : ''}`;
    case 'registered': return t.ev_registered;
    case 'appointment': return t.ev_appointment;
    case 'consent': return t.ev_consent;
    case 'erased': return t.ev_erased;
    case 'center_proposed': return t.ev_center_proposed;
    case 'access': return t.ev_access;
    default: return t['ev_' + e.kind] || e.kind;
  }
}

// Notes are written into the chain by the server in a fixed machine form (e.g.
// "Interview due 2026-09-01T10:00:00.000Z"). The chain is append-only, so the
// stored text stays as it is and only the display is made readable.
function eventNote(e: any) {
  if (!e.note) return null;
  const m = e.kind === 'appointment' && /^(.*) due (\d{4}-\d{2}-\d{2}T[\d:.]+Z?)$/.exec(e.note);
  if (m) return `${m[1]} — ${fmtT(m[2])}`;
  // "share code K-4F2P issued, expires 2026-09-14T14:05:40.315Z" is machine
  // text; the key name and the date are the parts a reader cares about, so the
  // date is shown in their locale.
  const c = e.kind === 'consent' && /^share code (\S+) (?:issued, expires (\S+)|revoked)$/.exec(e.note);
  if (c) return c[2] ? `${c[1]} · ${fmtT(c[2])}` : c[1];
  // "proposed facility: Notquartier Turnhalle" — the English prefix is chain
  // text and stays in the chain; the card already says "Facility proposed" in
  // the reader's language above it, so repeating it in English adds nothing and
  // reads as a leak of our internals.
  const f = e.kind === 'center_proposed' && /^proposed facility: (.+)$/.exec(e.note);
  if (f) return f[1];
  return e.note;
}

// --- Access entries ----------------------------------------------------------
// An `access` event says that private data in this case was opened by somebody
// who is not the person: a helper holding a share code they issued, or the
// operator's own key. It is written by the server where the case key is
// unwrapped, so it cannot be skipped, and it is chained like everything else, so
// it cannot be removed afterwards without breaking the chain.
//
// The words are chosen carefully. These entries land in the timeline of somebody
// who may have very good reasons to be frightened of being looked at, and the
// commonest case by far is entirely benign: their own lawyer reading the file
// they were given. So the line states what happened, names the key, and
// editorialises in neither direction. What it never does is name a person: we do
// not know who holds a key, and guessing in a UI is worse than silence.
function accessText(e: any, t: Record<string, string>) {
  const a = e.access || {};
  return {
    who: a.via === 'operator' ? t.accOperator : t.accHelper,
    key: a.key_ref || '—',
    what: t['acc_' + (a.action || 'case')] || a.action || '',
    operator: a.via === 'operator',
  };
}

// Icon per event kind. A row of identical dots forces people to read every
// label; a shape they recognise ("that is the paper one") is read at a glance,
// which matters most for the people we are building this for.
function EventIcon({ kind }: { kind: string }) {
  const p = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2,
    strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
    width: 15, height: 15 };
  switch (kind) {
    case 'document': return <svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>;
    case 'appointment': return <svg {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
    case 'consent': return <svg {...p}><circle cx="18" cy="5" r="2.6" /><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="19" r="2.6" /><path d="M8.4 13.4l7.2 4.2M15.6 6.4l-7.2 4.2" /></svg>;
    case 'registered': return <svg {...p}><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" /></svg>;
    case 'erased': return <svg {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>;
    case 'center_proposed': return <svg {...p}><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" /><circle cx="12" cy="10" r="2.4" /></svg>;
    // access: an eye. The one glyph nobody needs taught, and the only one in the
    // timeline that means "this was about someone else, not about you".
    case 'access': return <svg {...p}><path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z" /><circle cx="12" cy="12" r="2.6" /></svg>;
    // check-in: a pin, the same glyph as the app icon
    default: return <svg {...p}><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" /><path d="M9.2 9.8l2 2 3.6-3.6" /></svg>;
  }
}

// The history, as a real timeline: a spine, a coloured marker per event and a
// card holding the words.
//   - phone (default): the spine runs down the left, cards stack under each
//     other. Nothing is off-screen, nothing needs a gesture.
//   - `rail` (>= 900px): the same cards laid along a horizontal spine, oldest
//     on the left, today on the right — the shape of a journey. It is moved
//     with two labelled buttons; the swipe still works but is never the only
//     way, because a gesture nobody taught you is a feature you do not have.
function Timeline({ events, t, newSeq, onDoc, rail }: {
  events: any[]; t: Record<string, string>; newSeq?: number;
  rail?: boolean;
  // Documents are only useful if they can be opened again. The download is
  // authenticated (owner token or share code), so it goes through a handler
  // rather than a bare href with credentials in the URL.
  onDoc?: (seq: number, name: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: false, end: false });
  const sync = () => {
    const el = box.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEnds({ start: el.scrollLeft > 4, end: el.scrollLeft < max - 4 });
  };
  useEffect(() => {
    const el = box.current;
    if (!rail || !el) return;
    // open on today, not on the oldest entry nobody is looking for
    el.scrollLeft = el.scrollWidth;
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line
  }, [rail, events.length]);
  const nudge = (dir: number) => {
    const el = box.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(220, el.clientWidth * 0.75), behavior: 'smooth' });
  };

  const list = (
    <div className={`timeline ${rail ? 'tl-rail' : ''}`} ref={box} onScroll={rail ? sync : undefined}>
      {events.map((e, i) => {
        const col = SCOL[e.status || e.kind] || NEUTRAL;
        const isNew = newSeq != null && e.seq === newSeq;
        // An access entry is a different kind of fact from a check-in: it is not
        // something the person did. It gets a slimmer row on the same spine —
        // present, findable and countable, but never louder than the person's own
        // record. That is the whole difference between transparency and noise.
        if (e.kind === 'access') {
          const a = accessText(e, t);
          return (
            <div className={`tl-item tl-acc ${a.operator ? 'tl-acc-op' : ''}`}
              style={{ ['--i' as any]: Math.min(i, 12),
                ['--c' as any]: a.operator ? 'var(--warn)' : NEUTRAL }} key={e.seq ?? i}>
              <span className="tl-dot" aria-hidden="true"><EventIcon kind="access" /></span>
              <div className="tl-accrow">
                <span className="tl-accwho">{a.who}</span>
                <span className="chip keyref mono">{a.key}</span>
                <span className="tl-accwhat">{a.what}</span>
                <span className="tl-accts">{fmtT(e.ts)}</span>
              </div>
            </div>
          );
        }
        return (
          <div className={`tl-item ${isNew ? 'tl-new' : ''}`}
            style={{ ['--i' as any]: Math.min(i, 12), ['--c' as any]: col }} key={e.seq ?? i}>
            <span className="tl-dot" aria-hidden="true"><EventIcon kind={e.kind} /></span>
            <div className="tl-card">
              <div className="tl-head">
                <b>{eventLabel(e, t)}</b>
                {isNew && <span className="chip new-chip">{t.justNow}</span>}
              </div>
              <div className="tl-ts">{fmtT(e.ts)}</div>
              {e.center && <div className="tl-sub">{e.center}</div>}
              {e.kind === 'document' && e.doc_name && (
                <div className="tl-sub">
                  {e.doc_name}
                  {onDoc && e.seq != null && (
                    <> · <button type="button" className="linkbtn" onClick={() => onDoc(e.seq, e.doc_name)}>{t.docOpen}</button></>
                  )}
                </div>
              )}
              {e.note && <div className="tl-sub">{eventNote(e)}</div>}
              {/* Only entries from before we stopped storing positions have these.
                  New check-ins carry the facility instead; this line stays so an
                  old record still shows the person everything it holds. */}
              {e.lat != null && <div className="tl-sub mono">{e.lat.toFixed(4)}, {e.lon.toFixed(4)}</div>}
              {/* An erased event says so. The alternative — a check-in that
                  silently shows no place and no note — reads as broken data;
                  this reads as a right that was exercised. */}
              {e.redacted && <div className="tl-sub redacted">{t.evRedacted}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
  if (!rail) return list;
  return (
    <div className="railwrap">
      {list}
      <div className="railnav">
        <button className="sm" onClick={() => nudge(-1)} disabled={!ends.start}>
          <span className="flip"><ChevIcon /></span> {t.railOlder}
        </button>
        <button className="sm" onClick={() => nudge(1)} disabled={!ends.end}>
          {t.railNewer} <ChevIcon />
        </button>
      </div>
    </div>
  );
}

// The receipt after a check-in. A green sentence under the button was not
// read as "it worked" — people tapped again, or assumed it had failed. This is
// a thing that appears, draws a tick, and repeats back what was recorded, in
// the same words as the form above it.
function Receipt({ t, entry, queued, onClose }: {
  t: Record<string, string>;
  entry: { status: string; center?: string | null; ts: string; gps: boolean; note?: string | null };
  queued: boolean; onClose: () => void;
}) {
  return (
    <div className={`receipt ${queued ? 'queued' : ''}`} role="status" aria-live="polite">
      <span className="rc-mark" aria-hidden="true">
        <svg viewBox="0 0 44 44" width="44" height="44" fill="none"
          stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
          <circle className="rc-ring" cx="22" cy="22" r="19" />
          <path className="rc-tick" d="M13 22.8l6.2 6.2L31.4 16.8" />
        </svg>
      </span>
      <div className="rc-body">
        <div className="rc-title">{queued ? t.rcQueued : t.rcSaved}</div>
        <div className="rc-facts">
          <span className="chip">{t['st_' + entry.status] || entry.status}</span>
          {entry.center && <span className="chip chip-place">{entry.center}</span>}
          {/* No "with your location" chip any more: it would describe something
              that did not happen. The facility chip above IS the location half of
              this receipt, and it is what was actually recorded. */}
        </div>
        <div className="rc-sub">{fmtT(entry.ts)}</div>
        {(queued ? t.rcQueuedHint : t.rcNext) &&
          <div className="rc-next">{queued ? t.rcQueuedHint : t.rcNext}</div>}
      </div>
      <button className="rc-x ghost sm" onClick={onClose} aria-label={t.hide}><CloseIcon /></button>
    </div>
  );
}

// What was destroyed, and the fact that it cannot come back. Deliberately not a
// green success banner: erasure is not a purchase confirmation. It states the
// mechanism (the key is gone, so backups are dead too) because that is the part
// people are actually asking about when they ask "is it really deleted?", and it
// names the public receipt so the claim can be checked by someone else later.
function EraseReceipt({ t, d, anonId }: {
  t: Record<string, string>;
  d: { ts: string; docs_destroyed: number; appts_destroyed: number; codes_revoked: number; events_sealed: number };
  anonId: string;
}) {
  return (
    <div className="receipt erasure" role="status" aria-live="polite">
      <span className="rc-mark" aria-hidden="true">
        <svg viewBox="0 0 44 44" width="44" height="44" fill="none"
          stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
          <circle className="rc-ring" cx="22" cy="22" r="19" />
          <path className="rc-tick" d="M14 17.5h16M18.5 17.5V14h7v3.5M16.4 17.5L17.6 31h8.8l1.2-13.5" />
        </svg>
      </span>
      <div className="rc-body">
        <div className="rc-title">{t.erTitle}</div>
        <div className="rc-facts">
          <span className="chip">{t.erEvents}: {d.events_sealed}</span>
          <span className="chip">{t.erDocs}: {d.docs_destroyed}</span>
          <span className="chip">{t.erAppts}: {d.appts_destroyed}</span>
          <span className="chip">{t.erCodes}: {d.codes_revoked}</span>
        </div>
        <div className="rc-sub">{fmtT(d.ts)}</div>
        <div className="rc-next">{t.erKey}</div>
        <div className="rc-sub">{t.erKept}</div>
        <div className="rc-sub mono">/api/erasure/{anonId}</div>
      </div>
    </div>
  );
}

// The standing answer to "have I already checked in?", at the top of the case
// home screen. The receipt is the moment; this is the state, and it survives
// closing the receipt, locking the phone and coming back tomorrow.
function LastCheckin({ t, tx, entry }: { t: Record<string, string>; tx: (k: string) => string; entry?: any }) {
  if (!entry) return <div className="laststate none"><b>{t.lastNone}</b><span>{tx('lastNoneSub')}</span></div>;
  const days = Math.floor((Date.now() - Date.parse(entry.ts)) / 86400000);
  const when = days <= 0 ? t.lastToday : days === 1 ? t.lastYesterday : `${days} ${t.lastDaysAgo}`;
  return (
    <div className={`laststate ${days >= 7 ? 'stale' : ''}`}>
      <b>{t.lastTitle}: {when}</b>
      <div className="rc-facts">
        <span className="chip">{t['st_' + entry.status] || entry.status}</span>
        {entry.center && <span className="chip chip-place">{entry.center}</span>}
      </div>
      <span>{fmtT(entry.ts)}</span>
      {days >= 7 && <span className="stale-note">{tx('lastStale')}</span>}
    </div>
  );
}

// --- "Has anyone looked at my case?" -----------------------------------------
//
// The answer belongs on the home screen, because a fact you have to go looking
// for is a fact you will not find. But it must not shout: for most people, most
// of the time, the honest answer is "only you", and a red warning about a lawyer
// doing exactly what they were asked to do would teach people to fear the one
// screen they need to trust.
//
// So: one quiet line. "Only you" when nothing happened, and when something did,
// who — by key — and when, tappable through to the full list. An operator read is
// the one case that is genuinely unusual, and it is the only one that borrows the
// warn colour.
function AccessLine({ t, entries, onOpen }: {
  t: Record<string, string>; entries: any[]; onOpen: () => void;
}) {
  const last = entries[0];
  const op = entries.some((e: any) => e.access?.via === 'operator');
  const a = last ? accessText(last, t) : null;
  return (
    <button type="button" className={`accline ${last ? '' : 'quiet'} ${op ? 'op' : ''}`} onClick={onOpen}>
      <span className="acc-ic" aria-hidden="true"><EventIcon kind="access" /></span>
      <span className="acc-txt">
        <span className="acc-t">{last ? t.accSomeone : t.accNobody}</span>
        {/* Two short lines beat one long one on a 360px screen: who, then when.
            The key reference is on the first line because it is the part that
            distinguishes "my lawyer" from anybody else. */}
        <span className="acc-s">
          {a ? <>{a.who} <span className="mono keyinline">{a.key}</span></> : t.accNobodySub}
        </span>
        {last && <span className="acc-s">{fmtT(last.ts)}</span>}
      </span>
      {entries.length > 1 && <span className="acc-n">{entries.length}</span>}
      <span className="hub-go" aria-hidden="true"><ChevIcon /></span>
    </button>
  );
}

// One thing you can do, as a big tappable row. Everything a case can do is on
// this list — nothing is discovered by scrolling far enough.
function HubTile({ onClick, title, sub, badge, icon, i }: {
  onClick: () => void; title: string; sub: string; badge?: number; icon: React.ReactNode; i?: number;
}) {
  return (
    <button className="hubtile" style={{ ['--i' as any]: i ?? 0 }} onClick={onClick}>
      <span className="hub-ic" aria-hidden="true">{icon}</span>
      <span className="hub-txt">
        <span className="hub-t">{title}{badge ? <span className="hub-n">{badge}</span> : null}</span>
        <span className="hub-s">{sub}</span>
      </span>
      <span className="hub-go" aria-hidden="true"><ChevIcon /></span>
    </button>
  );
}

const svgProps = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
};
function DocIcon() { return <svg width="20" height="20" {...svgProps}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>; }
function ShareIcon() { return <svg width="20" height="20" {...svgProps}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>; }
function CalIcon() { return <svg width="20" height="20" {...svgProps}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>; }
function PeopleIcon() { return <svg width="20" height="20" {...svgProps}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0M16.5 5.3a3.2 3.2 0 0 1 0 5.4M18 20a6 6 0 0 0-2.2-4.6" /></svg>; }
function ListIcon() { return <svg width="20" height="20" {...svgProps}><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></svg>; }
function ShieldIcon() { return <svg width="20" height="20" {...svgProps}><path d="M12 3l7 3v6c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6z" /><path d="M9 12.2l2.2 2.2L15.4 10" /></svg>; }
function ChevIcon() { return <svg width="18" height="18" {...svgProps}><path d="M9 5l7 7-7 7" /></svg>; }
function KeyIcon() { return <svg width="20" height="20" {...svgProps}><circle cx="8" cy="15" r="4.2" /><path d="M11 12l8.5-8.5M16.5 6.5l2 2M14.5 8.5l2 2" /></svg>; }
function CameraIcon() { return <svg width="18" height="18" {...svgProps}><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.2-2h6l1.2 2h1.8A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z" /><circle cx="12" cy="13" r="3.4" /></svg>; }
function BackIcon() { return <svg width="16" height="16" {...svgProps}><path d="M15 5l-7 7 7 7" /></svg>; }
function LockIcon() { return <svg width="18" height="18" {...svgProps}><rect x="4.5" y="10" width="15" height="10" rx="2.4" /><path d="M8.2 10V7.6a3.8 3.8 0 0 1 7.6 0V10" /></svg>; }
function EyeIcon() { return <svg width="18" height="18" {...svgProps}><path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.6" /></svg>; }
function TrashIcon() { return <svg width="18" height="18" {...svgProps}><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10.5 10.5v6M13.5 10.5v6" /></svg>; }
function WarnIcon() { return <svg width="18" height="18" {...svgProps}><path d="M12 4.5l8.5 15h-17z" /><path d="M12 10v4.2M12 17.1v.1" /></svg>; }
function CheckIcon() { return <svg width="16" height="16" {...svgProps}><path d="M4.5 12.5l5 5 10-11" /></svg>; }

// --- Art. 9 GDPR: the moment before the first document --------------------
//
// A photographed decision or summons almost always reveals a special category
// (origin, religion, political opinion, health, sexual orientation), so it needs
// *explicit* consent — not the general consent to use the app, and not a
// checkbox tucked under the button. "Explicit" means the thing could be read, so
// this replaces the upload control until it is answered, and says the three
// things that actually decide whether someone should upload: who can open it,
// that we can technically read it (it is not end-to-end), and that erasure
// destroys the key. Then the limits we ask people to respect, then two equal
// exits — refusing is a normal outcome, so it is not a grey link under a green
// button.
//
// The same component is reopened later in `review` mode from the line above the
// upload button, because a consent that cannot be re-read or withdrawn is not a
// consent. Withdrawal restores the gate; it cannot unsend what was already
// uploaded (that is erasure, and the notice says so).
//
// Deliberately not recorded on the server. Consent is demonstrable from this
// gate plus the act of uploading; a row saying "this person accepted the Art. 9
// notice" would be a new record about someone we otherwise go to some trouble
// not to record. The acceptance lives only in localStorage, and wipeLocal()
// drops it with the rest of the case.
function Consent9({ t, mode, onAccept, onSkip, onWithdraw }: {
  t: Record<string, string>; mode: 'gate' | 'review';
  onAccept: () => void; onSkip: () => void; onWithdraw: () => void;
}) {
  // Components, not elements: an array of JSX in a list wants keys, and the key
  // belongs on the <li> that is actually being mapped.
  const facts: [() => ReactNode, string][] = [
    [LockIcon, t.doc9Fact1],
    [EyeIcon, t.doc9Fact2],
    [TrashIcon, t.doc9Fact3],
  ];
  const review = mode === 'review';
  return (
    <section className={`consent9${review ? ' c9-review' : ''}`} aria-labelledby="c9-title">
      <div className="c9-head">
        <span className="c9-badge" aria-hidden="true"><ShieldIcon /></span>
        <div className="c9-headtext">
          <h4 id="c9-title" className="c9-title">{review ? t.doc9ReviewTitle : t.doc9Title}</h4>
          <p className="c9-kicker">{t.doc9Kicker}</p>
        </div>
      </div>
      <p className="c9-body">{t.doc9Body}</p>
      <ul className="c9-facts">
        {facts.map(([Ic, text], i) => (
          <li key={i} style={{ ['--i' as string]: i }}>
            <span className="c9-ic" aria-hidden="true"><Ic /></span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="c9-limit">
        <span className="c9-ic warn" aria-hidden="true"><WarnIcon /></span>
        <span>{t.doc9Limit}</span>
      </p>
      <p className="hint c9-note">{t.doc9Note}</p>
      <div className="btnrow c9-actions">
        {review ? (
          <>
            <button className="ghost" onClick={onSkip}>{t.close}</button>
            <button className="danger" onClick={onWithdraw}>{t.doc9Withdraw}</button>
          </>
        ) : (
          <>
            <button className="primary" onClick={onAccept}>{t.doc9Agree}</button>
            <button className="ghost" onClick={onSkip}>{t.doc9Skip}</button>
          </>
        )}
      </div>
      <p className="c9-more">
        <a href="#/datenschutz/daten-3-1"
          onClick={e => { e.preventDefault(); navigate('/datenschutz/daten-3-1-art9'); }}>{t.doc9More}</a>
      </p>
    </section>
  );
}

// The line that stands where the gate stood, once consent is given: it says what
// state the case is in and keeps both ways out of it one tap away. Without this,
// "you can withdraw at any time" would be true only of clearing browser data.
function Consent9Line({ t, onReview }: { t: Record<string, string>; onReview: () => void }) {
  return (
    <p className="c9-line">
      <span className="c9-line-ok" aria-hidden="true"><CheckIcon /></span>
      <span>{t.doc9Given}</span>
      <button className="linkbtn" onClick={onReview}>{t.doc9Review}</button>
    </p>
  );
}

// Automatic language detection, in priority order:
//   1. ?lang= URL parameter (shareable links)
//   2. an explicit choice the user made earlier (localStorage)
//   3. navigator.languages, matched by BCP-47 language subtag so that
//      de-AT, ar-SY, fa-AF, uk-UA etc. resolve correctly; close variants
//      are aliased (Dari prs -> fa).
// Dari (prs) and Western Farsi (pes) are one file here; Kurdish arrives under
// several tags (kmr/ku Kurmanji, ckb/sdh Sorani) and `ku` alone is ambiguous —
// it stays Kurmanji because that is the Latin-script variant most speakers in
// Austria read. Urdu speakers are pointed at Hindi rather than at English.
const LANG_ALIAS: Record<string, Lang> = {
  prs: 'fa', pes: 'fa', kmr: 'ku', sdh: 'ckb', ckb: 'ckb', pnb: 'pa', ur: 'hi',
};
function detectLang(): Lang {
  const url = new URLSearchParams(location.search).get('lang');
  if (url && url in LANGS) return url as Lang;
  const saved = localStorage.getItem('lang');
  if (saved && saved in LANGS) return saved as Lang;
  for (const tag of navigator.languages || [navigator.language]) {
    let base = tag.toLowerCase();
    try { base = new Intl.Locale(tag).language || base; } catch { base = base.split('-')[0]; }
    const l = LANG_ALIAS[base] || base;
    if (l in LANGS) return l as Lang;
  }
  return 'en';
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(detectLang);
  // persist only explicit choices, so auto-detection stays live for everyone else
  const setLang = (l: Lang) => { localStorage.setItem('lang', l); setLangState(l); };
  const t = T[lang];
  // Credentials come from the fragment (see link.ts), which is never sent to a
  // server, with the legacy query string still honoured for links and printed
  // stickers already in circulation.
  const shareView = !!(creds.id && creds.share);
  // Someone helping a person — counselling service, NGO, lawyer — normally
  // arrives through a shared link. But a code read out over the phone or typed
  // from a piece of paper is at least as common, so there is a way in that
  // needs no link at all.
  const [helper, setHelper] = useState<null | { id: string; share: string }>(
    shareView ? { id: creds.id!, share: creds.share! } : null);
  const rejoinKey = creds.rejoin;
  const inviteKey = creds.invite;
  // Every screen has an address (see route.ts): the tab is the first hash
  // segment, so a bookmark, a reload and the phone's back button all land
  // where the person was instead of dumping them back on the public table.
  const route = useRoute();
  const tab: Tab = TAB_ALIAS[route[0]] ?? ((TABS as string[]).includes(route[0]) ? route[0] as Tab : 'public');
  const setTab = (x: Tab) => navigate('/' + x);
  const helperForm = tab === 'mycase' && route[1] === 'helper';
  const setHelperForm = (on: boolean) => navigate(on ? '/mycase/helper' : '/mycase', true);
  // A link that carries id/rejoin/invite/share still has to work, so on first
  // load the query decides the tab; from then on the hash owns it.
  useEffect(() => {
    if (route.length) return;
    navigate(shareView || rejoinKey || inviteKey || creds.id ? '/mycase' : '/public', true);
    /* eslint-disable-next-line */
  }, []);
  // follow live browser language changes while the user hasn't chosen explicitly
  useEffect(() => {
    const onChange = () => { if (!localStorage.getItem('lang')) setLangState(detectLang()); };
    window.addEventListener('languagechange', onChange);
    return () => window.removeEventListener('languagechange', onChange);
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // index.html can only ship one language; the tab title and the description
  // follow the chosen one, and the current screen (see head.ts).
  useHead(lang, t, tab);
  // Sections of the help tab (integrity, proof checker, staff tools) are
  // addressable too: "#/help/verify" is the link you send to someone holding a
  // printed proof code who has no idea what to do with it.
  useAnchorScroll(tab === 'help' ? route[1] : undefined, [tab]);

  // offline banner + automatic replay of queued check-ins when back online
  // temporary start-page pointer to "My case" (suppresses the duplicate
  // add-case card while it is up, reappears 7 days after being dismissed)
  const [hint, setHint] = useState(() => Date.now() >= Number(localStorage.getItem('start_hint_hidden_until') || 0));
  const [online, setOnline] = useState(navigator.onLine);
  const [flushed, setFlushed] = useState(0);
  useEffect(() => {
    const up = async () => { setOnline(true); const n = await flushQueue(); if (n) { setFlushed(n); setTimeout(() => setFlushed(0), 5000); } };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    if (navigator.onLine && getQueue().length) up();
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  return (
    <div className="wrap" dir={RTL.includes(lang) ? 'rtl' : 'ltr'}>
      <div className="alpha">{t.alphaNote}</div>
      {!online && <div className="offline-banner">{t.offline}{getQueue().length ? ` (${getQueue().length})` : ''}</div>}
      {flushed > 0 && <div className="offline-banner ok-banner">{flushed} {t.queuedSent}</div>}
      <header>
        <h1><span>[rs]</span> {t.title}</h1>
        <select style={{ width: 'auto' }} value={lang} onChange={e => setLang(e.target.value as Lang)}>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </header>
      <p className="tag">{t.tagline}</p>
      <nav>
        {(['public', 'mycase', 'centers', 'help'] as Tab[]).map(x =>
          <button key={x} className={tab === x ? 'on' : ''} aria-current={tab === x} onClick={() => setTab(x)}>
            {/* The tab bar has ~78px per tab on a 360px phone, so it gets its own
                short labels (`tabPublic`); "Public table"/"Öffentliche Tabelle"
                wrapped onto two lines and pushed the bar over the fold. The long
                name still heads the table itself and the CSV button. */}
            <Icon name={x} />{x === 'centers' ? t.centers : x === 'public' ? t.tabPublic : t[x as 'mycase']}
          </button>)}
      </nav>
      {tab === 'public' && <>
        {hint && <StartHint t={t} onOpen={() => setTab('mycase')}
          onHelper={() => navigate('/mycase/helper')}
          onDismiss={() => setHint(false)} />}
        <PublicTable t={t} onOpenCase={() => setTab('mycase')} hideAdd={hint} />
        <Why lang={lang} t={t} />
      </>}
      {tab === 'mycase' && (helper
        ? <Caseworker t={t} anonId={helper.id} share={helper.share}
            onLeave={() => { setHelper(null); scrubUrl(); navigate('/mycase/helper', true); }} />
        : helperForm
          ? <HelperEntry t={t} onOpen={(id, share) => { setHelperForm(false); setHelper({ id, share }); }}
              onCancel={() => setHelperForm(false)} />
          : <MyCase t={t} route={route} presetId={creds.id} rejoinKey={rejoinKey} inviteKey={inviteKey}
              onHelper={() => setHelperForm(true)} />)}
      {tab === 'centers' && <Overview t={t} anchor={route[1]} />}
      {tab === 'help' && <><AboutLink t={t} onOpen={() => setTab('about')} /><Help /><Integrity t={t} /><ProofChecker t={t} /><ReviewTool t={t} /><BatchTool t={t} /></>}
      {tab === 'about' && <About route={route.slice(1)} />}
      {tab === 'impressum' && <Legal page="impressum" route={route.slice(1)} />}
      {tab === 'datenschutz' && <Legal page="datenschutz" route={route.slice(1)} />}
      {tab === 'license' && <License route={route.slice(1)} />}
      <footer>
        {t.privacy}
        {/* Real hrefs, not click handlers: "copy link address" and
            middle-click-open are how people hand a page to a colleague, and a
            legal page nobody can link to is a legal page nobody quotes. */}
        <div className="legal-links">
          <a href="#/about" onClick={e => { e.preventDefault(); setTab('about'); }}>{t.about}</a>
          {' · '}
          <a href="#/impressum" onClick={e => { e.preventDefault(); setTab('impressum'); }}>Impressum</a>
          {' · '}
          <a href="#/datenschutz" onClick={e => { e.preventDefault(); setTab('datenschutz'); }}>Datenschutz</a>
          {' · '}
          <a href="#/license" onClick={e => { e.preventDefault(); setTab('license'); }}>{t.openSource}</a>
        </div>
        {/* Dynamic year: a footer that says last year is the first thing a
            journalist notices about an abandoned project. */}
        <div className="copyline">© {new Date().getFullYear()} refugeestatus.eu · MIT</div>
      </footer>
    </div>
  );
}

// Temporary, dismissible pointer to "My case" on the start page. Stressed
// first-time visitors otherwise read the public table as the whole product.
// It reappears after 7 days if the person never opened a case, and turns into
// a "continue" shortcut once a case exists on this device.
function StartHint({ t, onOpen, onHelper, onDismiss }: { t: Record<string, string>; onOpen: () => void; onHelper: () => void; onDismiss: () => void }) {
  const has = !!localStorage.getItem('token');
  const dismiss = () => {
    localStorage.setItem('start_hint_hidden_until', String(Date.now() + 7 * 864e5));
    onDismiss();
  };
  return (
    <div className="starthint">
      <div className="sh-body">
        <b>{has ? t.continueCase : t.startHintTitle}</b>
        <p>{has ? t.accessHint : t.startHintBody}</p>
      </div>
      <div className="sh-actions">
        <button className="primary wide" onClick={onOpen}>{has ? t.continueCase : t.mycase}</button>
        {/* The hint asks "are you a refugee, or helping one?" — so the helper
            needs an answer here, not only a link somebody may not have sent. */}
        <button className="ghost sh-helper" onClick={onHelper}>{t.helperBtn}</button>
      </div>
      <button className="sh-x ghost sm" onClick={dismiss} aria-label={t.notNow}><CloseIcon /></button>
    </div>
  );
}

// 5-sentence mission, gently crossfading through all languages.
// Starts on the chosen language and dwells there longer; back/forward
// buttons and a hold toggle (plus hover) let the reader keep up.
function Why({ lang, t }: { lang: Lang; t: Strings }) {
  const langs = Object.keys(WHY) as Lang[];
  const [i, setI] = useState(Math.max(0, langs.indexOf(lang)));
  const [visible, setVisible] = useState(true);
  const [held, setHeld] = useState(false);
  const [hover, setHover] = useState(false);

  // jump (back) to the chosen language whenever the user picks one
  useEffect(() => {
    const idx = langs.indexOf(lang);
    if (idx >= 0) { setI(idx); setVisible(true); }
  }, [lang]);

  const goTo = (idx: number) => {
    setVisible(false);
    setTimeout(() => { setI(((idx % langs.length) + langs.length) % langs.length); setVisible(true); }, 900);
  };

  useEffect(() => {
    if (held || hover) return;
    // dwell longer on the user's chosen language so it can be read calmly
    const dwell = langs[i] === lang ? 30000 : 9000;
    const tm = setTimeout(() => goTo(i + 1), dwell);
    return () => clearTimeout(tm);
  }, [i, held, hover, lang]);

  const l = langs[i];
  return (
    <div
      className={`why ${visible ? 'show' : ''}`}
      dir={RTL.includes(l) ? 'rtl' : 'ltr'}
      lang={l}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <p>{WHY[l]}</p>
      <div className="why-bar" dir="ltr">
        <span className="why-lang">{LANGS[l]}{held || hover ? ` — ${t.paused}` : ''}</span>
        <span className="why-controls">
          <button type="button" aria-label={t.prevLang} onClick={() => goTo(i - 1)}>&lsaquo;</button>
          <button type="button" aria-pressed={held} onClick={() => setHeld(h => !h)}>{held ? t.resume : t.hold}</button>
          <button type="button" aria-label={t.nextLang} onClick={() => goTo(i + 1)}>&rsaquo;</button>
        </span>
      </div>
    </div>
  );
}

type SortKey = 'anon_id' | 'status' | 'center' | 'days_in_system' | 'days_held' | 'checkins' | 'last_seen';

// Aggregate statistics for administrations/NGOs, framed by the EU Pact on
// Migration and Asylum (2024): 6-month decision deadline, detention as short
// as possible. Pure SVG/CSS charts, no chart dependency.
// "Facilities & figures": one tab. The old split was arbitrary — the directory
// of Einrichtungen and the per-facility numbers are the same question asked
// twice. Figures on top, then every known facility with its counted cases.
function Overview({ t, anchor }: { t: Record<string, string>; anchor?: string }) {
  const [d, setD] = useState<any>(null);
  const [centers, setCenters] = useState<Center[]>([]);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const narrow = useMedia('(max-width: 640px)');
  useEffect(() => {
    fetch('/api/stats').then(r => r.json()).then(setD);
    fetch('/api/centers').then(r => r.json()).then(setCenters).catch(() => {});
  }, []);
  const stat = useMemo(() => {
    const m = new Map<string, any>();
    for (const c of d?.by_center || []) m.set(c.center, c);
    return m;
  }, [d]);
  const dir = useMemo(() => {
    const s = q.trim().toLowerCase();
    return centers
      .filter(c => !kind || c.type === kind)
      .filter(c => !s || `${c.name} ${c.operator || ''} ${c.notes || ''} ${c.country}`.toLowerCase().includes(s))
      .map(c => ({ ...c, agg: stat.get(c.name) }))
      .sort((a, b) => (b.agg?.cases || 0) - (a.agg?.cases || 0) || a.name.localeCompare(b.name));
  }, [centers, stat, q, kind]);
  const kinds = useMemo(() => [...new Set(centers.map(c => c.type))].sort(), [centers]);
  useAnchorScroll(anchor, [!!d]);
  if (!d) return <div className="card"><p className="hint">…</p></div>;
  const total = d.by_status.reduce((s: number, r: any) => s + r.n, 0) || 1;
  const maxCases = Math.max(...d.by_center.map((c: any) => c.cases), 1);
  const donut = d.by_status.map((r: any) => ({ key: r.status, n: r.n, color: SCOL[r.status] || NEUTRAL }));
  const Bar = ({ frac, color }: { frac: number; color: string }) => (
    <div className="bar"><div className="bar-fill" style={{ width: `${Math.max(3, frac * 100)}%`, background: color }} /></div>
  );
  return (
    <>
      <div className="card">
        <AnchorH base="/centers" id="overview" text="overview">{t.overview}</AnchorH>
        <div className="kpis">
          <div className="kpi"><div className="kpi-n">{total}</div><div className="kpi-l">{t.public}</div></div>
          <div className="kpi"><div className="kpi-n" style={{ color: SCOL.detention }}>{d.detention_over_60d.length}</div><div className="kpi-l">{t.euDetLong}</div></div>
          <div className="kpi"><div className="kpi-n" style={{ color: SCOL.reception }}>{d.long_waits.length}</div><div className="kpi-l">{t.euOver6m}</div></div>
          <div className="kpi"><div className="kpi-n">{d.missing_30d.length}</div><div className="kpi-l">{t.missing30}</div></div>
        </div>
      </div>
      <div className="card">
        <AnchorH base="/centers" id="quality" text="quality">{t.qualityTitle}</AnchorH>
        <div className="kpis">
          <div className="kpi">
            <div className="kpi-n">{d.data_quality?.counted ?? total}</div>
            <div className="kpi-l">{t.qualityCounted}</div>
          </div>
          {(['verified', 'active', 'new', 'flagged'] as const).map(k => (
            <div key={k} className="kpi">
              <div className="kpi-n">{d.data_quality?.tiers?.[k] ?? 0}</div>
              <div className="kpi-l">{t['tr_' + k]}</div>
            </div>
          ))}
        </div>
        <p className="hint">{t.qualityRule}</p>
      </div>
      <div className="card">
        <AnchorH base="/centers" id="status" text="status">{t.byStatus}</AnchorH>
        <div className="donut-wrap">
          <Donut data={donut} />
          <div className="donut-legend">
            {d.by_status.map((r: any) => (
              <div key={r.status} className="legend-row">
                <span className="legend-dot" style={{ background: SCOL[r.status] || NEUTRAL }} />
                <span className="legend-name">{t['st_' + r.status] || r.status}</span>
                <span className="legend-n">{r.n} · {Math.round((r.n / total) * 100)}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card">
        <AnchorH base="/centers" id="directory" text="directory">{t.dirTitle}</AnchorH>
        <div className="filters">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t.centerSearch} />
          {kinds.length > 1 && (
            <select value={kind} onChange={e => setKind(e.target.value)}>
              <option value="">{t.allKinds}</option>
              {kinds.map(k => <option key={k} value={k}>{t['ck_' + k] || k}</option>)}
            </select>
          )}
        </div>
        <div className="dirlist">
          {/* header row: same grid as the items, so every column lines up */}
          {!narrow && (
            <div className="diritem dirhead">
              <span>{t.facility}</span>
              <span>{t.centerKind}</span>
              <span>{t.operator}</span>
              <span className="dir-num">{t.cases}</span>
              <span className="dir-num">{t.avgDays}</span>
            </div>
          )}
          {dir.map(c => (
            <div key={c.id} className="diritem">
              <span className="dir-name" title={c.notes ? `${c.name} \u2014 ${c.notes}` : c.name}>
                {narrow ? c.name : shortCenter(c.name, 40)}
                {/* facilities added by people on the ground stay marked until
                    staff or three independent visitors confirm them */}
                {c.status === 'proposed' && <span className="chip warn">{t.centerProposed}</span>}
              </span>
              <span className="dir-kind">
                {/* short label in the column, full sentence in the tooltip —
                   "Bundes- oder Landesbetreuungseinrichtung" is not a column */}
                <span className={`pill ${c.type === 'detention' ? 'detention' : c.type === 'reception' ? 'reception' : ''}`}
                  title={t['ck_' + c.type] || c.type}>
                  <span className="pill-t">{t['cs_' + c.type] || t['ck_' + c.type] || c.type}</span>
                </span>
              </span>
              <span className="dir-op" title={c.operator || ''}>{c.country}{c.operator ? ` \u00b7 ${c.operator}` : ''}</span>
              <span className="dir-num dir-cases">
                {/* the bar sits behind the number, not in its own column: it is
                    a comparison aid, not data of its own */}
                <Bar frac={(c.agg?.cases || 0) / maxCases} color={c.type === 'detention' ? SCOL.detention : c.type === 'reception' ? SCOL.reception : NEUTRAL} />
                <b className={c.agg ? '' : 'dir-zero'}>{c.agg?.cases || 0}</b>
                {narrow && <span className="dir-lbl">{t.cases}</span>}
              </span>
              <span className="dir-num dir-avg">
                {c.agg?.avg_days ?? '\u2014'}{narrow && <span className="dir-lbl">{t.avgDays}</span>}
              </span>
            </div>
          ))}
          {!dir.length && <p className="hint">{t.none}</p>}
        </div>
        <p className="hint">{t.dirHint}</p>
        <p className="hint">{t.centerProposedHint}</p>
      </div>
      <div className="card">
        <h3>{t.euOver6m} ({d.long_waits.length})</h3>
        <EdgeList t={t} rows={d.long_waits} why={t.euOver6mWhy}
          metric={(r: any) => `${r.days} ${t.daysUnit}`} bad={() => true} />
        <h3>{t.euDetLong} ({d.detention_over_60d.length})</h3>
        <EdgeList t={t} rows={d.detention_over_60d} why={t.euDetLongWhy}
          metric={(r: any) => `${r.days} ${t.daysUnit}`} bad={() => true}
          extra={(r: any) => `${t.since}: ${fmt(r.since)}`} />
        <h3>{t.missing30} ({d.missing_30d.length})</h3>
        <EdgeList t={t} rows={d.missing_30d} why={t.missing30Why}
          metric={(r: any) => r.days_since_seen != null ? `${r.days_since_seen} ${t.daysUnit}` : fmt(r.last_seen)}
          bad={(r: any) => (r.days_since_seen || 0) > 60} hideLastSeenDelta />
        <p className="hint" style={{ marginTop: 16 }}>{t.euNote}</p>
        <div className="btnrow">
          <a href="/api/stats.csv"><button className="sm">CSV: {t.byCenter}</button></a>
          <a href="/api/public.csv"><button className="sm">CSV: {t.public}</button></a>
        </div>
      </div>
    </>
  );
}

// Edge-case rows (the three lists at the bottom of the Centers tab). These are
// the numbers people quote, and a row used to read "RS-XXXX-XXXX  514 days" —
// which does not say where the person is, what their status is, or whether
// anyone has heard from them since. Now each row carries the same public-safe
// context the public table already shows: status, last known facility, trust
// tier, last seen (absolute date and days ago) and how many check-ins back it
// up. Nothing private: no GPS, no notes, no documents.
function EdgeList({ t, rows, why, metric, bad, extra, hideLastSeenDelta }: {
  t: Record<string, string>; rows: any[]; why: string;
  metric: (r: any) => ReactNode; bad?: (r: any) => boolean;
  extra?: (r: any) => ReactNode; hideLastSeenDelta?: boolean;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <>
      <p className="hint edge-why">{why}</p>
      {shown.length ? <div className="edge-list">{shown.map((r: any) => (
        <div key={r.anon_id} className="edge-row">
          <div className="edge-main">
            <span className="mono edge-id">{r.anon_id}<DemoTag t={t} demo={r.demo} /></span>
            <span className={`pill ${r.status || ''}`}>{t['st_' + (r.status || 'unknown')] || r.status}</span>
            <CenterTag t={t} name={r.center} type={r.center_type} budget={30} />
            <TrustChip t={t} tier={r.trust} />
          </div>
          <div className="edge-side">
            <span className={`edge-metric ${bad?.(r) ? 'days-bad' : ''}`}>{metric(r)}</span>
            <span className="edge-sub">
              {extra ? <>{extra(r)}{' \u00b7 '}</> : null}
              {t.lastSeen}: {fmt(r.last_seen)}
              {!hideLastSeenDelta && r.days_since_seen != null && ` (${r.days_since_seen} ${t.daysUnit})`}
              {' \u00b7 '}{t.checkins}: {r.checkins ?? 0}
            </span>
          </div>
        </div>
      ))}</div> : <p className="hint">{t.none}</p>}
      {rows.length > 8 && (
        <button className="sm ghost" onClick={() => setAll(a => !a)}>
          {all ? t.showLess : `${t.showAll} (${rows.length})`}
        </button>
      )}
    </>
  );
}

// Live media query (mobile card list vs. desktop table).
function useMedia(query: string) {
  const [m, setM] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

// Trust chip: how well a case is corroborated (see server/sybil.js). Shown in
// the public table so a reader can tell a staff-issued case from one that was
// created seconds ago by anyone with a browser.
function TrustChip({ t, tier }: { t: Record<string, string>; tier?: Trust }) {
  if (!tier) return null;
  return <span className={`trust trust-${tier}`} title={t.trustLegend}>{t['tr_' + tier]}</span>;
}

// Test-record badge. During the alpha most rows in the public table were created
// by us or by seed.js, and an anonymous register whose rows might be fiction is
// worse than one that says which rows are. Deliberately the quietest thing on the
// row (no colour, no weight): it must be legible to someone checking a figure,
// and invisible to someone reading the table for its shape.
function DemoTag({ t, demo }: { t: Record<string, string>; demo?: number }) {
  if (!demo) return null;
  return <span className="demotag" title={t.demoHint}>{t.demoTag}</span>;
}

// Shorten a facility name word by word instead of cutting the tail off:
// "Polizeianhaltezentrum Kla…" hides exactly the part that identifies the
// place. Long compounds (the generic "Bundesbetreuungseinrichtung" half) are
// abbreviated first, longest word first, until the name fits the budget; the
// full name stays in the title attribute.
function shortCenter(name: string, budget = 26) {
  if (name.length <= budget) return name;
  const w = name.split(' ');
  const cut = new Set<number>();
  const len = () => w.join(' ').length;
  while (len() > budget) {
    let best = -1;
    // never shorten the last word: that is the place name, the one part a
    // reader needs. Earlier, longer words (the generic "Bundesbetreuungs…"
    // half) go first.
    for (let i = 0; i < w.length - 1; i++) {
      if (cut.has(i) || w[i].length <= 10) continue;
      if (best < 0 || w[i].length > w[best].length) best = i;
    }
    if (best < 0) break;
    w[best] = w[best].slice(0, 8) + '\u2026';
    cut.add(best);
  }
  return w.join(' ');
}

// Facility tag: which Einrichtung a case last reported from. Coloured by kind
// (detention/reception) so the table reads at a glance; "not stated" is a
// legitimate answer — people outside the system are the point of this register.
function CenterTag({ t, name, type, hideEmpty, budget }: { t: Record<string, string>; name?: string | null; type?: string | null; hideEmpty?: boolean; budget?: number }) {
  if (!name) return hideEmpty ? null : <span className="hint ctag-none">{t.facilityNone}</span>;
  return <span className={`ctag ${type === 'detention' ? 'detention' : type === 'reception' ? 'reception' : ''}`} title={name}>{shortCenter(name, budget)}</span>;
}

function PublicTable({ t, onOpenCase, hideAdd }: { t: Record<string, string>; onOpenCase: () => void; hideAdd?: boolean }) {
  const narrow = useMedia('(max-width: 640px)');
  const [rows, setRows] = useState<PubRow[]>([]);
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const [ce, setCe] = useState('');
  const [sort, setSort] = useState<SortKey>('last_seen');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, any[]>>({});
  const [adding, setAdding] = useState(false);
  useEffect(() => { fetch('/api/public').then(r => r.json()).then(setRows); }, []);

  const view = useMemo(() => {
    let v = rows;
    if (q) { const s = q.toUpperCase(); v = v.filter(r => r.anon_id.includes(s) || (r.center || '').toUpperCase().includes(s)); }
    if (st) v = v.filter(r => (r.status || 'unknown') === st);
    if (ce) v = v.filter(r => (r.center || '') === ce);
    return [...v].sort((a, b) => {
      const x = a[sort] ?? '', y = b[sort] ?? '';
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, q, st, ce, sort, dir]);

  // Facility filter, built from what the cases actually report — no point
  // offering every camp in the country when three of them have entries.
  const centersInView = useMemo(
    () => [...new Set(rows.map(r => r.center).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b)),
    [rows]);

  const clickSort = (k: SortKey) => { sort === k ? setDir(d => (d === 1 ? -1 : 1)) : (setSort(k), setDir(-1)); };
  const toggle = async (id: string) => {
    if (open === id) return setOpen(null);
    setOpen(id);
    if (!detail[id]) {
      const r = await fetch(`/api/public/${id}`);
      const data = r.ok ? (await r.json()).events : [];
      setDetail(d => ({ ...d, [id]: data }));
    }
  };
  const Th = ({ k, label }: { k: SortKey; label: string }) => (
    <th className="sortable" onClick={() => clickSort(k)}>
      {label}{sort === k && <span className="caret"> {dir === 1 ? '▲' : '▼'}</span>}
    </th>
  );

  if (adding) return <NewCase t={t} onBack={() => setAdding(false)} onDone={onOpenCase} />;

  return (
    <>
      {!hideAdd && (
        <div className="add-case" onClick={() => setAdding(true)} role="button">
          <span className="plus">+</span>
          <div><b>{t.addCase}</b><div className="hint">{t.addCaseHint}</div></div>
        </div>
      )}
      <div className="card">
        <div className="filters">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t.filterPh} />
          <select value={st} onChange={e => setSt(e.target.value)}>
            <option value="">{t.allStatuses}</option>
            {STATUSES.map(s => <option key={s} value={s}>{t['st_' + s]}</option>)}
          </select>
          {centersInView.length > 1 && (
            <select value={ce} onChange={e => setCe(e.target.value)}>
              <option value="">{t.allFacilities}</option>
              {centersInView.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
        {narrow ? (
          <div className="caselist">
            {view.map(r => (
              <div key={r.anon_id} className={`caseitem ${open === r.anon_id ? 'open' : ''}`}
                role="button" tabIndex={0} onClick={() => toggle(r.anon_id)}>
                <div className="caseitem-top">
                  <span className="mono">{r.anon_id}<DemoTag t={t} demo={r.demo} /></span>
                  <span className={`pill ${r.status || ''}`}>{t['st_' + (r.status || 'unknown')] || r.status}</span>
                </div>
                <div className="caseitem-meta">
                  {/* card view has a full row of width: less shortening than the table */}
                  <CenterTag t={t} name={r.center} type={r.center_type} hideEmpty budget={34} />
                  <TrustChip t={t} tier={r.trust} />
                </div>
                <div className="caseitem-facts">
                  <span className="facts-list">
                    <span>{t.days}: <b className={r.days_in_system > 180 ? 'days-bad' : ''}>{r.days_in_system}</b></span>
                    {r.days_held > 0 && <span>{t.daysHeld}: <b className={r.days_held > 90 ? 'days-bad' : ''}>{r.days_held}</b></span>}
                    <span>{t.lastSeen}: <b>{fmt(r.last_seen)}</b></span>
                  </span>
                  <Spark act={r.activity} from={r.activity[0]?.[0] || r.last_seen || ''} />
                </div>
                {open === r.anon_id && (
                  <div className="caseitem-detail" onClick={e => e.stopPropagation()}>
                    <Timeline events={detail[r.anon_id] || []} t={t} />
                    <div className="detail-qr" style={{ margin: '10px auto 0' }}>
                      <QRCodeSVG value={caseLink(r.anon_id)} size={92} />
                      <div className="hint">{t.qrHint}</div>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {!view.length && <p className="hint">{t.none}</p>}
          </div>
        ) : (
        <div className="tbl-scroll">
          <table>
            <thead><tr>
              <Th k="anon_id" label={t.anonId} />
              <Th k="status" label={t.status} />
              <Th k="center" label={t.facility} />
              <th style={{ width: 108 }}>{t.trust}</th>
              <Th k="days_in_system" label={t.days} />
              <Th k="days_held" label={t.daysHeld} />
              <th style={{ width: 110 }}>{t.activity}</th>
              <Th k="last_seen" label={t.lastSeen} />
            </tr></thead>
            <tbody>
              {view.map(r => (
                <Fragment key={r.anon_id}>
                  <tr className={`rowbtn ${open === r.anon_id ? 'openrow' : ''}`} onClick={() => toggle(r.anon_id)}>
                    <td className="mono">{r.anon_id}<DemoTag t={t} demo={r.demo} /></td>
                    <td><span className={`pill ${r.status || ''}`}>{t['st_' + (r.status || 'unknown')] || r.status}</span></td>
                    <td className="ctag-cell"><CenterTag t={t} name={r.center} type={r.center_type} /></td>
                    <td><TrustChip t={t} tier={r.trust} /></td>
                    <td className={r.days_in_system > 180 ? 'days-bad' : ''}>{r.days_in_system}</td>
                    <td className={r.days_held > 90 ? 'days-bad' : ''}>{r.days_held || '—'}</td>
                    <td><Spark act={r.activity} from={r.activity[0]?.[0] || r.last_seen || ''} /></td>
                    <td>{fmt(r.last_seen)}</td>
                  </tr>
                  {open === r.anon_id && (
                    <tr className="detail-row"><td colSpan={8}>
                      <div className="detail-flex">
                        <Timeline events={detail[r.anon_id] || []} t={t} />
                        <div className="detail-qr">
                          <QRCodeSVG value={caseLink(r.anon_id)} size={92} />
                          <div className="hint">{t.qrHint}</div>
                        </div>
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              ))}
              {!view.length && <tr><td colSpan={8} className="hint">{t.none}</td></tr>}
            </tbody>
          </table>
        </div>
        )}
        <p className="hint legend">{t.trustLegend}</p>
      </div>
    </>
  );
}

// Stripe-Link-style code entry: 5 segmented digit boxes backed by one invisible
// input. Tapping anywhere focuses it and pulls up the native numeric keyboard;
// digits fill the boxes left-to-right and submit automatically when complete.
function PinPad({ value, onChange, onDone, autoFocus = true }: { value: string; onChange: (v: string) => void; onDone?: (v: string) => void; autoFocus?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (autoFocus) inputRef.current?.focus(); }, [autoFocus]);
  const handle = (raw: string) => {
    const v = raw.replace(/\D/g, '').slice(0, 6);
    onChange(v);
    if (v.length === 6 && onDone) { inputRef.current?.blur(); setTimeout(() => onDone(v), 150); }
  };
  const active = Math.min(value.length, 5);
  return (
    <div className="pinwrap" dir="ltr" onClick={() => inputRef.current?.focus()}>
      <input
        ref={inputRef}
        className="pin-hidden"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        value={value}
        onChange={e => handle(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label="PIN"
      />
      <div className="pin-boxes" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <div key={i} className={`pin-box ${i < value.length ? 'filled' : ''} ${focused && i === active && value.length < 6 ? 'active' : ''}`}>
            {value[i] || ''}
          </div>
        ))}
      </div>
    </div>
  );
}

type Session = { anon_id: string; token: string };
// Unlocking lasts for the browser session and at most IDLE_MS of inactivity:
// phones get borrowed, shared and taken away, so an open case should not stay
// open all day. Re-locking never touches the stored key — only the PIN screen
// comes back.
const UNLOCK_KEY = 'unlocked_for';
const IDLE_MS = 60 * 60_000;
function markUnlocked(anonId: string) {
  sessionStorage.setItem(UNLOCK_KEY, JSON.stringify({ id: anonId, ts: Date.now() }));
}
function isUnlocked(anonId: string) {
  try {
    const v = JSON.parse(sessionStorage.getItem(UNLOCK_KEY) || 'null');
    if (!v || v.id !== anonId || Date.now() - v.ts > IDLE_MS) return false;
    markUnlocked(anonId); // sliding window: use keeps it open
    return true;
  } catch { return false; }
}
function lockNow() { sessionStorage.removeItem(UNLOCK_KEY); }
function saveSession(s: Session, rejoinKey?: string) {
  localStorage.setItem('anon_id', s.anon_id);
  localStorage.setItem('token', s.token);
  if (rejoinKey) localStorage.setItem('rejoin_key', rejoinKey);
  markUnlocked(s.anon_id); // the person just proved the PIN (or chose it)
}


// THE screen nobody may lose: QR + link + PIN, with real save actions and a
// gentle gate before continuing. Used after creating a case, after claiming a
// pre-printed sticker, and from the "my key" panel inside the case.
function KeepCard({ t, anonId, pin, rejoinKey, onDone, doneLabel, compact }: {
  t: Record<string, string>; anonId: string; pin?: string; rejoinKey: string;
  onDone?: () => void; doneLabel?: string; compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [done, setDone] = useState<'' | 'saved' | 'shared' | 'failed' | 'sharedLink' | 'shareNo'>('');
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const link = credLink('rejoin', rejoinKey);
  const plat = platform();
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setSaved(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };
  // The picture we hand over is a small poster, not a naked QR: three weeks
  // later, in a gallery full of screenshots, it has to explain itself.
  //
  // It is rendered once, up front, and kept: navigator.share() only works while
  // the browser still considers the click "live", and awaiting an SVG->canvas
  // decode inside the handler spends that activation. That was the bug behind
  // "An jemanden senden" doing nothing — iOS threw NotAllowedError, and the old
  // code swallowed it.
  const [card, setCard] = useState<Blob | null>(null);
  const name = `refugeestatus-${anonId}.png`;
  const render = async () => {
    const svg = boxRef.current?.querySelector('svg');
    if (!svg) return null;
    const b = await qrCardPng(svg as SVGElement, { anonId, caption: t.cardCaption, note: t.cardNote });
    if (b) setCard(b);
    return b;
  };
  useEffect(() => { setCard(null); const id = setTimeout(render, 0); return () => clearTimeout(id); },
    // re-render when the code or the language of the caption changes
    [rejoinKey, anonId, t.cardCaption]);
  // Save = keep it on this phone (Downloads/Photos). Share = send it somewhere.
  // Keeping these apart matters: the old single button opened the share sheet
  // on Android, where the obvious targets are chat apps, not the gallery.
  const save = async () => {
    setBusy(true);
    try {
      const b = card || await render();
      if (!b) { setDone('failed'); return; }
      const r = await saveBlob(b, name, anonId);
      setDone(r);
      if (r !== 'failed') setSaved(true);
    } finally { setBusy(false); }
  };
  // Sending: file if the platform takes files, otherwise the link as text
  // (desktop Chrome, and Android browsers that refuse image/png), otherwise say
  // so and leave the copy button as the way out. Never a dead button.
  const shareIt = async () => {
    setBusy(true);
    try {
      const b = card;
      const r = b ? await shareFile(b, name, anonId) : 'unsupported';
      if (r === 'shared') { setDone('shared'); setSaved(true); return; }
      if (r === 'cancelled') { setDone(''); return; }
      if (await shareText(`${t.cardCaption}\n${anonId}\n${link}`, anonId)) {
        setDone('sharedLink'); setSaved(true); return;
      }
      await copy();
      setDone('shareNo');
    } finally { setBusy(false); }
  };
  const cont = () => { if (!saved && !nudge) { setNudge(true); return; } onDone?.(); };
  return (
    <div className="keep">
      {!compact && <div className="keep-head"><b>! {t.keepSafeTitle}</b></div>}
      <div className="save-grid">
        <div className="save-qr" ref={boxRef}><QRCodeSVG value={link} size={180} marginSize={2} /></div>
        <div className="save-facts">
          <label>{t.yourId}</label>
          <div className="mono big-id">{anonId}</div>
          {pin && <><label>{t.pinYour}</label><div className="big-pin">{pin}</div></>}
        </div>
      </div>
      <ol className="keep-steps">
        <li>{t.keepStep1.replace(/^1\.\s*/, '')}</li>
        <li>{t.keepStep2.replace(/^2\.\s*/, '')}</li>
        <li>{t.keepStep3.replace(/^3\.\s*/, '')}</li>
      </ol>
      <div className="btnrow keep-actions">
        <button className="primary" onClick={save} disabled={busy}>
          {plat === 'ios' ? t.saveToPhotos : t.saveToGallery}
        </button>
        {(canShareFiles() || canShareText()) &&
          <button onClick={shareIt} disabled={busy}>{t.shareFile}</button>}
        <button onClick={copy}>{copied ? t.copied : t.copyLink}</button>
        <button onClick={() => window.print()}>{t.printBtn}</button>
      </div>
      {done && (
        <p className={done === 'failed' ? 'err' : 'ok'}>
          {done === 'saved' ? (plat === 'android' ? t.savedToDownloads : t.savedToDevice)
            : done === 'shared' ? t.savedShared
            : done === 'sharedLink' ? t.sharedLinkOnly
            : done === 'shareNo' ? t.shareUnavailable
            : t.saveFailed}
        </p>
      )}
      <div className="linkrow"><span className="mono linktext">{link}</span></div>
      {onDone && (
        <>
          {nudge && !saved && (
            <div className="nudge">
              <p className="err">{t.notSavedWarn}</p>
              <button className="primary wide" onClick={save} disabled={busy}>{t.saveNow}</button>
            </div>
          )}
          <button className={`wide ${saved ? 'primary' : ''}`} onClick={cont}>{doneLabel || t.savedBtn}</button>
        </>
      )}
    </div>
  );
}

// One-stop registration: pick a PIN (or take a suggested one) and the case
// exists. No welcome screen, no second step, no separate "choose PIN" branch.
function NewCase({ t, onBack, onHave, onDone, onHelper }: { t: Record<string, string>; onBack?: () => void; onHave?: () => void; onDone: (s: Session) => void; onHelper?: () => void }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{ anon_id: string; token: string; pin: string; rejoin_key: string } | null>(null);
  const create = async (chosen: string) => {
    if (chosen.length !== 6) return;
    setBusy(true); setErr('');
    try {
      // Anti-sybil proof of work: about a second for one person, prohibitive
      // for someone trying to create hundreds of cases from the same place.
      const pow = await solvePow();
      const r = await fetch('/api/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...deviceHeaders() },
        body: JSON.stringify({ pin: chosen, ...(pow || {}) }),
      });
      const d = await r.json();
      if (!r.ok) { setErr(errMsg(t, d)); return; }
      setRes(d); saveSession(d, d.rejoin_key);
    } catch { setErr(t.offline); } finally { setBusy(false); }
  };
  if (res) {
    return (
      <div className="card center-card">
        <KeepCard t={t} anonId={res.anon_id} pin={res.pin} rejoinKey={res.rejoin_key} onDone={() => onDone(res)} />
      </div>
    );
  }
  return (
    <div className="card center-card">
      <h3>{t.entryNew}</h3>
      <p className="hint">{t.newCaseHint}</p>
      <label>{t.pinPick}</label>
      <PinPad value={pin} onChange={v => { setPin(v); setErr(''); }} onDone={create} />
      <button className="primary wide" disabled={busy || pin.length !== 6} onClick={() => create(pin)}>{busy ? t.powWait : t.createBtn}</button>
      {busy && <p className="hint">{t.powHint}</p>}
      <div className="btnrow" style={{ justifyContent: 'center' }}>
        <button onClick={() => setPin(String(Math.floor(Math.random() * 1e6)).padStart(6, '0'))}>{t.pinSuggest}</button>
        {onBack && <button className="ghost" onClick={onBack}>{t.back}</button>}
      </div>
      {err && <p className="err">{err}</p>}
      {onHave && (
        <div className="alt-path">
          <span>{t.entryHave}</span>
          <button onClick={onHave}>{t.rejoinTitle}</button>
        </div>
      )}
      {/* Advisers land on this screen too, and they do not want a case of
          their own — they want to open somebody else's with a share code. */}
      {onHelper && (
        <div className="alt-path">
          <span>{t.helperBtn}</span>
          <button onClick={onHelper}>{t.helperOpen}</button>
        </div>
      )}
    </div>
  );
}

// Unlock: the case token lives on this device, but opening it still requires
// the PIN. Without this, "My case" was the one door with no lock while the
// invite/rejoin doors both asked for a PIN.
function Unlock({ t, anonId, token, onOpen, onSwitch }: {
  t: Record<string, string>; anonId: string; token: string; onOpen: () => void; onSwitch: () => void;
}) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [noPin, setNoPin] = useState(false);

  const submit = async (p: string) => {
    if (p.length !== 6) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Case-Token': token },
        body: JSON.stringify({ anon_id: anonId, pin: p }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setPin(''); setErr(r.status === 429 ? t.pinLocked : t.pinWrong); return; }
      if (d.no_pin) setNoPin(true);
      markUnlocked(anonId); onOpen();
    } catch { setErr(t.offline); } finally { setBusy(false); }
  };

  // Offline: no server round trip is possible, so the local session opens the
  // case (the data is on this device anyway) — the lock is a privacy screen,
  // not a second authentication factor for the data already downloaded.
  useEffect(() => {
    if (!navigator.onLine) { markUnlocked(anonId); onOpen(); }
  }, [anonId, onOpen]);

  return (
    <div className="card center-card">
      <h3>{t.lockTitle}</h3>
      <p className="hint">{t.lockHint}</p>
      <div className="mono big-id" style={{ textAlign: 'center' }}>{anonId}</div>
      <PinPad value={pin} onChange={v => { setPin(v); setErr(''); }} onDone={submit} />
      <button className="primary wide" disabled={busy || pin.length !== 6} onClick={() => submit(pin)}>{t.unlockBtn}</button>
      {noPin && <p className="hint">{t.lockNoKey}</p>}
      {err && <p className="err">{err}</p>}
      <div className="btnrow" style={{ justifyContent: 'center' }}>
        <button className="ghost" onClick={onSwitch}>{t.lockSwitch}</button>
      </div>
    </div>
  );
}

// Rejoin: link / camera QR / screenshot QR, always followed by the 6-digit PIN.
function Rejoin({ t, presetKey, onBack, onNew, onDone }: { t: Record<string, string>; presetKey?: string; onBack: () => void; onNew?: () => void; onDone: (s: Session) => void }) {
  const [key, setKey] = useState(presetKey || localStorage.getItem('rejoin_key') || '');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [paste, setPaste] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => () => stopRef.current?.(), []);

  const acceptText = (text: string): boolean => {
    const p = parseRejoin(text);
    if (p.legacy) { saveSession(p.legacy); onDone(p.legacy); return true; } // old QR: id+token, no PIN needed
    if (p.key) { setKey(p.key); setErr(''); return true; }
    return false;
  };

  const startCam = async () => {
    setErr(''); setScanning(true);
    // wait a tick so the <video> is mounted
    setTimeout(async () => {
      try {
        if (!videoRef.current) return;
        stopRef.current = await scanCamera(videoRef.current, text => { setScanning(false); acceptText(text); });
      } catch { setScanning(false); setErr(t.rejoinCamErr); }
    }, 50);
  };
  const stopCam = () => { stopRef.current?.(); stopRef.current = null; setScanning(false); };

  const onFile = async (f: File) => {
    setErr('');
    const text = await decodeQrFile(f);
    if (!text || !acceptText(text)) setErr(t.rejoinNoQr);
  };

  const submit = async (p: string) => {
    if (!key || p.length !== 6) return;
    setBusy(true); setErr('');
    const r = await fetch('/api/rejoin', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, pin: p }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) {
      setPin('');
      setErr(r.status === 429 ? t.pinLocked : t.pinWrong);
      return;
    }
    saveSession(d, key);
    onDone(d);
  };

  return (
    <div className="card center-card">
      <h3>{t.rejoinTitle}</h3>
      <p className="hint">{key ? t.pinEnter : t.scanFirst}</p>
      {!key && (
        <>
          {scanning ? (
            <div className="cam-wrap">
              <video ref={videoRef} className="cam" muted />
              <button onClick={stopCam} aria-label={t.close}><CloseIcon /></button>
            </div>
          ) : (
            <div className="btnrow rejoin-src">
              <button className="primary" onClick={startCam}>{t.rejoinScan}</button>
              <label className="filebtn">
                {t.rejoinUpload}
                <input type="file" accept="image/*" hidden onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
              </label>
            </div>
          )}
          <label>{t.rejoinPaste}</label>
          <div className="linkrow">
            <input className="mono" value={paste} onChange={e => setPaste(e.target.value)} placeholder="https://…#?rejoin=…" />
            <button disabled={!paste} onClick={() => { if (!acceptText(paste)) setErr(t.rejoinNoQr); }}>OK</button>
          </div>
        </>
      )}
      {key && (
        <>
          <label>{t.pinEnter}</label>
          <PinPad value={pin} onChange={v => { setPin(v); setErr(''); }} onDone={submit} />
          {busy && <p className="hint">…</p>}
        </>
      )}
      {err && <p className="err">{err}</p>}
      <div className="btnrow" style={{ justifyContent: 'center' }}>
        {key && !presetKey
          ? <button className="ghost" onClick={() => { setKey(''); setPin(''); setErr(''); }}>{t.back}</button>
          : <button className="ghost" onClick={onBack}>{t.back}</button>}
      </div>
      <details className="lost">
        <summary>{t.lostTitle}</summary>
        <p className="hint">{t.lostBody}</p>
        {onNew && <button className="wide" onClick={onNew}>{t.entryNew} — {t.createBtn}</button>}
      </details>
    </div>
  );
}

// Claim a pre-printed invite sticker: choose a PIN, case is created, and the
// printed QR itself becomes the personal rejoin QR (keep the sticker!).
function ClaimInvite({ t, inviteKey, onRejoin, onDone }: { t: Record<string, string>; inviteKey: string; onRejoin: () => void; onDone: (s: Session) => void }) {
  const [state, setState] = useState<'checking' | 'fresh' | 'used' | 'bad'>('checking');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{ anon_id: string; token: string; pin: string; rejoin_key: string } | null>(null);
  useEffect(() => {
    fetch(`/api/invite/${encodeURIComponent(inviteKey)}`).then(async r => {
      if (!r.ok) return setState('bad');
      const d = await r.json();
      setState(d.claimed ? 'used' : 'fresh');
    }).catch(() => setState('bad'));
  }, [inviteKey]);
  const claim = async (p: string) => {
    setBusy(true); setErr('');
    const r = await fetch('/api/invite/claim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: inviteKey, pin: p }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setErr(errMsg(t, d)); if (r.status === 409) setState('used'); return; }
    saveSession(d, d.rejoin_key);
    setRes(d);
  };
  if (state === 'checking') return <div className="card center-card"><p className="hint">…</p></div>;
  if (state === 'bad') return <div className="card center-card"><p className="err">{t.inviteBad}</p></div>;
  if (state === 'used') {
    // already activated: same QR + PIN = rejoin
    return (
      <div className="card center-card">
        <p className="hint">{t.inviteUsed}</p>
        <button className="primary wide" onClick={onRejoin}>{t.rejoinTitle}</button>
      </div>
    );
  }
  if (res) {
    return (
      <div className="card center-card">
        <KeepCard t={t} anonId={res.anon_id} pin={res.pin} rejoinKey={res.rejoin_key} onDone={() => onDone(res)} />
        <p className="hint">{t.inviteHint}</p>
      </div>
    );
  }
  return (
    <div className="card center-card">
      <h3>{t.inviteTitle}</h3>
      <p className="hint">{t.inviteHint}</p>
      <label>{t.pinYour}</label>
      <PinPad value={pin} onChange={v => { setPin(v); setErr(''); }} onDone={claim} />
      <button className="primary wide" disabled={busy || pin.length !== 6} onClick={() => claim(pin)}>{t.inviteClaim}</button>
      <div className="btnrow" style={{ justifyContent: 'center' }}>
        <button onClick={() => setPin(String(Math.floor(Math.random() * 1e6)).padStart(6, '0'))}>{t.pinSuggest}</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

// "My key" panel inside the case: shows the QR/link to keep, lets the owner
// change the PIN without invalidating the QR they already photographed, and
// (deliberately behind a confirm) replace the QR if it was lost or seen.
function MyKey({ t, anonId, token, onSwitch }: { t: Record<string, string>; anonId: string; token: string; onSwitch: () => void }) {
  const [rejoinKey, setRejoinKey] = useState(localStorage.getItem('rejoin_key') || '');
  const [pin, setPin] = useState('');
  const [changing, setChanging] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const call = async (body: any) => {
    setBusy(true); setMsg('');
    const r = await fetch('/api/pin', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Case-Token': token },
      body: JSON.stringify({ anon_id: anonId, ...body }),
    });
    setBusy(false);
    if (!r.ok) { setMsg(errMsg(t, await r.json())); return null; }
    return r.json();
  };
  const changePin = async (p: string) => {
    const d = await call({ pin: p });
    if (!d) return;
    setPin(''); setChanging(false); setMsg(t.pinChanged);
  };
  const newLink = async () => {
    if (!confirm(t.newLinkConfirm)) return;
    const d = await call({ new_link: true, ...(pin.length === 6 ? { pin } : {}) });
    if (!d) return;
    localStorage.setItem('rejoin_key', d.rejoin_key);
    setRejoinKey(d.rejoin_key); setPin(''); setChanging(false); setMsg(`${t.newLinkDone} ${t.pinYour}: ${d.pin}`);
  };
  return (
    <div className="keypanel">
      <h3>{t.accessTitle}</h3>
      <p className="hint">{t.accessHint}</p>
      {/* This visit arrived with the key in the query string, which means it was
          sent to the server and may sit in a log or a proxy cache we do not
          control. Newer links keep it in the fragment, which is never sent. We
          cannot un-send it, so we say so and point at the fix that already
          exists one button down: a fresh link retires the old key. */}
      {credsCameFromQuery && <p className="warn">{t.oldLinkWarn}</p>}
      {rejoinKey
        ? <KeepCard t={t} anonId={anonId} rejoinKey={rejoinKey} compact />
        : <p className="hint">{t.rejoinHint}</p>}
      {!changing ? (
        <div className="btnrow">
          <button onClick={() => setChanging(true)}>{t.changePin}</button>
          <button onClick={newLink} disabled={busy}>{t.newLinkBtn}</button>
          <button onClick={onSwitch}>{t.rejoinTitle}</button>
        </div>
      ) : (
        <>
          <label>{t.pinNew}</label>
          <PinPad value={pin} onChange={setPin} onDone={changePin} />
          <p className="hint">{t.pinSame}</p>
          <div className="btnrow">
            <button className="primary" disabled={busy || pin.length !== 6} onClick={() => changePin(pin)}>{t.pinKeep}</button>
            <button className="ghost" onClick={() => { setChanging(false); setPin(''); }}>{t.back}</button>
          </div>
        </>
      )}
      {msg && <p className={msg === t.pinChanged || msg.startsWith(t.newLinkDone) ? 'ok' : 'err'}>{msg}</p>}
    </div>
  );
}

function MyCase({ t, route, presetId, rejoinKey, inviteKey, onHelper }: { t: Record<string, string>; route: string[]; presetId?: string; rejoinKey?: string; inviteKey?: string; onHelper?: () => void }) {
  const [anonId, setAnonId] = useState(presetId || localStorage.getItem('anon_id') || '');
  const [token, setToken] = useState(rejoinKey || inviteKey ? '' : localStorage.getItem('token') || '');
  // No welcome screen: new people land straight on "pick a PIN", returning
  // people are one tap away. Registration is a single step. A case stored on
  // this device opens through the PIN lock first ('locked'), so the device
  // alone is never enough — same rule as the invite and rejoin paths.
  const [mode, setMode] = useState<'new' | 'rejoin' | 'invite' | 'locked' | 'case'>(
    inviteKey ? 'invite' : rejoinKey ? 'rejoin'
      : localStorage.getItem('token')
        ? (isUnlocked(localStorage.getItem('anon_id') || '') ? 'case' : 'locked')
        : 'new');
  const [status, setStatus] = useState('reception');
  const [centerId, setCenterId] = useState('');
  const [note, setNote] = useState('');
  // GPS is on by default and stays on unless the person deliberately turns it
  // off: the position is what makes "I was held here on that day" provable, and
  // it is never public. The opt-out is deliberate and remembered, because
  // someone who has a reason to hide their location has it every day.
  const [useGps, setUseGps] = useState(() => localStorage.getItem('gps_off') !== '1');
  const setGpsOn = (on: boolean) => {
    setUseGps(on);
    if (on) localStorage.removeItem('gps_off'); else localStorage.setItem('gps_off', '1');
  };
  const [centers, setCenters] = useState<Center[]>([]);
  const [msg, setMsg] = useState('');
  const [share, setShare] = useState('');
  const [hist, setHist] = useState<any[]>([]);
  const [chain, setChain] = useState<null | boolean>(null);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [apptTitle, setApptTitle] = useState('');
  const [apptDue, setApptDue] = useState('');
  const [codes, setCodes] = useState<any[]>([]);
  const [trust, setTrust] = useState<Trust | null>(null);
  // How many times this person has checked in. Drives the walkthrough: the
  // second check-in is the moment the "this repeats" message has landed.
  const [checkins, setCheckins] = useState(0);
  const [showHow, setShowHow] = useState(false);
  // The screen inside the case is the second hash segment, so "#/mycase/docs"
  // is a bookmark someone can put on their home screen. It is only a screen
  // name — nothing in the hash identifies a case, and the PIN lock still runs
  // first, so a bookmarked deep link opens the unlock screen and then the
  // screen that was asked for.
  const view: View = (VIEWS as string[]).includes(route[1]) ? route[1] as View : 'home';
  const setView = (v: View, replace = false) => navigate(v === 'home' ? '/mycase' : '/mycase/' + v, replace);
  const [famCount, setFamCount] = useState(0);
  const [docMsg, setDocMsg] = useState('');
  // Phones get the label, desktop gets the sentence. Same string key plus
  // "Long": one screen of words on a 360px display is a wall, on a 1280px one
  // it is the explanation people would otherwise have to guess.
  const roomy = useMedia('(min-width: 640px)');
  // Wide screens get the history as a horizontal rail, and then it must read
  // chronologically — left to right is a journey, newest-first is a log. The
  // narrow list keeps newest-first, because on a phone "what happened last"
  // has to be the first thing under your thumb.
  const rail = useMedia('(min-width: 900px)');
  const tx = (k: string) => (roomy && t[k + 'Long']) || t[k];
  const [howDismissed, setHowDismissed] = useState(() => localStorage.getItem('how_seen') === '1');
  const bumpCheckins = () => setCheckins(n => n + 1);
  // The owner sees how their own case is counted publicly, and what makes it
  // count: checking in on several days. No shaming, just the rule made visible.
  useEffect(() => {
    if (mode !== 'case' || !anonId) return;
    fetch('/api/me/audit', { headers: hdrs }).then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return;
      setTrust(d.trust);
      setCheckins((d.events || []).filter((e: any) => e.kind === 'checkin').length);
    }).catch(() => {});
  }, [mode, anonId]);
  useEffect(() => { fetch('/api/centers').then(r => r.json()).then(setCenters); }, []);
  // The history is fetched as soon as the case is open, so "did that work?"
  // is answered by looking down the page rather than by pressing something.
  useEffect(() => { if (mode === 'case' && anonId && token) loadHist(); /* eslint-disable-next-line */ }, [mode, anonId, token]);
  useEffect(() => { if (anonId && token) { localStorage.setItem('anon_id', anonId); localStorage.setItem('token', token); } }, [anonId, token]);
  const hdrs = { 'Content-Type': 'application/json', 'X-Case-Token': token };
  const ready = !!(anonId && token);

  // One shared position for the whole form: the check-in attaches it, and the
  // facility picker uses it to work out where the person actually is. Asking
  // the phone twice would mean two permission prompts and two GPS warm-ups.
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  // `fresh` is what "try my location again" needs: a cached fix is exactly the
  // wrong answer for someone who just walked out of the building, or whose first
  // fix came off a wifi lookup in the wrong town. Without it the retry button
  // re-ran the match against the same coordinates and looked broken.
  const locate = async (fresh = false): Promise<{ lat: number; lon: number } | null> => {
    if (!navigator.geolocation) return null;
    try {
      const p = await new Promise<GeolocationPosition>((ok, no) =>
        navigator.geolocation.getCurrentPosition(ok, no,
          { timeout: fresh ? 15000 : 8000, maximumAge: fresh ? 0 : 60000, enableHighAccuracy: fresh }));
      // Rounded here, at the only point where a precise fix exists, so no other
      // part of the app can leak what it never receives (~110 m, see geo.ts).
      //
      // The phone offers metres. The purpose is "which facility, on which day",
      // and facilities are matched at 900 m -- so metre precision is not
      // evidence, it is a floor plan. It would record which building and which
      // wing, and on a bad day that someone slept at a particular address,
      // visited a clinic, or sat in a lawyer's office. None of that strengthens
      // the person's case, and all of it would be in the file if their case is
      // ever opened by someone else.
      const v = coarse({ lat: p.coords.latitude, lon: p.coords.longitude });
      setPos(v);
      return v;
    } catch { return null; }
  };

  // Note that there is no longer a function that hands a position to a request.
  // The location is used on this device to name the facility and is then dropped;
  // see the comment on `checkin` below.

  // A check-in has to *land* somewhere visible. Sending it produces a receipt
  // (what was recorded, when) and pushes the entry into the history below,
  // which is loaded and open from the start instead of hiding behind a "Load"
  // button. Confirmation people can see beats confirmation people must trust.
  const [sending, setSending] = useState(false);
  const [receipt, setReceipt] = useState<null | {
    status: string; center?: string | null; ts: string; gps: boolean; queued: boolean;
  }>(null);
  // The Art. 17 receipt, once a case has been erased in this session.
  const [erased, setErased] = useState<null | {
    ts: string; docs_destroyed: number; appts_destroyed: number;
    codes_revoked: number; events_sealed: number;
  }>(null);
  const [newSeq, setNewSeq] = useState<number | undefined>(undefined);
  const histRef = useRef<HTMLDivElement>(null);

  const checkin = async () => {
    if (sending) return;
    setSending(true);
    setMsg(''); setReceipt(null); setNewSeq(undefined);
    // Coordinates are not sent. A check-in records the facility, the status and
    // the time -- and the facility is worked out on this device (geo.ts) from a
    // position that never leaves it.
    //
    // Dropping the coordinates costs the record nothing it actually had. A
    // self-reported lat/lon is not independent corroboration: it is this phone
    // saying where this phone was, which is exactly what picking the facility
    // already says. What it did do was turn every check-in into a permanent
    // location history of a person who is often obliged to be somewhere -- the
    // single most dangerous thing in the database, and the thing an authority,
    // a landlord or an abusive relative would most want out of it.
    //
    // So the "attach my location" switch now means: use it here, on this phone,
    // to fill in the facility. If the person is somewhere we do not know, they
    // can propose the facility (a deliberate, public act) or write a note.
    const ensureFix = useGps && !centerId ? await locate() : pos;
    const body = { anon_id: anonId, status, center_id: centerId ? Number(centerId) : null, note: note || null };
    const centerName = centers.find(c => String(c.id) === centerId)?.name || null;
    const shown = { status, center: centerName, gps: !!(useGps && (ensureFix || centerId)) };
    try {
      const r = await fetch('/api/checkin', { method: 'POST', headers: hdrs, body: JSON.stringify(body) });
      if (r.status === 503 && (await r.clone().json().catch(() => ({}))).error === 'offline') throw new Error('offline');
      if (!r.ok) { setMsg(errMsg(t, await r.json())); return; }
      const d = await r.json().catch(() => ({} as any));
      bumpCheckins(); setNote('');
      setReceipt({ ...shown, ts: d.ts || new Date().toISOString(), queued: false });
      setNewSeq(d.seq);
      loadHist();
      // Back to the top of the case, where the receipt and "what now" live.
      // Staying on the form was the bug: on Android nothing visibly moved.
      setView('home', true); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // offline: queue locally, replayed automatically when back online. The
      // receipt still appears — saying nothing is what made people tap again.
      enqueue({ path: '/api/checkin', body, token });
      bumpCheckins(); setNote('');
      setReceipt({ ...shown, ts: new Date().toISOString(), queued: true });
      setView('home', true); window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally { setSending(false); }
  };

  // Files go to the phone's own storage, not to a new tab with the token in
  // the URL: on Android an opened tab full of JSON is not something anyone can
  // hand to a lawyer, and the token would sit in the browser history.
  const downloadIcs = () =>
    saveUrl('/api/me/appointments/calendar.ics', `${anonId}-appointments.ics`,
      { 'X-Case-Token': token }, anonId).catch(() => setMsg(t.saveFailed));

  // Printable one-pager: rejoin QR (works with memorized PIN), open appointments,
  // verification URL. For people without a reliable phone — the printed sheet
  // plus the 6-digit PIN alone recovers the case on any borrowed phone.
  const printSheet = () => {
    const qr = document.getElementById('case-qr')?.outerHTML || '';
    const rejoinKey_ = localStorage.getItem('rejoin_key');
    const link = rejoinKey_ ? credLink('rejoin', rejoinKey_) : caseLink(anonId);
    const open_ = appts.filter(a => !a.done);
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>${anonId}</title><style>
      body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;color:#111}
      h1{font-size:20px} .mono{font-family:ui-monospace,monospace}
      table{border-collapse:collapse;width:100%;margin-top:8px}
      td,th{border:1px solid #999;padding:6px 8px;text-align:left;font-size:13px}
      .foot{margin-top:24px;font-size:11px;color:#555}
      .pinbox{border:2px solid #111;border-radius:8px;padding:8px 14px;display:inline-block;margin-top:8px;font-size:13px}
      svg{margin-top:12px}</style></head><body>
      <h1>[rs] refugeestatus.eu — ${t.printBtn}</h1>
      <p>${t.anonId}: <b class="mono">${anonId}</b></p>
      ${qr}
      <p class="mono">${link}</p>
      ${rejoinKey_ ? `<div class="pinbox">${t.pin}: _ _ _ _ _ _ — ${t.pinRemember}</div>` : ''}
      <h2>${t.appointments}</h2>
      <table><tr><th>${t.apptTitlePh}</th><th>${t.date}</th></tr>
      ${open_.map(a => `<tr><td>${a.title}</td><td>${new Date(a.due_ts).toLocaleString()}</td></tr>`).join('') || '<tr><td colspan=2>—</td></tr>'}
      </table>
      <p class="foot">${t.verify}: ${location.origin}/api/audit/${anonId}<br>${t.privacy}</p>
      </body></html>`);
    w.document.close(); w.focus(); w.print();
  };

  const [docType, setDocType] = useState('bescheid');
  const [uploading, setUploading] = useState(false);
  // Art. 9 GDPR consent gate (see Consent9 above for why it looks like that).
  // `docConsent` is the stored answer; `c9open` re-opens the same notice on
  // demand so it can be re-read and withdrawn. Nothing about either is sent to
  // the server.
  const [docConsent, setDocConsent] = useState(
    () => localStorage.getItem('doc_consent') === '1');
  const [c9open, setC9open] = useState(false);
  const pickRef = useRef<HTMLLabelElement>(null);
  const acceptDocConsent = () => {
    localStorage.setItem('doc_consent', '1');
    setDocConsent(true); setC9open(false);
    // The next thing to do is now a different control in a different place, so
    // move the focus to it: with a screen reader or a keyboard, an unannounced
    // swap is a dead end, and on a phone it is one more thing to hunt for.
    requestAnimationFrame(() => pickRef.current?.focus());
  };
  const withdrawDocConsent = () => {
    if (!confirm(t.doc9WithdrawConfirm)) return;
    localStorage.removeItem('doc_consent');
    setDocConsent(false); setC9open(false); setDocMsg(''); setMsg('');
  };

  const upload = async (f: File) => {
    // Belt and braces: the picker is not rendered at all without consent, but an
    // upload path that could ever run without it is the one bug in this file
    // that would be a legal problem rather than a visual one.
    if (!docConsent) { setC9open(true); return; }
    setMsg(''); setDocMsg('');
    // 5 MB is the server's limit; failing here costs one alert instead of
    // uploading megabytes over a shared hotspot to be told no.
    if (f.size > 5 * 1024 * 1024) { setMsg(t.e_max_5mb); return; }
    setUploading(true);
    try { await sendDoc(f); } catch { setMsg(t.e_offline); } finally { setUploading(false); }
  };
  const sendDoc = async (f: File) => {
    // Camera photos carry the GPS fix and capture time inside the file (EXIF).
    // Stripped here, on the device — "no coordinates are stored" must hold for
    // the inside of the blobs too, not only for our columns. Non-JPEGs pass
    // through unchanged.
    const buf = stripJpegMeta(await f.arrayBuffer());
    const b64 = btoa(new Uint8Array(buf).reduce((s, b) => s + String.fromCharCode(b), ''));
    const r = await fetch('/api/document', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, name: f.name, mime: f.type, data: b64, doc_type: docType }) });
    if (r.ok) { const d = await r.json().catch(() => ({} as any)); setDocMsg(t.docSaved); setNewSeq(d.seq); loadHist(); }
    else setMsg(errMsg(t, await r.json()));
  };

  const consent = async () => {
    const r = await fetch('/api/consent', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId }) });
    if (r.ok) { setShare((await r.json()).code); loadCodes(); }
  };

  const loadCodes = async () => {
    const r = await fetch('/api/me/consents', { headers: hdrs });
    // Only the key list is taken from here. Who read the case comes out of the
    // chain (see accessEvents): the same facts, but from the record that cannot
    // be edited, so the screen showing them can honestly say so.
    if (r.ok) { const d = await r.json(); setCodes(d.consents); }
  };

  const revoke = async (code: string) => {
    await fetch('/api/consent/revoke', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, code }) });
    loadCodes();
  };

  const loadHist = async () => {
    const r = await fetch('/api/me/case', { headers: hdrs });
    if (r.ok) setHist((await r.json()).events); else setMsg(errMsg(t, await r.json()));
    const a = await fetch('/api/me/audit', { headers: hdrs });
    if (a.ok) setChain((await a.json()).chain_intact);
    // The home screen shows counts, so the household size is fetched here too
    // rather than only while the family card happens to be on screen.
    fetch('/api/me/family', { headers: { 'X-Case-Token': token } })
      .then(x => x.ok ? x.json() : null)
      .then(d => setFamCount(d?.members?.length || 0)).catch(() => {});
    loadAppts(); loadCodes();
  };

  const loadAppts = async () => {
    const r = await fetch('/api/me/appointments', { headers: hdrs });
    if (r.ok) setAppts(await r.json());
  };

  const addAppt = async () => {
    if (!apptTitle || !apptDue) return;
    const r = await fetch('/api/appointment', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, title: apptTitle, due_ts: new Date(apptDue).toISOString() }) });
    if (r.ok) { setApptTitle(''); setApptDue(''); loadAppts(); }
  };

  const doneAppt = async (id: number) => {
    await fetch('/api/appointment/done', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, id }) });
    loadAppts();
  };

  const exportCase = () =>
    saveUrl('/api/me/export', `${anonId}-export.json`,
      { 'X-Case-Token': token }, anonId).catch(() => setMsg(t.saveFailed));

  // "only you can open them" is a promise that needs a way to open them.
  const openDoc = (seq: number, name: string) =>
    saveUrl(`/api/me/case/doc/${seq}`, name || `${anonId}-${seq}`,
      { 'X-Case-Token': token }, anonId).catch(() => setMsg(t.saveFailed));

  const erase = async () => {
    if (!confirm(t.eraseConfirm)) return;
    const r = await fetch('/api/erase', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId }) });
    if (!r.ok) return setMsg(errMsg(t, await r.json()));
    // The receipt is the point of the whole mechanism: "deleted" is a claim,
    // "the key is destroyed and here is what went with it" is an answer. People
    // erasing a case are often doing it because they are afraid of something
    // concrete, and they deserve to see that it took effect.
    setErased(await r.json());
    setMsg('');
    setHist([]); setShare(''); setCodes([]);
    // The server has destroyed the key; now destroy the copies on this device.
    // Without this, the offline queue would still hold the notes the person typed
    // AND their token, and would cheerfully replay them into the case they just
    // erased. The token and rejoin key go too: the case is a tombstone now, so
    // keeping the way back in is only a way back to nothing.
    await wipeLocal();
    // The token goes; anonId stays in memory only so the receipt can show which
    // case this was and the public erasure receipt (/api/erasure/<ID>) can be
    // looked up. It is not written back to storage.
    setToken('');
  };

  const now = Date.now();
  const openSession = (s: Session) => { setAnonId(s.anon_id); setToken(s.token); setMode('case'); scrubUrl(); };

  if (mode === 'new') return <NewCase t={t} onHave={() => setMode('rejoin')} onDone={openSession} onHelper={onHelper} />;
  if (mode === 'locked') return <Unlock t={t} anonId={anonId} token={token} onOpen={() => setMode('case')} onSwitch={() => setMode('rejoin')} />;
  if (mode === 'rejoin') return <Rejoin t={t} presetKey={rejoinKey} onBack={() => setMode(token ? 'locked' : 'new')} onNew={() => setMode('new')} onDone={openSession} />;
  if (mode === 'invite') return <ClaimInvite t={t} inviteKey={inviteKey!} onRejoin={() => setMode('rejoin')} onDone={openSession} />;

  // Everything below the case header is one screen at a time. The old page put
  // the check-in form, papers, sharing, family and history on one endless
  // scroll: after tapping "Check in" on Android the receipt appeared far above
  // the fold, the page did not move, and people concluded nothing had happened
  // and tapped again. Now a check-in *returns you home*, where the top of the
  // screen says in one line when you last checked in.
  const go = (v: View) => { setView(v); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  // Home needs to answer "am I done?" before anything else, so it reads the
  // last check-in straight out of the history that is already loaded.
  const lastCheckin = hist.filter((e: any) => e.kind === 'checkin').slice(-1)[0];
  const docCount = hist.filter((e: any) => e.kind === 'document').length;
  const openAppts = appts.filter(a => !a.done).length;
  const liveCodes = codes.filter((c: any) => !c.revoked && Date.parse(c.expires_at) > now).length;
  // Read out of the chain rather than out of the server's access_log table, on
  // purpose: what the person is shown is the tamper-evident record, not a list
  // that could be edited. Newest first — the question is "recently?".
  // Plain consts, not useMemo: this sits below the mode early-returns, where a
  // hook would change call order between renders, and the filters are cheap.
  const accessEvents = hist.filter((e: any) => e.kind === 'access').slice().reverse();
  const ownHist = hist.filter((e: any) => e.kind !== 'access');

  // Header stays deliberately thin: the ID and two small controls. The QR/PIN
  // card moved into the hub as "My key" — on a 360px screen a big yellow key
  // card above the fold pushed the one thing people came for (did my check-in
  // land?) off the screen.
  const header = (
    <div className="case-head">
      <div><label>{t.anonId}</label><div className="mono big-id">{anonId}</div></div>
      <div className="btnrow head-actions">
        <button className="sm ghost" onClick={() => setShowHow(h => !h)} aria-label={t.howTitle}>?</button>
        {/* One tap to close the case again, e.g. before handing the phone over. */}
        <button className="sm ghost" onClick={() => { lockNow(); setMode('locked'); }}>{t.lockBtn}</button>
      </div>
    </div>
  );

  const back = (
    <button className="sm ghost backbtn" onClick={() => go('home')}>
      <BackIcon /> {t.backHome}
    </button>
  );

  if (view === 'home') return (
    <>
      <div className="card view-in case-home">
        {header}
        {/* The walkthrough sticks around until the person has actually checked
            in more than once — that is the moment they have understood that a
            check-in is a repeated act, not a registration. */}
        {(showHow || (!howDismissed && checkins < 2)) && (
          <HowCard t={t} checkins={checkins}
            onDone={() => { setShowHow(false); setHowDismissed(true); localStorage.setItem('how_seen', '1'); }} />
        )}
        {/* The one thing a returning person wants to know. */}
        {receipt
          ? <Receipt t={t} entry={receipt} queued={receipt.queued} onClose={() => setReceipt(null)} />
          : <LastCheckin t={t} tx={tx} entry={lastCheckin} />}

        <div className="btnrow">
          {/* Right after a check-in the loud green button must not be
              "check in again" — that is exactly the double-tap we are curing. */}
          <button className={`wide ${receipt ? '' : 'primary'}`} onClick={() => go('checkin')}>
            {lastCheckin || receipt ? t.checkinAgain : t.checkin}
          </button>
        </div>
        {/* The history is the product, so the last three entries are on the
            front screen. Deliberately NOT a swipeable strip here: anything you
            must know to swipe sideways is invisible to someone who has never
            been taught that gesture. Three rows, all visible, and one obvious
            button for the rest.
            Access entries are left out of *this* list on purpose: three slots
            answer "what did I last do?", and a busy week with a lawyer would
            otherwise push the person's own record off their own home screen.
            They have their own line directly below, and the full history still
            holds everything in one order. */}
        {ownHist.length > 0 && (
          <div className="homerail">
            <div className="railhead">{t.hubHistory}</div>
            <Timeline events={[...ownHist].reverse().slice(0, 3)} t={t} newSeq={newSeq} />
            {hist.length > 3 && (
              <button className="sm ghost showall" onClick={() => go('history')}>
                {t.showAll} <ChevIcon />
              </button>
            )}
          </div>
        )}
        {/* The standing answer to "is anyone else reading this?". On the home
            screen and not buried in a settings page, because the people who most
            need to know are the least likely to go hunting for it. */}
        <AccessLine t={t} entries={accessEvents} onOpen={() => go('access')} />
        {msg && <p className={msg === t.erased ? 'ok' : 'err'}>{msg}</p>}
      </div>

      {/* "What else can I do here?" — spelled out, one tap each, with the
          current count so the answer to "did my upload arrive?" is on screen. */}
      <div className="card">
        <h3>{receipt ? t.nextTitle : t.hubTitle}</h3>
        <div className="hub">
          {/* Badges are bare numbers on purpose: "3" needs no plural rule in
              fourteen languages and is read faster than "3 documents saved". */}
          <HubTile onClick={() => go('docs')} i={0} title={t.hubDocs} sub={tx('hubDocsSub')}
            badge={docCount} icon={<DocIcon />} />
          <HubTile onClick={() => go('share')} i={1} title={t.hubShare} sub={tx('hubShareSub')}
            badge={liveCodes} icon={<ShareIcon />} />
          <HubTile onClick={() => go('appts')} i={2} title={t.hubAppts} sub={tx('hubApptsSub')}
            badge={openAppts} icon={<CalIcon />} />
          <HubTile onClick={() => go('family')} i={3} title={t.hubFamily} sub={tx('hubFamilySub')}
            badge={famCount} icon={<PeopleIcon />} />
          <HubTile onClick={() => go('history')} i={4} title={t.hubHistory} sub={tx('hubHistorySub')}
            badge={hist.length} icon={<ListIcon />} />
          <HubTile onClick={() => go('proof')} i={5} title={t.hubProof} sub={tx('hubProofSub')}
            icon={<ShieldIcon />} />
          <HubTile onClick={() => go('access')} i={6} title={t.hubAccess} sub={tx('hubAccessSub')}
            badge={accessEvents.length} icon={<EyeIcon />} />
          <HubTile onClick={() => go('key')} i={7} title={t.hubKey} sub={tx('hubKeySub')}
            icon={<KeyIcon />} />
        </div>
        {receipt && (
          <div className="btnrow">
            <button className="ghost wide" onClick={() => setReceipt(null)}>{t.nextNothing}</button>
          </div>
        )}
      </div>
    </>
  );

  if (view === 'checkin') return (
    <div className="card view-in">
      {back}
      <h3>{tx('checkinTitle')}</h3>
      <label>{t.statusL}</label>
      <select value={status} onChange={e => setStatus(e.target.value)}>
        {STATUSES.map(s => <option key={s} value={s}>{t['st_' + s]}</option>)}
      </select>
      <CenterPicker t={t} centers={centers} setCenters={setCenters} value={centerId}
        onChange={setCenterId} useGps={useGps} pos={pos} locate={locate} anonId={anonId} token={token} />
      <label>{t.note}</label>
      <input value={note} onChange={e => setNote(e.target.value)} />
      <Toggle checked={useGps} onChange={setGpsOn}
        label={t.gpsTitle} sub={useGps ? t.gpsOn : t.gpsOff} />
      <p className="hint gps-why">{useGps ? tx('gpsWhy') : t.gpsOffWarn}</p>
      <div className="btnrow">
        {/* One label for this action, everywhere: "Check in". The old form
            said "Send check-in" on the button and "Saved" underneath, which
            read like two different things happening. */}
        <button className={`primary wide ${sending ? 'busy' : ''}`} onClick={checkin} disabled={!ready || sending}>
          {sending ? t.checkinSending : t.checkin}
        </button>
      </div>
      {msg && <p className="err">{msg}</p>}
      <div style={{ display: 'none' }}><QRCodeSVG id="case-qr" value={localStorage.getItem('rejoin_key') ? credLink('rejoin', localStorage.getItem('rejoin_key')!) : caseLink(anonId)} size={140} /></div>
    </div>
  );

  if (view === 'appts') return (
    <div className="card view-in">
      {back}
      <h3>{t.appointments}</h3>
      <div className="row">
        <div><input value={apptTitle} onChange={e => setApptTitle(e.target.value)} placeholder={t.apptTitlePh} /></div>
        <div><input type="datetime-local" value={apptDue} onChange={e => setApptDue(e.target.value)} /></div>
      </div>
      <div className="btnrow">
        <button onClick={addAppt} disabled={!ready || !apptTitle || !apptDue}>{t.apptAdd}</button>
        <button onClick={downloadIcs} disabled={!ready || !appts.some(a => !a.done)}>{t.icsBtn}</button>
        <button onClick={printSheet} disabled={!ready}>{t.printBtn}</button>
      </div>
      <p className="hint">{t.icsHint}</p>
      {appts.filter(a => !a.done).map(a => (
        <div key={a.id} className={`appt ${Date.parse(a.due_ts) < now ? 'appt-over' : ''}`}>
          <div>
            <b>{a.title}</b> — {fmtT(a.due_ts)}
            {Date.parse(a.due_ts) < now && <span className="overdue-flag"> {t.overdue}</span>}
          </div>
          <button className="sm" onClick={() => doneAppt(a.id)}>{t.apptDone}</button>
        </div>
      ))}
      {!appts.some(a => !a.done) && <p className="hint">{t.apptEmpty}</p>}
      <div style={{ display: 'none' }}><QRCodeSVG id="case-qr" value={localStorage.getItem('rejoin_key') ? credLink('rejoin', localStorage.getItem('rejoin_key')!) : caseLink(anonId)} size={140} /></div>
    </div>
  );

  if (view === 'docs') return (
    <div className="card view-in">
      {back}
      <h3>{t.hubDocs}</h3>
      <p className="hint">{tx('uploadDoc')}</p>
      {/* The kind of paper is asked before the consent notice is answered on
          purpose: it is a harmless dropdown, and having it above means the
          notice is the last thing between the person and the camera, not a
          detour they meet after they have already committed. */}
      <label htmlFor="doc-type">{t.docType}</label>
      <select id="doc-type" value={docType} onChange={e => setDocType(e.target.value)}>
        {['bescheid', 'ladung', 'verfahrensanordnung', 'zustellung', 'karte', 'sonstiges'].map(d =>
          <option key={d} value={d}>{t['dt_' + d]}</option>)}
      </select>
      {docConsent && !c9open ? (
        <>
          <Consent9Line t={t} onReview={() => setC9open(true)} />
          {/* A bare <input type=file> renders as a tiny grey "Choose File" that
              people do not recognise as tappable. This is a full-width labelled
              button; the input itself is the label's hidden child, so the native
              camera/file sheet still opens with one tap. tabIndex makes the
              label focusable, which is what lets consent hand the focus here. */}
          <label ref={pickRef} tabIndex={0} className={`filebtn wide ${uploading ? 'busy' : ''}`}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.currentTarget.querySelector('input')?.click();
              }
            }}>
            <span><CameraIcon /> {uploading ? t.docUploading : t.docPick}</span>
            <input type="file" accept="image/*,.pdf,application/pdf" disabled={uploading}
              onChange={e => {
                const f = e.target.files?.[0];
                e.target.value = '';   // same file twice in a row must still fire
                if (f) upload(f);
              }} />
          </label>
          <p className="hint">{t.docTypeHint}</p>
        </>
      ) : (
        <Consent9 t={t} mode={docConsent ? 'review' : 'gate'}
          onAccept={acceptDocConsent}
          onSkip={() => (docConsent ? setC9open(false) : navigate('/mycase'))}
          onWithdraw={withdrawDocConsent} />
      )}
      {docMsg && <p className="ok">{docMsg}</p>}
      {msg && <p className="err">{msg}</p>}
      <h3>{t.myDocs}</h3>
      {hist.filter((e: any) => e.kind === 'document').length
        ? <Timeline events={hist.filter((e: any) => e.kind === 'document').reverse()} t={t} newSeq={newSeq} onDoc={openDoc} />
        : <p className="hint">{t.docsEmpty}</p>}
      <div className="btnrow">
        <button onClick={exportCase} disabled={!ready}>{t.exportBtn}</button>
      </div>
    </div>
  );

  if (view === 'share') return (
    <div className="card view-in">
      {back}
      <h3>{t.shareTitle}</h3>
      <p className="hint">{tx('shareIntro')}</p>
      <div className="btnrow">
        <button className="primary wide" onClick={consent} disabled={!ready}>{t.shareBtn}</button>
      </div>
      {share && <div className="secret">{t.shareCode}: <b className="mono">{share}</b><br /><QRCodeSVG value={shareLink(anonId, share)} size={90} /><div className="hint">{t.shareCodeHint}</div></div>}
      {codes.length > 0 && (
        <>
          <h3>{t.myCodes}</h3>
          {/* Each key carries its own usage next to it. "This code has been used
              four times, last on Tuesday" is the fact that makes revoking a
              decision rather than a guess — and it is the same data as the
              timeline entries, counted from the same chain. */}
          {codes.map(c => {
            const used = accessEvents.filter((e: any) => e.access?.key_ref === c.key_ref);
            const live = !c.revoked && Date.parse(c.expires_at) > now;
            return (
              <div key={c.code} className={`keyrow ${live ? '' : 'dead'}`}>
                <span className="chip keyref mono">{c.key_ref || '—'}</span>
                <span className="keyrow-meta">
                  {/* The code itself stays readable here, and only here: this is
                      the screen whose job is handing it to a helper. Everywhere
                      else — timeline, export, chain — the key reference stands in
                      for it, because those travel. */}
                  <span className="keyrow-when mono">{c.code}</span>
                  <span className="keyrow-use">
                    {c.revoked ? t.revoked : live ? `→ ${fmt(c.expires_at)}` : t.keyExpired}
                    {' · '}
                    {used.length ? `${t.keyUsed} ${used.length}` : t.keyUnused}
                  </span>
                </span>
                {!c.revoked && <button className="sm" onClick={() => revoke(c.code)}>{t.revoke}</button>}
              </div>
            );
          })}
        </>
      )}
      {!codes.length && !share && <p className="hint">{t.codesEmpty}</p>}
      <div className="btnrow">
        <button className="ghost wide" onClick={() => go('access')}>{t.accessLog}</button>
      </div>
    </div>
  );

  // --- Who opened this case ---------------------------------------------------
  // The full list, one screen, in the order that answers the question. It is
  // built from the chain, so the "nothing can be quietly removed" line above it
  // is a statement about this very list rather than about a table somewhere else.
  if (view === 'access') return (
    <div className="card view-in">
      {back}
      <h3>{t.accessLog}</h3>
      <p className="hint">{tx('accIntro')}</p>
      {accessEvents.length === 0 ? (
        <div className="laststate none">
          <b>{t.accNobody}</b><span>{t.accNobodySub}</span>
        </div>
      ) : (
        <>
          {/* Per key first: "who", then "when", because people revoke keys, not
              individual reads. Tapping through to the timeline is one step away. */}
          <div className="keylist">
            {[...new Map(accessEvents.map((e: any) => [e.access?.key_ref || '—', e])).entries()]
              .map(([ref, last]: any) => {
                const n = accessEvents.filter((e: any) => (e.access?.key_ref || '—') === ref).length;
                const op = last.access?.via === 'operator';
                const code = codes.find((c: any) => c.key_ref === ref);
                return (
                  <div key={ref} className={`keyrow ${op ? 'op' : ''}`}>
                    <span className="chip keyref mono">{ref}</span>
                    <span className="keyrow-meta">
                      <span className="keyrow-when">{op ? t.accOperator : t.accHelper}</span>
                      {/* Date, not date-and-time: the exact minute is in the list
                          below, and a row that wraps is a row nobody finishes. */}
                      <span className="keyrow-use">{t.keyUsed} {n} · {fmt(last.ts)}</span>
                    </span>
                    {code && !code.revoked && (
                      <button className="sm" onClick={() => revoke(code.code)}>{t.revoke}</button>
                    )}
                  </div>
                );
              })}
          </div>
          {/* The operator's key cannot be revoked from here, and a disabled
              button pretending otherwise would be worse than saying so. */}
          {accessEvents.some((e: any) => e.access?.via === 'operator') && (
            <p className="hint">{t.accOperatorWhy}</p>
          )}
          <h3>{t.accWhen}</h3>
          <Timeline events={accessEvents} t={t} />
        </>
      )}
      <p className="hint accfoot">{t.accChain}</p>
    </div>
  );

  if (view === 'family') return (
    <>
      <div className="card view-in">{back}</div>
      <Family t={t} anonId={anonId} token={token} ready={ready} onCount={setFamCount} />
    </>
  );

  if (view === 'key') return (
    <div className="card view-in">
      {back}
      <h3>{t.hubKeyTitle}</h3>
      <MyKey t={t} anonId={anonId} token={token} onSwitch={() => setMode('rejoin')} />
      <div style={{ display: 'none' }}><QRCodeSVG id="case-qr" value={localStorage.getItem('rejoin_key') ? credLink('rejoin', localStorage.getItem('rejoin_key')!) : caseLink(anonId)} size={140} /></div>
      <div className="btnrow">
        <button onClick={printSheet} disabled={!ready}>{t.printBtn}</button>
      </div>
    </div>
  );

  if (view === 'proof') return (
    <>
      <div className="card view-in">{back}</div>
      <OfflineProof t={t} anonId={anonId} token={token} ready={ready} />
    </>
  );

  // history
  return (
    <div className="card view-in" ref={histRef}>
      {back}
      <div className="hist-head">
        <h3>{t.history}</h3>
        <button className="sm ghost" onClick={loadHist} disabled={!anonId}>{t.refresh}</button>
      </div>
      {chain !== null && <p className={`hist-chain ${chain ? 'ok' : 'err'}`}>{chain ? t.chainOk : t.chainBad}</p>}
      {trust && (
        <p className="hint trustline">
          {t.yourTrust}: <TrustChip t={t} tier={trust} />{' '}
          {trust === 'new' && t.yourTrustHint}
        </p>
      )}
      {hist.length > 0
        ? <Timeline events={rail ? [...hist] : [...hist].reverse()} t={t} newSeq={newSeq} onDoc={openDoc} rail={rail} />
        : <p className="hint">{t.histEmpty}</p>}
      <div className="btnrow">
        <button onClick={exportCase} disabled={!ready}>{t.exportBtn}</button>
      </div>
      {/* Destructive, so it lives at the bottom and stays visually quiet. */}
      <div className="btnrow hist-erase">
        <button className="sm ghost danger-text" onClick={erase} disabled={!ready}>{t.eraseBtn}</button>
      </div>
      {erased && <EraseReceipt t={t} d={erased} anonId={anonId} />}
    </div>
  );
}

// Family card: link the cases of people who travel together, without giving
// anyone power over anyone. Joining needs a code shown on one phone and typed
// on the other (so nobody is added in their absence), the list shows only what
// the public table shows anyway, and "leave" is one tap with no confirmation
// from the others — the escape hatch if a relative or smuggler turns hostile.
function Family({ t, anonId, token, ready, onCount }: { t: Record<string, string>; anonId: string; token: string; ready: boolean; onCount?: (n: number) => void }) {
  const [fam, setFam] = useState<any>(null);
  const [code, setCode] = useState('');
  const [entry, setEntry] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [child, setChild] = useState<any>(null);
  const H = { 'Content-Type': 'application/json', 'X-Case-Token': token };

  const load = async () => {
    if (!ready) return;
    const r = await fetch('/api/me/family', { headers: { 'X-Case-Token': token } });
    if (r.ok) { const d = await r.json(); setFam(d); onCount?.((d.members || []).length); }
  };
  useEffect(() => { load(); }, [anonId, ready]);

  const call = async (path: string, body: any = {}) => {
    setMsg(''); setBusy(true);
    try {
      const r = await fetch(path, { method: 'POST', headers: H, body: JSON.stringify({ anon_id: anonId, ...body }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(errMsg(t, d)); return null; }
      return d;
    } catch { setMsg(t.offline); return null; } finally { setBusy(false); }
  };

  const start = async () => { if (await call('/api/family/create')) load(); };
  const invite = async () => { const d = await call('/api/family/code'); if (d) { setCode(d.code); load(); } };
  const join = async () => { const d = await call('/api/family/join', { code: entry.toUpperCase() }); if (d) { setEntry(''); setFam(d); } };
  const leave = async () => {
    if (!confirm(t.famLeaveConfirm)) return;
    if (await call('/api/family/leave')) { setFam({ household_id: null, members: [] }); setCode(''); }
  };
  const addChild = async () => {
    setBusy(true); setMsg('');
    const pow = await solvePow();
    setBusy(false);
    const d = await call('/api/family/dependent', pow || {});
    if (d) { setChild(d); load(); }
  };
  const release = async (id: string) => {
    if (!confirm(t.famReleaseConfirm)) return;
    const d = await call('/api/family/release', { child: id });
    if (d) { setChild(d); load(); }
  };
  // Checking in for a small child: the same statuses as one's own check-in, but
  // the event goes into the child's chain marked as guardian-made.
  const checkinFor = async (id: string, status: string) => {
    if (await call('/api/family/checkin', { child: id, status })) { setMsg(t.sent); load(); }
  };

  const inFamily = !!fam?.household_id;
  return (
    <div className="card">
      <h3>{t.family}</h3>
      <p className="hint">{t.famHint}</p>
      {!inFamily ? (
        <>
          <div className="btnrow">
            <button className="primary" onClick={start} disabled={!ready || busy}>{t.famStart}</button>
          </div>
          <label>{t.famJoinLabel}</label>
          <div className="btnrow">
            <input className="mono" value={entry} maxLength={6} placeholder="ABC234"
              onChange={e => setEntry(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            <button onClick={join} disabled={!ready || busy || entry.length !== 6}>{t.famJoin}</button>
          </div>
        </>
      ) : (
        <>
          {fam.members.map((m: any) => (
            <div key={m.anon_id} className="appt">
              <div>
                <span className="mono">{m.anon_id}</span>{' '}
                {m.is_self && <span className="trust trust-active">{t.famYou}</span>}
                {m.role === 'dependent' && <span className="trust trust-new">{t.famChild}</span>}
                <div className="hint">
                  {t['st_' + (m.status || 'unknown')] || m.status}
                  {m.center ? ` · ${m.center}` : ''}{m.last_seen_day ? ` · ${m.last_seen_day}` : ''}
                </div>
              </div>
              {m.my_dependent && <button className="sm" onClick={() => release(m.anon_id)}>{t.famRelease}</button>}
            </div>
          ))}
          {fam.members.filter((m: any) => m.my_dependent).map((m: any) => (
            <div key={'ci' + m.anon_id} className="row">
              <div>
                <label>{t.famCheckinFor} <span className="mono">{m.anon_id}</span></label>
                <select defaultValue="" onChange={e => { if (e.target.value) { checkinFor(m.anon_id, e.target.value); e.target.value = ''; } }}>
                  <option value="">{t.status}…</option>
                  {STATUSES.map(s => <option key={s} value={s}>{t['st_' + s]}</option>)}
                </select>
              </div>
            </div>
          ))}
          <div className="btnrow">
            <button onClick={invite} disabled={busy || fam.members.length >= fam.max_members}>{t.famInvite}</button>
            <button onClick={addChild} disabled={busy || fam.dependents_left <= 0}>{t.famAddChild}</button>
            <button className="danger" onClick={leave} disabled={busy}>{t.famLeave}</button>
          </div>
          {code && (
            <div className="secret">
              <b className="mono big-id">{code}</b>
              <p className="hint">{t.famCodeHint}</p>
            </div>
          )}
        </>
      )}
      {child && (
        <div className="secret">
          <p>{t.famChildKeys}</p>
          <div className="mono">{child.anon_id} · PIN {child.pin}</div>
          <QRCodeSVG value={credLink('rejoin', child.rejoin_key)} size={110} />
          <p className="hint">{t.famChildHint}</p>
          <button className="sm" onClick={() => setChild(null)}>{t.hide}</button>
        </div>
      )}
      <p className="hint">{t.famSafety}</p>
      {msg && <p className="err">{msg}</p>}
    </div>
  );
}

// Offline proof card: fetch a signed status snapshot, show it as a QR code,
// keep the last one in localStorage so it can be displayed with no network.
function OfflineProof({ t, anonId, token, ready }: { t: Record<string, string>; anonId: string; token: string; ready: boolean }) {
  const store = `proof_${anonId}`;
  const [proof, setProof] = useState<{ proof: string; payload: ProofPayload } | null>(() => {
    try { return JSON.parse(localStorage.getItem(store) || 'null'); } catch { return null; }
  });
  const [err, setErr] = useState('');
  const proofRef = useRef<HTMLDivElement>(null);
  const [savedMsg, setSavedMsg] = useState('');
  const saveProof = async () => {
    const svg = proofRef.current?.querySelector('svg');
    if (!svg || !proof) return;
    const b = await qrCardPng(svg as SVGElement, {
      anonId: proof.payload.id, caption: t.proofTitle, note: t.proofCardNote,
    });
    if (!b) return setSavedMsg(t.saveFailed);
    const r = await saveBlob(b, `refugeestatus-proof-${proof.payload.id}.png`, proof.payload.id);
    setSavedMsg(r === 'failed' ? t.saveFailed : r === 'shared' ? t.savedShared
      : platform() === 'android' ? t.savedToDownloads : t.savedToDevice);
  };
  const issue = async () => {
    setErr('');
    try {
      const r = await fetch('/api/me/proof', { headers: { 'X-Case-Token': token } });
      if (!r.ok) return setErr(errMsg(t, await r.json()));
      const d = await r.json();
      const p = { proof: d.proof, payload: d.payload };
      localStorage.setItem(store, JSON.stringify(p));
      if (d.public_key) localStorage.setItem('proof_pubkey', d.public_key);
      setProof(p);
    } catch { setErr(t.offline); }
  };
  return (
    <div className="card">
      <h3>{t.proofTitle}</h3>
      <p className="hint">{t.proofHint}</p>
      <div className="btnrow">
        <button className="primary" onClick={issue} disabled={!ready}>{t.proofBtn}</button>
      </div>
      {err && <p className="err">{err}</p>}
      {proof ? (
        <div className="proof-box" ref={proofRef}>
          <QRCodeSVG value={proof.proof} size={220} marginSize={2} level="M" />
          <div className="tl-sub">
            <b className="mono">{proof.payload.id}</b> · {t['st_' + proof.payload.status] || proof.payload.status}
            {proof.payload.center ? ` · ${proof.payload.center}` : ''}
          </div>
          <div className="hint">{t.proofIssued}: {fmtT(proof.payload.iat)} · chain #{proof.payload.chain_len} · <span className="mono">{(proof.payload.chain_head || '').slice(0, 12)}…</span></div>
          <div className="btnrow" style={{ justifyContent: 'center' }}>
            <button className="sm" onClick={saveProof}>
              {platform() === 'ios' ? t.saveToPhotos : t.saveToGallery}
            </button>
          </div>
          {savedMsg && <p className={savedMsg === t.saveFailed ? 'err' : 'ok'}>{savedMsg}</p>}
        </div>
      ) : <p className="hint">{t.proofNone}</p>}
    </div>
  );
}

// Proof verifier for staff/NGOs: scan (camera), upload screenshot, or paste.
// Verifies the Ed25519 signature locally where supported — works offline.
function ProofChecker({ t }: { t: Record<string, string> }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<null | { valid: boolean; payload: ProofPayload | null; offline: boolean }>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);
  const check = async (s: string) => { setText(s); setResult(await verifyProof(s)); };
  const startCam = () => {
    setScanning(true);
    setTimeout(async () => {
      try {
        if (!videoRef.current) return;
        stopRef.current = await scanCamera(videoRef.current, s => { setScanning(false); check(s); });
      } catch { setScanning(false); }
    }, 50);
  };
  return (
    <div className="card">
      <AnchorH base="/help" id="verify" text="verify">{t.proofCheckTitle}</AnchorH>
      <p className="hint">{t.proofCheckHint}</p>
      {scanning ? (
        <div className="cam-wrap">
          <video ref={videoRef} className="cam" muted />
          <button aria-label={t.close} onClick={() => { stopRef.current?.(); stopRef.current = null; setScanning(false); }}><CloseIcon /></button>
        </div>
      ) : (
        <div className="btnrow">
          <button onClick={startCam}>{t.rejoinScan}</button>
          <label className="filebtn">
            {t.rejoinUpload}
            <input type="file" accept="image/*" hidden onChange={async e => {
              const f = e.target.files?.[0];
              if (f) { const s = await decodeQrFile(f); if (s) check(s); else setResult({ valid: false, payload: null, offline: false }); }
            }} />
          </label>
        </div>
      )}
      <label>{t.proofPaste}</label>
      <div className="linkrow">
        <input className="mono" value={text} onChange={e => setText(e.target.value)} placeholder="rsp1.…" />
        <button disabled={!text.trim()} onClick={() => check(text)}>{t.verify}</button>
      </div>
      {result && (
        <div className={result.valid ? 'ok' : 'err'} style={{ marginTop: 8 }}>
          <b>{result.valid ? t.proofValid : t.proofInvalid}</b>
          {result.valid && result.offline && <span className="hint"> — {t.proofVerifiedOffline}</span>}
          {result.valid && result.payload && (
            <div className="tl-sub" style={{ marginTop: 6 }}>
              <span className="mono">{result.payload.id}</span> · {t['st_' + result.payload.status] || result.payload.status}
              {result.payload.center ? ` · ${result.payload.center}` : ''}<br />
              {t.proofIssued}: {fmtT(result.payload.iat)} · chain #{result.payload.chain_len}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// The way in for someone helping: counselling service, NGO, lawyer. The About
// page promises a share code can be handed over "as a link or typed out", so
// typing it has to work somewhere. Nothing is stored: the code lives in this
// component's state for the length of the visit and never in localStorage.
function HelperEntry({ t, onOpen, onCancel }: {
  t: Record<string, string>; onOpen: (id: string, share: string) => void; onCancel: () => void;
}) {
  const [id, setId] = useState('');
  const [code, setCode] = useState('');
  const [link, setLink] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Accept a pasted link in any field: people paste what they were sent. Codes
  // now ride in the fragment (#?id=..&share=..), but links handed out before
  // that change carry a query string, and an NGO may well have one saved in a
  // case file -- so read both.
  const fromLink = (s: string) => {
    try {
      const u = new URL(s.trim());
      const hash = u.hash.replace(/^#\/?/, '');
      const hp = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
      const a = hp.get('id') || u.searchParams.get('id');
      const b = hp.get('share') || u.searchParams.get('share');
      return a && b ? { a, b } : null;
    } catch { return null; }
  };

  const open = async (anonId: string, share: string) => {
    setErr(''); setBusy(true);
    const r = await fetch(`/api/case/${encodeURIComponent(anonId)}?share=${encodeURIComponent(share)}`);
    setBusy(false);
    if (r.ok) onOpen(anonId, share); else setErr(t.helperBad);
  };

  const submit = () => {
    const l = fromLink(link) || fromLink(id) || fromLink(code);
    if (l) return open(l.a, l.b);
    const a = id.trim().toUpperCase(), b = code.trim().toUpperCase();
    if (!a || !b) { setErr(t.helperBad); return; }
    open(a, b);
  };

  return (
    <div className="card">
      <h3>{t.helperTitle}</h3>
      <p className="hint">{t.helperHint}</p>
      <label>{t.anonId}</label>
      <input value={id} onChange={e => setId(e.target.value)} placeholder={t.helperIdPh} autoCapitalize="characters" />
      <label>{t.shareCode}</label>
      <input value={code} onChange={e => setCode(e.target.value)} placeholder={t.helperCodePh} autoCapitalize="characters"
        onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
      <label>{t.helperPaste}</label>
      <input value={link} onChange={e => setLink(e.target.value)} placeholder="https://…/#?id=…&share=…"
        onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
      <div className="btnrow">
        <button className="primary" onClick={submit} disabled={busy}>{t.helperOpen}</button>
        <button className="ghost" onClick={onCancel}>{t.back}</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

// Read-only caseworker/NGO view: opened from a ?id=&share= link or from
// HelperEntry. Consent covers the whole case, so documents, the JSON dossier
// and the appointment calendar are all reachable here — all authenticated with
// the share code and saved as files, never opened as credential-bearing URLs.
function Caseworker({ t, anonId, share, onLeave }: {
  t: Record<string, string>; anonId: string; share: string; onLeave: () => void;
}) {
  const [events, setEvents] = useState<any[]>([]);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [chain, setChain] = useState<null | boolean>(null);
  const [err, setErr] = useState('');
  const q = `share=${encodeURIComponent(share)}`;
  const openDoc = (seq: number, name: string) =>
    saveUrl(`/api/case/${anonId}/doc/${seq}?${q}`, name || `${anonId}-${seq}`, {}, anonId)
      .catch(() => setErr(t.saveFailed));
  const exportCase = () =>
    saveUrl(`/api/export/${anonId}?${q}`, `${anonId}-export.json`, {}, anonId)
      .catch(() => setErr(t.saveFailed));
  const downloadIcs = () =>
    saveUrl(`/api/appointments/${anonId}/calendar.ics?${q}`, `${anonId}-appointments.ics`, {}, anonId)
      .catch(() => setErr(t.saveFailed));
  useEffect(() => {
    (async () => {
      const r = await fetch(`/api/case/${anonId}?${q}`);
      if (!r.ok) { setErr(errMsg(t, await r.json())); return; }
      setEvents((await r.json()).events);
      const a = await fetch(`/api/audit/${anonId}`);
      if (a.ok) setChain((await a.json()).chain_intact);
      const ap = await fetch(`/api/appointments/${anonId}?${q}`);
      if (ap.ok) setAppts(await ap.json());
    })();
  }, [anonId, share]);
  return (
    <div className="card">
      <h3>{t.caseworker} — <span className="mono">{anonId}</span></h3>
      <p className="hint">{t.readOnly}</p>
      {err && <p className="err">{err}</p>}
      {chain !== null && <p className={chain ? 'ok' : 'err'}>{chain ? t.chainOk : t.chainBad}</p>}
      {appts.filter(a => !a.done).length > 0 && (
        <>
          <h3>{t.appointments}</h3>
          {appts.filter(a => !a.done).map(a => (
            <div key={a.id} className={`appt ${Date.parse(a.due_ts) < Date.now() ? 'appt-over' : ''}`}>
              <b>{a.title}</b> — {fmtT(a.due_ts)}
            </div>
          ))}
        </>
      )}
      {events.length > 0 && <Timeline events={[...events].reverse()} t={t} onDoc={openDoc} />}
      <div className="btnrow">
        {events.length > 0 && <button onClick={exportCase}>{t.exportBtn}</button>}
        {appts.some(a => !a.done) && <button onClick={downloadIcs}>{t.icsBtn}</button>}
        <button className="ghost" onClick={onLeave}>{t.helperLeave}</button>
      </div>
    </div>
  );
}

// Facility picker. The old version was a bare dropdown of every centre in the
// country, which is a bad thing to hand a person who has just arrived at a place
// whose official name they may never have heard. Instead:
//   1. ask the phone where it is, look that up server-side, and offer the
//      facility the position falls inside (~900 m);
//   2. if nothing matches, show the nearest few as tappable rows with distances,
//      plus a searchable full list;
//   3. if the place is genuinely not in the register, let the person add it —
//      the entry is marked unconfirmed until staff or other people who are
//      physically at the same spot confirm it.
// The motion is deliberate: a radar sweep while the fix is being taken, then
// the answer slides in. It tells someone who cannot read the label that the
// phone is doing something and when it stopped.
function fmtDist(m?: number | null) {
  if (m == null) return '';
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

function Radar() {
  return (
    <svg className="radar" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      <circle className="radar-ring" cx="24" cy="24" r="8" />
      <circle className="radar-ring r2" cx="24" cy="24" r="8" />
      <circle className="radar-ring r3" cx="24" cy="24" r="8" />
      <circle className="radar-dot" cx="24" cy="24" r="4" />
    </svg>
  );
}

function PinIcon({ done }: { done?: boolean }) {
  return (
    <svg className={`pin-ic${done ? ' done' : ''}`} width="22" height="22" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19.43 12.94c.36-.97.57-1.96.57-2.94a8 8 0 1 0-16 0c0 5 5.54 10.2 7.4 11.8a1 1 0 0 0 1.2 0q.42-.35.81-.73" />
      <circle cx="12" cy="10" r="3" />
      {done && <path className="tick" d="m16 18 2 2 4-4" />}
    </svg>
  );
}

// Deliberate on/off control, big enough for a cold thumb. Used for the GPS
// opt-out: a 13px checkbox in a form is something people flip by accident and
// never notice; this states what is on and what turning it off costs.
function Toggle({ checked, onChange, label, sub }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked}
      className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="tg-text">
        <span className="tg-label">{label}</span>
        {sub && <span className="tg-sub">{sub}</span>}
      </span>
      <span className="tg-track" aria-hidden="true"><span className="tg-knob" /></span>
    </button>
  );
}

// The three-line explanation a first-time user needs, shown once inside the
// case and reachable again from "How this works". The point of it is step 2:
// people otherwise treat a check-in as a one-off registration and never come
// back, which is exactly the data that would have mattered. So step 2 carries a
// repeat marker, and the card stays until the second check-in has happened.
function HowCard({ t, checkins, onDone }: {
  t: Record<string, string>; checkins: number; onDone: () => void;
}) {
  const steps: [string, string, boolean][] = [
    [t.how1T, t.how1B, false],
    [t.how2T, t.how2B, true],
    [t.how3T, t.how3B, false],
  ];
  return (
    <div className="how">
      <div className="how-head"><b>{t.howTitle}</b></div>
      <ol className="how-steps">
        {steps.map(([h, b, rep], i) => (
          <li key={i} className={rep ? 'rep' : ''}>
            <span className="how-n">{i + 1}</span>
            <span>
              <span className="how-h">
                <b>{h}</b>
                {rep && <span className="chip rep-chip"><RepeatIcon />{t.howEveryTime}</span>}
              </span>
              <span className="how-b">{b}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="hint how-again">{t.howAgain}</p>
      {checkins > 0 && <p className="hint">{checkins} {t.checkinNth}</p>}
      <button className="sm ghost" onClick={onDone}>{t.howDone}</button>
    </div>
  );
}

function RepeatIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

function CenterPicker({ t, centers, setCenters, value, onChange, useGps, pos, locate, anonId, token }: {
  t: Record<string, string>; centers: Center[]; setCenters: (c: Center[]) => void;
  value: string; onChange: (v: string) => void; useGps: boolean;
  pos: { lat: number; lon: number } | null;
  locate: (fresh?: boolean) => Promise<{ lat: number; lon: number } | null>;
  anonId: string; token: string;
}) {
  const [state, setState] = useState<'idle' | 'locating' | 'guess' | 'nomatch' | 'manual'>('idle');
  const [guess, setGuess] = useState<Center | null>(null);
  const [nearest, setNearest] = useState<Center[]>([]);
  const [adding, setAdding] = useState(false);
  const [showList, setShowList] = useState(false);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const asked = useRef(false);
  const hdrs = { 'Content-Type': 'application/json', 'X-Case-Token': token };

  const detect = async (fresh = false) => {
    setState('locating'); setMsg(''); setGuess(null); setShowList(false);
    const p = (!fresh && pos) || (await locate(fresh));
    if (!p) { setState('nomatch'); return; }
    // Matched here, on the device: the coordinates are never sent. See geo.ts.
    // Without the list there is no haystack, so say nothing rather than "no
    // facility here", which would be a wrong answer dressed as a real one.
    const list = centers.length ? centers : await fetch('/api/centers')
      .then(r => r.json()).then((l: Center[]) => { setCenters(l); return l; })
      .catch(() => [] as Center[]);
    if (!list.length) { setState('manual'); setMsg(t.centerNeedGps); return; }
    const d = matchCenters(list, p);
    setNearest(d.nearest);
    if (d.match) { setGuess(d.match); setState('guess'); }
    else setState('nomatch');
  };

  // How far the nearest thing we know about is. Null when there is no fix, which
  // is a different situation from "far away" and must not be dressed up as one.
  const far = nearest.length && nearest[0].distance_m != null ? nearest[0].distance_m! : null;
  // "Somewhere else entirely." One matched facility is 900 m away at most, so
  // anything past a few kilometres means the nearest known place is not walkable
  // and almost certainly not where this person is: a village, a private flat, a
  // country we have not seeded. FAR_M is deliberately generous — inside it the
  // list is still plausibly the answer, so the list stays first.
  const elsewhere = state === 'nomatch' && useGps && far != null && far > FAR_M;

  // Detect once, automatically, but only if the person left GPS on and has not
  // already picked a facility by hand.
  //
  // Waits for the facility list: matching moved onto the device, so the list is
  // the haystack and an empty one matches nothing. Firing on mount would have
  // reported "no facility here" to anyone standing in a facility whose phone had
  // not finished the 6 KB download -- worse than the server call it replaced.
  useEffect(() => {
    if (asked.current || !useGps || value || !centers.length) return;
    asked.current = true;
    detect();
  }, [useGps, centers.length]);

  // Remember the object we picked (not just the id): the plain /api/centers list
  // carries no distance, and dropping the "37 m" chip the moment you confirm
  // looks like the app forgot what it just told you.
  const [picked, setPicked] = useState<Center | null>(null);
  const byId = (id: string) => centers.find(c => String(c.id) === id) || null;
  const selected = picked && String(picked.id) === value ? picked : byId(value);
  const accept = (c: Center) => { setPicked(c); onChange(String(c.id)); setState('manual'); setMsg(''); };
  const clear = () => { setPicked(null); onChange(''); setState('manual'); };

  const confirmExisting = async (c: Center) => {
    const p = pos || (await locate());
    if (!p) { setMsg(t.centerNeedGps); return; }
    // The one place a position still has to travel: the server must satisfy
    // itself that the voter was actually there, or confirmations would be worth
    // nothing. Rounded to ~110 m first (coarse), which the 900 m radius absorbs.
    const r = await fetch(`/api/centers/${c.id}/confirm`, {
      method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, ...coarse(p) }),
    });
    setMsg(r.ok ? t.centerConfirmed : errMsg(t, await r.json()));
    if (r.ok) fetch('/api/centers').then(x => x.json()).then(setCenters);
  };

  // Options for the manual list: nearest first when we have a fix, else all,
  // narrowed by the search box once the person types.
  const pool = nearest.length && !q ? nearest : centers;
  const list = q
    ? centers.filter(c => c.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12)
    : pool.slice(0, 6);

  return (
    <div className="picker">
      <label>{t.center}</label>

      {state === 'locating' && (
        <div className="loc-card locating">
          <Radar />
          <div><div className="loc-title">{t.locating}</div>
            <div className="loc-sub skeleton" /></div>
        </div>
      )}

      {state === 'guess' && guess && (
        <div className="loc-card pop">
          <span className="loc-ic"><PinIcon /></span>
          <div className="loc-body">
            <div className="loc-sub">{t.locGuess}</div>
            <div className="loc-title">{guess.name}</div>
            <div className="loc-meta">
              {guess.distance_m != null && <span className="chip">{fmtDist(guess.distance_m)}</span>}
              <span className="chip">{t['ck_' + guess.type] || guess.type}</span>
              {guess.status === 'proposed' && <span className="chip warn">{t.centerProposed}</span>}
            </div>
            <div className="btnrow">
              <button className="primary sm" onClick={() => accept(guess)}>{t.locConfirm}</button>
              <button className="sm ghost" onClick={() => { setState('manual'); setGuess(null); }}>{t.locNotHere}</button>
            </div>
          </div>
        </div>
      )}

      {/* Chosen: one calm block, not three. Name, the facts as chips, and — when
          the facility is a community proposal — the corroboration offer folded
          into the same card. It used to be a card, then a second bordered box
          repeating that the place was unconfirmed, then a third line of bold
          green success text: two thirds of a phone screen to say "Testhaus
          Bergdorf". Changing the place is a link, not a button, because it is
          the rare action here. */}
      {selected && state !== 'guess' && state !== 'locating' && (
        <div className="loc-card chosen pop">
          <span className="loc-ic ok"><PinIcon done /></span>
          <div className="loc-body">
            <div className="loc-row">
              <div className="loc-title">{selected.name}</div>
              <button className="loc-change" onClick={clear}>{t.locChange}</button>
            </div>
            <div className="loc-meta">
              {selected.distance_m != null && <span className="chip">{fmtDist(selected.distance_m)}</span>}
              <span className="chip">{t['ck_' + selected.type] || selected.type}</span>
              {selected.status === 'proposed' && <span className="chip warn">{t.centerProposed}</span>}
            </div>
            {/* A facility somebody else proposed can be corroborated by anyone
                standing in it — three independent confirmations promote it. */}
            {selected.status === 'proposed' && (
              <div className="loc-confirm">
                <span className="hint">{t.centerProposedHint}</span>
                <button className="sm" onClick={() => confirmExisting(selected)}>{t.centerConfirmBtn}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {!selected && (state === 'manual' || state === 'nomatch' || state === 'idle') && (
        <div className="fade-in">
          {/* Standing far from everything we know is not an error, it is the
              ordinary situation of someone in a small facility, a private flat or
              a country we have not seeded. So the offer to name the place comes
              *first*, above the list: a list of facilities hundreds of kilometres
              away is not an answer to "where are you?", and making people scroll
              past six wrong answers to reach a grey "not in the list" link taught
              them the honest answer was not on offer. */}
          {elsewhere && !adding && (
            <div className="loc-far pop">
              <span className="loc-ic"><PinIcon /></span>
              <div className="loc-body">
                <div className="loc-title">{t.locFarTitle}</div>
                <p className="loc-farsub">
                  {far != null ? t.locFarSub.replace('{d}', fmtDist(far)) : t.locNoMatch}
                </p>
                <div className="btnrow">
                  <button className="primary wide" onClick={() => setAdding(true)}>{t.locFarAdd}</button>
                </div>
                {/* Both of these answer "that is not where I am", so they belong
                    to the card that made the claim, on one line. Retry used to
                    sit below the card next to "continue without a facility",
                    where two long German links stacked into what looked like
                    two more sections of the form. */}
                <div className="loc-far-acts">
                  <button className="linkish" aria-expanded={showList}
                    onClick={() => setShowList(v => !v)}>
                    {showList ? t.locHideList : t.locOrList}
                  </button>
                  {useGps && <button className="linkish" onClick={() => detect(true)}>{t.locRetry}</button>}
                </div>
              </div>
            </div>
          )}
          {state === 'nomatch' && !elsewhere && (
            <p className="hint">{useGps ? t.locNoMatch : t.locOff}</p>
          )}
          {(!elsewhere || showList) && !adding && (
            <div className={elsewhere ? 'grow' : undefined}>
              <input className="searchbox" value={q} onChange={e => setQ(e.target.value)}
                placeholder={t.centerSearch} aria-label={t.centerSearch} />
              <div className="opt-list">
                {list.map((c, i) => (
                  <button key={c.id} className="opt" style={{ animationDelay: `${i * 35}ms` }}
                    onClick={() => accept(c)}>
                    <span className="opt-ic"><PinIcon /></span>
                    <span className="opt-main">
                      <span className="opt-name">{c.name}</span>
                      <span className="opt-sub">
                        {t['ck_' + c.type] || c.type}
                        {c.status === 'proposed' ? ` \u00b7 ${t.centerProposed}` : ''}
                      </span>
                    </span>
                    {c.distance_m != null && <span className="chip">{fmtDist(c.distance_m)}</span>}
                  </button>
                ))}
                {!list.length && <p className="hint">{t.locNoMatch}</p>}
              </div>
            </div>
          )}
          {/* Three actions of very different weight used to sit in one row of
              identical grey buttons, all three too small to be sure of on a
              phone. "Add" creates something and keeps a real button; the other
              two are recoveries and read as links. "—" is now a sentence. */}
          {!adding && (
            <div className="picker-acts">
              {!elsewhere && <>
                <button className="sm" onClick={() => setAdding(true)}>{t.centerOther}</button>
                {useGps && <button className="linkish" onClick={() => detect(true)}>{t.locRetry}</button>}
              </>}
              {/* Not a privacy opt-out — that is the location toggle below. This
                  is the honest answer "none": a private flat, a night on the
                  road, a place the person does not want on a public map. The
                  check-in counts either way, so the label states the effect. */}
              <button className="linkish" onClick={clear}>{t.locNoFacility}</button>
            </div>
          )}
        </div>
      )}

      {adding && (
        <AddCenter t={t} anonId={anonId} token={token} pos={pos} locate={locate}
          onCancel={() => setAdding(false)}
          onAdded={c => {
            setAdding(false); setState('manual'); setQ('');
            fetch('/api/centers').then(x => x.json()).then(list_ => { setCenters(list_); onChange(String(c.id)); });
            setMsg(t.centerAdded);
          }} />
      )}
      {/* Result of a proposal/confirmation: a quiet line under the card. It was
          three lines of bold accent text, which made a successful, ordinary
          action look like an incident. */}
      {msg && <p className={`picker-msg ${msg === t.centerConfirmed || msg === t.centerAdded ? 'ok' : 'err'}`}>{msg}</p>}
    </div>
  );
}

// --- Naming a facility that is not in the list --------------------------------
//
// Everything else in this app is designed so that a position never leaves the
// phone. This is the one screen where one does, and the difference is that here
// the position is not a fact about the person — it is the address of a building
// they are choosing to put on a public map for the next person who arrives.
//
// GDPR, without getting in the way: the lawful basis is consent (Art. 6(1)(a)),
// and consent has to be informed and unambiguous, which means the person must
// know *before* they tap what will be published and what will not. So the facts
// are stated on the form, in the order that matters, in plain language — and
// then the tap itself is the consent. No checkbox to tick, no dialog to dismiss,
// no second confirmation: a consent wall in front of a two-field form is how you
// get people to click through without reading, which is worse compliance and a
// worse product. Nothing here is special-category data (no Art. 9 gate, unlike a
// photographed decision): it is a place name and a rounded coordinate.
function AddCenter({ t, anonId, token, pos, locate, onAdded, onCancel }: {
  t: Record<string, string>; anonId: string; token: string;
  pos: { lat: number; lon: number } | null;
  locate: (fresh?: boolean) => Promise<{ lat: number; lon: number } | null>;
  onAdded: (c: Center) => void; onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  // The form appears in place of the list, so the caret has to move with it:
  // otherwise the keyboard stays closed and the first field looks decorative.
  useEffect(() => { nameRef.current?.focus(); }, []);

  const ok = name.trim().length >= 3 && !!kind;

  const submit = async () => {
    if (!ok) return;
    setBusy(true); setErr('');
    const p = pos || (await locate());
    if (!p) { setErr(t.centerNeedGps); setBusy(false); return; }
    // Proposing a facility is the one moment where sending a location is the
    // point: the person is choosing to put a place on a public map, and the row
    // they create is served to everyone from /api/centers forever.
    //
    // Which is exactly why it is rounded (coarse, ~110 m). The position we have
    // is not the facility's address, it is where that person was standing when
    // they typed the name -- possibly the spot where they sleep. A facility is a
    // compound matched at 900 m, so a doorway-accurate fix buys the map nothing
    // and publishes something about the proposer.
    const r = await fetch('/api/centers/propose', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Case-Token': token },
      body: JSON.stringify({ anon_id: anonId, name, type: kind, ...coarse(p) }),
    });
    setBusy(false);
    if (r.ok) onAdded(await r.json()); else setErr(errMsg(t, await r.json()));
  };

  const KINDS = ['reception', 'detention', 'federal_care', 'private', 'other'];

  return (
    <div className="addcenter grow">
      <div className="ac-head">
        <span className="loc-ic"><PinIcon /></span>
        <div>
          <h4>{t.centerAdd}</h4>
          <p className="ac-lede">{t.centerAddLede}</p>
        </div>
      </div>

      <label htmlFor="ac-name">{t.centerName}</label>
      <input id="ac-name" ref={nameRef} value={name} maxLength={120}
        onChange={e => setName(e.target.value)}
        placeholder={t.centerNamePh} enterKeyHint="next" autoComplete="off"
        onKeyDown={e => { if (e.key === 'Enter' && ok) submit(); }} />
      <p className="hint ac-hint">{t.centerNameHint}</p>

      {/* A native select hides four of five options behind a tap and reads back
          "reception" to someone who has never seen the word. Five big labelled
          choices, nothing preselected: guessing on the user's behalf is how a
          detention centre ends up on the map as a reception centre. */}
      <fieldset className="ac-kinds">
        <legend>{t.centerKind}</legend>
        <div className="ac-chips" role="radiogroup" aria-label={t.centerKind}>
          {KINDS.map(k => (
            <button key={k} type="button" role="radio" aria-checked={kind === k}
              className={`ac-chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>
              {t['ck_' + k]}
            </button>
          ))}
        </div>
      </fieldset>

      {/* Informed consent, in two lines, immediately above the button.
          Earlier this was two bulleted lists — "published" and "not published" —
          which is the shape of a privacy policy, not of a form. Listing our
          restraint at every turn has a cost: it takes a screen and a half, it
          pushes the button below the fold, and a page that keeps insisting on
          what it does not do starts to read as a page with something to hide.
          What consent actually needs is the one fact that changes the decision:
          what becomes public, and that it is not attached to this person. The
          full account belongs in the privacy notice, and is one tap away. */}
      <p className="ac-privacy">
        {t.centerAddPub}{' '}
        <a href="#/datenschutz/daten-3-1">{t.centerAddLegalLink}</a>
      </p>

      <div className="btnrow">
        <button className={`primary wide ${busy ? 'busy' : ''}`} disabled={!ok || busy}
          onClick={submit}>{t.centerAddBtn}</button>
      </div>
      <div className="picker-acts">
        <button className="linkish" onClick={onCancel}>{t.back}</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

// Safeguards, stated openly: an anonymous register CAN be spammed, so we
// publish what is done about it and what the current counts are. Hiding the
// problem would make the public figures less trustworthy, not more.
function Integrity({ t }: { t: Record<string, string> }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { fetch('/api/integrity').then(r => r.json()).then(setD).catch(() => {}); }, []);
  if (!d) return null;
  return (
    <div className="card" id="integrity">
      <AnchorH base="/help" id="integrity-h" text="integrity">{t.qualityTitle}</AnchorH>
      <p className="hint">{t.qualityRule}</p>
      <div className="kpis">
        {(['verified', 'active', 'new', 'flagged'] as const).map(k => (
          <div key={k} className="kpi">
            <div className="kpi-n">{d.tiers?.[k] ?? 0}</div>
            <div className="kpi-l">{t['tr_' + k]}</div>
          </div>
        ))}
      </div>
      <p className="hint">{t.trustLegend}</p>
      {/* The About page says the unweighted figures are published too, so the
          filter itself can be audited — here is the door to them. */}
      {d.counted != null && (
        <p className="hint">
          {d.counted}/{d.total} ·{' '}
          <a href="/api/stats?include=all" target="_blank" rel="noreferrer">/api/stats?include=all</a>
          {' · '}
          <a href="/api/integrity" target="_blank" rel="noreferrer">/api/integrity</a>
        </p>
      )}
      {/* The safeguard list is translated client-side: /api/integrity keeps
          publishing the English canonical wording for auditors, the app shows
          the reader their own language. */}
      <p className="hint"><b>{t.safeguardsTitle}</b></p>
      {(['sg1', 'sg2', 'sg3', 'sg4', 'sg5'] as const).map(k => <div key={k} className="hint">- {t[k]}</div>)}
      <p className="hint">{t.privacyNote}</p>
    </div>
  );
}

// The About page explains the whole mechanism; from Help it is one tap away,
// because that is where people land when something is unclear.
function AboutLink({ t, onOpen }: { t: Record<string, string>; onOpen: () => void }) {
  return (
    <div className="card">
      <div className="btnrow" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="hint">{t.tagline}</span>
        <button className="sm" onClick={onOpen}>{t.about}</button>
      </div>
    </div>
  );
}

function Help() {
  const [aid, setAid] = useState<any[]>([]);
  useEffect(() => { fetch('/api/legalaid?country=AT').then(r => r.json()).then(setAid); }, []);
  return (
    <div className="card">
      {aid.map(a => (
        <div key={a.name} className="aid">
          <b>{a.name}</b>
          <div className="hint">{a.info}</div>
          <div><a href={a.url} target="_blank" rel="noreferrer">{a.url}</a> · <a href={`tel:${a.phone.replace(/ /g, '')}`}>{a.phone}</a></div>
        </div>
      ))}
    </div>
  );
}

// Staff tool: review facilities that people added from the app. The About page
// promises staff can confirm them; without this the promise depended on curl.
// Uses the same staff key as the sticker batches (stored locally, never sent
// anywhere but /api/centers/:id/review).
function ReviewTool({ t }: { t: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Center[]>([]);
  const [staffKey, setStaffKey] = useState(localStorage.getItem('staff_key') || '');
  const [msg, setMsg] = useState('');
  const load = () => fetch('/api/centers').then(r => r.json())
    .then((cs: Center[]) => setRows(cs.filter(c => c.status === 'proposed')));
  useEffect(() => { if (open) load(); }, [open]);

  const review = async (id: number, approve: boolean) => {
    setMsg('');
    if (!staffKey.trim()) { setMsg(t.staffKeyMissing); return; }
    localStorage.setItem('staff_key', staffKey.trim());
    const r = await fetch(`/api/centers/${id}/review`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Staff-Key': staffKey.trim() },
      body: JSON.stringify({ approve }),
    });
    if (r.ok) { setMsg(t.reviewDone); load(); }
    else setMsg(r.status === 401 ? t.staffKeyMissing : errMsg(t, await r.json()));
  };

  return (
    <div className="card">
      <div className="btnrow" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <AnchorH base="/help" id="review" className="flush" text="review">{t.reviewTitle}</AnchorH>
        <button className="sm ghost" onClick={() => setOpen(o => !o)}>{open ? t.hide : t.load}</button>
      </div>
      {open && (
        <>
          <p className="hint">{t.reviewHint}</p>
          <label>{t.staffKey}</label>
          <input value={staffKey} onChange={e => setStaffKey(e.target.value)} placeholder={t.staffKeyHint} />
          {rows.length === 0 && <p className="hint">{t.reviewNone}</p>}
          {rows.map(c => (
            <div key={c.id} className="appt">
              <div>
                <b>{c.name}</b>
                <div className="hint">{t['ck_' + c.type] || c.type} · {c.country} · {t.reviewConfirms}: {c.confirmations || 0}</div>
              </div>
              <div className="btnrow">
                <button className="sm" onClick={() => review(c.id, true)}>{t.reviewApprove}</button>
                <button className="sm ghost danger-text" onClick={() => review(c.id, false)}>{t.reviewReject}</button>
              </div>
            </div>
          ))}
          {msg && <p className={msg === t.reviewDone ? 'ok' : 'err'}>{msg}</p>}
        </>
      )}
    </div>
  );
}

// Staff tool: pre-print batches of one-time first-login QR stickers, and check
// which sticker numbers of a printed batch were used (day granularity only).
function BatchTool({ t }: { t: Record<string, string> }) {
  const [label, setLabel] = useState('');
  const [count, setCount] = useState(20);
  const [busy, setBusy] = useState(false);
  const [staffKey, setStaffKey] = useState(localStorage.getItem('staff_key') || '');
  const [createErr, setCreateErr] = useState('');
  const [batch, setBatch] = useState<{ batch_id: string; label: string | null; keys: string[] } | null>(null);
  const [checkId, setCheckId] = useState('');
  const [status, setStatus] = useState<{ batch_id: string; label: string | null; total: number; claimed: number; stickers: { idx: number; used: boolean; used_day: string | null }[] } | null>(null);
  const [checkErr, setCheckErr] = useState('');
  const qrsRef = useRef<HTMLDivElement>(null);

  const create = async () => {
    setCreateErr('');
    if (!staffKey.trim()) { setCreateErr(t.staffKeyMissing); return; }
    localStorage.setItem('staff_key', staffKey.trim());
    setBusy(true);
    const r = await fetch('/api/invites', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Staff-Key': staffKey.trim() },
      body: JSON.stringify({ count, label }),
    });
    setBusy(false);
    if (r.ok) setBatch(await r.json());
    else setCreateErr(r.status === 401 ? t.staffKeyMissing : errMsg(t, await r.json()));
  };

  const printSheet = () => {
    if (!batch || !qrsRef.current) return;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>${batch.batch_id}</title><style>
      body{font-family:system-ui,sans-serif;margin:24px;color:#111}
      h1{font-size:16px} .mono{font-family:ui-monospace,monospace}
      .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:16px}
      .sticker{border:1.5px dashed #999;border-radius:8px;padding:10px;text-align:center;
        break-inside:avoid;page-break-inside:avoid}
      .sticker .no{font-size:11px;color:#555;margin-top:4px}
      .sticker .brand{font-size:10px;color:#555}
      .head{font-size:12px;color:#333}</style></head><body>
      <h1>[rs] refugeestatus.eu — ${t.batchTitle}</h1>
      <p class="head">${t.batchLabel}: <b>${batch.label || '—'}</b> · Batch: <b class="mono">${batch.batch_id}</b></p>
      <div class="grid">${qrsRef.current.innerHTML}</div>
      </body></html>`);
    w.document.close(); w.focus(); w.print();
  };

  const check = async () => {
    setCheckErr(''); setStatus(null);
    const r = await fetch(`/api/invites/${encodeURIComponent(checkId.trim())}`);
    if (!r.ok) return setCheckErr(t.batchUnknown);
    setStatus(await r.json());
  };

  return (
    <div className="card">
      <AnchorH base="/help" id="batches" text="batches">{t.batchTitle}</AnchorH>
      <p className="hint">{t.batchHint}</p>
      {!batch ? (
        <>
          <label>{t.staffKey}</label>
          <input className="mono" type="password" value={staffKey} onChange={e => setStaffKey(e.target.value)} placeholder="STAFF-…" autoComplete="off" />
          <p className="hint">{t.staffKeyHint}</p>
          <label>{t.batchLabel}</label>
          <input value={label} onChange={e => setLabel(e.target.value)} maxLength={120} />
          <label>{t.batchCount}</label>
          <input type="number" min={1} max={200} value={count}
            onChange={e => setCount(Math.min(200, Math.max(1, Number(e.target.value) || 1)))} style={{ width: 100 }} />
          <div className="btnrow">
            <button className="primary" disabled={busy} onClick={create}>{t.batchCreate}</button>
          </div>
          {createErr && <p className="err">{createErr}</p>}
        </>
      ) : (
        <>
          <p className="ok"><b className="mono">{batch.batch_id}</b> — {batch.keys.length} × QR</p>
          <p className="hint">! {t.batchKeep}</p>
          <div className="btnrow">
            <button className="primary" onClick={printSheet}>{t.batchPrint}</button>
            <button className="ghost" onClick={() => setBatch(null)}>{t.back}</button>
          </div>
          <div style={{ display: 'none' }} ref={qrsRef}>
            {batch.keys.map((k, i) => (
              <div key={k} className="sticker">
                <QRCodeSVG value={credLink('invite', k)} size={110} marginSize={2} />
                <div className="no">{t.stickerNo} #{i + 1} · <span className="mono">{batch.batch_id}</span></div>
                <div className="brand">refugeestatus.eu</div>
              </div>
            ))}
          </div>
        </>
      )}

      <h3 style={{ marginTop: 24 }}>{t.batchStatusTitle}</h3>
      <p className="hint">{t.batchStatusHint}</p>
      <div className="linkrow">
        <input className="mono" value={checkId} onChange={e => setCheckId(e.target.value)} placeholder="BATCH-XXXX-XXXX" />
        <button disabled={!checkId.trim()} onClick={check}>{t.batchCheck}</button>
      </div>
      {checkErr && <p className="err">{checkErr}</p>}
      {status && (
        <>
          <p>{status.label || '—'} · {status.claimed}/{status.total}</p>
          <table>
            <thead><tr><th>{t.stickerNo}</th><th>{t.status}</th></tr></thead>
          <tbody>
              {status.stickers.map(s => (
                <tr key={s.idx}>
                  <td>#{s.idx}</td>
                  <td>{s.used ? `${t.usedOn} ${s.used_day}` : t.unused}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
