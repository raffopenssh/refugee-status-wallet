import { useEffect, useMemo, useRef, useState } from 'react';
import Legal from './Legal';
import { QRCodeSVG } from 'qrcode.react';
import { LANGS, RTL, T, WHY, type Lang } from './i18n';
import { decodeQrFile, scanCamera, parseRejoin } from './qr';
import { enqueue, flushQueue, getQueue } from './offline';
import { verifyProof, type ProofPayload } from './proof';
import './index.css';

type Tab = 'public' | 'mycase' | 'centers' | 'stats' | 'help' | 'impressum' | 'datenschutz';
type PubRow = {
  anon_id: string; status: string | null; last_seen: string | null; checkins: number;
  center: string | null; center_type: string | null; days_in_system: number;
  days_held: number; has_alert: boolean; activity: [string, string][];
};
type Center = { id: number; country: string; name: string; type: string; operator: string; notes: string };
type Appt = { id: number; due_ts: string; title: string; done: number };

const STATUSES = ['free', 'reception', 'detention', 'deported', 'released', 'unknown'] as const;
const SCOL: Record<string, string> = {
  detention: '#dc2626', deported: '#7c2d12', reception: '#d97706',
  released: '#16a34a', free: '#16a34a', unknown: '#9ca3af', registered: '#9ca3af', alert: '#dc2626',
};

function fmt(ts?: string | null) { return ts ? new Date(ts).toLocaleDateString() : '—'; }
function fmtT(ts?: string | null) { return ts ? new Date(ts).toLocaleString() : '—'; }

// tiny dependency-free sparkline: activity dots on a time axis, colored by status
function Spark({ act, from }: { act: [string, string][]; from: string }) {
  const w = 96, h = 18;
  const t0 = Date.parse(from), t1 = Date.now();
  const span = Math.max(t1 - t0, 864e5);
  return (
    <svg width={w} height={h} className="spark" aria-hidden="true">
      <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="#e5e7eb" strokeWidth={1} />
      {act.map(([ts, st], i) => {
        const x = 3 + ((Date.parse(ts) - t0) / span) * (w - 6);
        return <circle key={i} cx={x} cy={h / 2} r={st === 'alert' ? 4 : 2.5} fill={SCOL[st] || '#9ca3af'} />;
      })}
    </svg>
  );
}

function Timeline({ events, t }: { events: any[]; t: Record<string, string> }) {
  return (
    <div className="timeline">
      {events.map((e, i) => (
        <div className="tl-item" key={i}>
          <span className="tl-dot" style={{ background: SCOL[e.status || e.kind] || '#9ca3af' }} />
          <div>
            <div className="tl-head">
              <b>{e.kind === 'document' ? `[doc] ${e.doc_type ? (t['dt_' + e.doc_type] || e.doc_type) + ' — ' : ''}${e.doc_name || ''}` : e.kind === 'checkin' ? (t['st_' + e.status] || e.status) : e.kind}</b>
              <span className="tl-ts">{fmtT(e.ts)}</span>
            </div>
            {e.center && <div className="tl-sub">{e.center}</div>}
            {e.note && <div className="tl-sub">{e.note}</div>}
            {e.lat != null && <div className="tl-sub mono">{e.lat.toFixed(4)}, {e.lon.toFixed(4)}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

// Automatic language detection, in priority order:
//   1. ?lang= URL parameter (shareable links)
//   2. an explicit choice the user made earlier (localStorage)
//   3. navigator.languages, matched by BCP-47 language subtag so that
//      de-AT, ar-SY, fa-AF, uk-UA etc. resolve correctly; close variants
//      are aliased (Dari prs -> fa).
const LANG_ALIAS: Record<string, Lang> = { prs: 'fa', pes: 'fa' };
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
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const shareView = !!(params.get('id') && params.get('share'));
  const rejoinKey = params.get('rejoin') || undefined;
  const inviteKey = params.get('invite') || undefined;
  const [tab, setTab] = useState<Tab>(shareView || rejoinKey || inviteKey ? 'mycase' : params.get('id') ? 'mycase' : 'public');
  // follow live browser language changes while the user hasn't chosen explicitly
  useEffect(() => {
    const onChange = () => { if (!localStorage.getItem('lang')) setLangState(detectLang()); };
    window.addEventListener('languagechange', onChange);
    return () => window.removeEventListener('languagechange', onChange);
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  // offline banner + automatic replay of queued check-ins when back online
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
      <div className="alpha">ALPHA — early test version. Do not rely on this alone in legal matters. / Frühe Testversion — keine alleinige Grundlage für rechtliche Schritte.</div>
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
        {(['public', 'mycase', 'centers', 'stats', 'help'] as Tab[]).map(x =>
          <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t[x as 'public']}</button>)}
      </nav>
      {tab === 'public' && <><PublicTable t={t} lang={lang} onOpenCase={() => setTab('mycase')} /><Why lang={lang} /></>}
      {tab === 'stats' && <Stats t={t} />}
      {tab === 'mycase' && (shareView
        ? <Caseworker t={t} anonId={params.get('id')!} share={params.get('share')!} />
        : <MyCase t={t} lang={lang} presetId={params.get('id') || undefined} rejoinKey={rejoinKey} inviteKey={inviteKey} />)}
      {tab === 'centers' && <Centers t={t} />}
      {tab === 'help' && <><Help /><ProofChecker t={t} /><BatchTool t={t} /></>}
      {tab === 'impressum' && <Legal page="impressum" />}
      {tab === 'datenschutz' && <Legal page="datenschutz" />}
      <footer>
        {t.privacy}
        <div className="legal-links">
          <a onClick={() => setTab('impressum')}>Impressum</a> · <a onClick={() => setTab('datenschutz')}>Datenschutz</a>
        </div>
      </footer>
    </div>
  );
}

// 5-sentence mission, gently crossfading through all languages.
// Starts on the chosen language and dwells there longer; back/forward
// buttons and a hold toggle (plus hover) let the reader keep up.
function Why({ lang }: { lang: Lang }) {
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
        <span className="why-lang">{LANGS[l]}{held || hover ? ' — paused' : ''}</span>
        <span className="why-controls">
          <button type="button" aria-label="previous language" onClick={() => goTo(i - 1)}>&lsaquo;</button>
          <button type="button" aria-pressed={held} onClick={() => setHeld(h => !h)}>{held ? 'resume' : 'hold'}</button>
          <button type="button" aria-label="next language" onClick={() => goTo(i + 1)}>&rsaquo;</button>
        </span>
      </div>
    </div>
  );
}

type SortKey = 'anon_id' | 'status' | 'days_in_system' | 'days_held' | 'checkins' | 'last_seen';

// Aggregate statistics for administrations/NGOs, framed by the EU Pact on
// Migration and Asylum (2024): 6-month decision deadline, detention as short
// as possible. Pure HTML/CSS bars, no chart dependency.
function Stats({ t }: { t: Record<string, string> }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { fetch('/api/stats').then(r => r.json()).then(setD); }, []);
  if (!d) return <div className="card">…</div>;
  const total = d.by_status.reduce((s: number, r: any) => s + r.n, 0) || 1;
  const maxCases = Math.max(...d.by_center.map((c: any) => c.cases), 1);
  const Bar = ({ frac, color }: { frac: number; color: string }) => (
    <div className="bar"><div className="bar-fill" style={{ width: `${Math.max(2, frac * 100)}%`, background: color }} /></div>
  );
  return (
    <>
      <div className="card">
        <h3>{t.byStatus}</h3>
        {d.by_status.map((r: any) => (
          <div key={r.status} className="stat-row">
            <span className="stat-label">{t['st_' + r.status] || r.status}</span>
            <Bar frac={r.n / total} color={SCOL[r.status] || '#9ca3af'} />
            <span className="stat-n">{r.n}</span>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>{t.byCenter}</h3>
        {d.by_center.map((c: any) => (
          <div key={c.center} className="stat-row">
            <span className="stat-label" title={c.center}>{c.center}</span>
            <Bar frac={c.cases / maxCases} color={c.type === 'detention' ? SCOL.detention : c.type === 'reception' ? SCOL.reception : '#64748b'} />
            <span className="stat-n">{c.cases} / {c.avg_days ?? '—'} {t.avgDays}</span>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>{t.euOver6m} ({d.long_waits.length})</h3>
        {d.long_waits.slice(0, 10).map((r: any) => (
          <div key={r.anon_id} className="stat-row">
            <span className="stat-label mono">{r.anon_id}</span>
            <span className="stat-n">{r.days} {t.days.toLowerCase()}</span>
          </div>
        ))}
        <h3>{t.euDetLong} ({d.detention_over_60d.length})</h3>
        {d.detention_over_60d.slice(0, 10).map((r: any) => (
          <div key={r.anon_id} className="stat-row">
            <span className="stat-label mono">{r.anon_id}</span>
            <span className="stat-n" style={{ color: SCOL.detention }}>{r.days} {t.daysHeld.toLowerCase()}</span>
          </div>
        ))}
        <h3>{t.missing30} ({d.missing_30d.length})</h3>
        {d.missing_30d.slice(0, 10).map((r: any) => (
          <div key={r.anon_id} className="stat-row">
            <span className="stat-label mono">{r.anon_id}</span>
            <span className="stat-n">{fmt(r.last_seen)}</span>
          </div>
        ))}
        <p className="hint">{t.euNote}</p>
        <div className="btnrow">
          <a href="/api/stats.csv"><button>CSV: {t.byCenter}</button></a>
          <a href="/api/public.csv"><button>CSV: {t.public}</button></a>
        </div>
      </div>
    </>
  );
}

function PublicTable({ t, lang, onOpenCase }: { t: Record<string, string>; lang: Lang; onOpenCase: () => void }) {
  const [rows, setRows] = useState<PubRow[]>([]);
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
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
    return [...v].sort((a, b) => {
      const x = a[sort] ?? '', y = b[sort] ?? '';
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, q, st, sort, dir]);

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
    <th className="sortable" onClick={() => clickSort(k)}>{label}{sort === k ? (dir === 1 ? ' \u2191' : ' \u2193') : ''}</th>
  );

  if (adding) return <Register t={t} lang={lang} onBack={() => setAdding(false)} onDone={onOpenCase} />;

  return (
    <>
      <div className="add-case" onClick={() => setAdding(true)} role="button">
        <span className="plus">+</span>
        <div><b>{t.addCase}</b><div className="hint">{t.addCaseHint}</div></div>
      </div>
      <div className="card">
        <div className="filters">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t.filterPh} />
          <select value={st} onChange={e => setSt(e.target.value)} style={{ width: 'auto' }}>
            <option value="">{t.allStatuses}</option>
            {STATUSES.map(s => <option key={s} value={s}>{t['st_' + s]}</option>)}
          </select>
        </div>
        <div className="tbl-scroll">
          <table>
            <thead><tr>
              <Th k="anon_id" label={t.anonId} />
              <Th k="status" label={t.status} />
              <Th k="days_in_system" label={t.days} />
              <Th k="days_held" label={t.daysHeld} />
              <th>{t.activity}</th>
              <Th k="last_seen" label={t.lastSeen} />
            </tr></thead>
            <tbody>
              {view.map(r => (
                <>
                  <tr key={r.anon_id} className={`rowbtn ${open === r.anon_id ? 'openrow' : ''}`} onClick={() => toggle(r.anon_id)}>
                    <td className="mono">{r.has_alert && <span className="alert-flag">! </span>}{r.anon_id}</td>
                    <td><span className={`pill ${r.status || ''}`}>{t['st_' + (r.status || 'unknown')] || r.status}</span></td>
                    <td className={r.days_in_system > 180 ? 'days-bad' : ''}>{r.days_in_system}</td>
                    <td className={r.days_held > 90 ? 'days-bad' : ''}>{r.days_held || '—'}</td>
                    <td><Spark act={r.activity} from={r.activity[0]?.[0] || r.last_seen || ''} /></td>
                    <td>{fmt(r.last_seen)}</td>
                  </tr>
                  {open === r.anon_id && (
                    <tr key={r.anon_id + '-d'} className="detail-row"><td colSpan={6}>
                      <div className="detail-flex">
                        <Timeline events={detail[r.anon_id] || []} t={t} />
                        <div className="detail-qr">
                          <QRCodeSVG value={`${location.origin}/?id=${r.anon_id}`} size={84} />
                          <div className="hint">{t.qrHint}</div>
                          {r.center && <div className="tl-sub">{r.center}</div>}
                        </div>
                      </div>
                    </td></tr>
                  )}
                </>
              ))}
              {!view.length && <tr><td colSpan={6}>{t.none}</td></tr>}
            </tbody>
          </table>
        </div>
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
function saveSession(s: Session, rejoinKey?: string) {
  localStorage.setItem('anon_id', s.anon_id);
  localStorage.setItem('token', s.token);
  if (rejoinKey) localStorage.setItem('rejoin_key', rejoinKey);
}

// One-tap registration. Server assigns a random 6-digit PIN (user may choose
// their own). Result screen = the ONE thing to save: QR + link + PIN.
function Register({ t, lang, onBack, onDone }: { t: Record<string, string>; lang: Lang; onBack: () => void; onDone: (s: Session) => void }) {
  const [res, setRes] = useState<{ anon_id: string; token: string; pin: string; rejoin_key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ownPin, setOwnPin] = useState(false);
  const [pin, setPin] = useState('');
  const [copied, setCopied] = useState(false);
  const doReg = async (chosenPin?: string) => {
    setBusy(true);
    const r = await fetch('/api/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang, ...(chosenPin ? { pin: chosenPin } : {}) }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return;
    setRes(d);
    saveSession(d, d.rejoin_key);
  };
  const link = res ? `${location.origin}/?rejoin=${res.rejoin_key}` : '';
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ } };
  if (res) {
    return (
      <div className="card center-card">
        <div className="secret"><b>! {t.saveLink}</b><div className="hint" style={{ marginTop: 4 }}>{t.screenshotHint}</div></div>
        <div className="save-grid">
          <div className="save-qr"><QRCodeSVG value={link} size={180} marginSize={2} /></div>
          <div className="save-facts">
            <label>{t.yourId}</label>
            <div className="mono big-id">{res.anon_id}</div>
            <label>{t.pinYour}</label>
            <div className="big-pin">{res.pin}</div>
            <p className="hint">{t.pinRemember}</p>
          </div>
        </div>
        <label>{t.rejoinLink}</label>
        <div className="linkrow">
          <span className="mono linktext">{link}</span>
          <button onClick={copy}>{copied ? t.copied : t.copyLink}</button>
        </div>
        <button className="primary wide" onClick={() => onDone(res)}>{t.openCase}</button>
      </div>
    );
  }
  return (
    <div className="card center-card">
      <p className="hint">{t.addCaseHint}</p>
      {!ownPin ? (
        <>
          <button className="primary wide" disabled={busy} onClick={() => doReg()}>{t.registerBtn}</button>
          <div className="btnrow" style={{ justifyContent: 'center' }}>
            <button onClick={() => setOwnPin(true)}>{t.pinChoose}</button>
            <button onClick={onBack}>←</button>
          </div>
        </>
      ) : (
        <>
          <label>{t.pinYour}</label>
          <PinPad value={pin} onChange={setPin} />
          <div className="btnrow" style={{ justifyContent: 'center' }}>
            <button className="primary" disabled={busy || pin.length !== 6} onClick={() => doReg(pin)}>{t.pinKeep}</button>
            <button onClick={() => { setOwnPin(false); setPin(''); }}>←</button>
          </div>
        </>
      )}
    </div>
  );
}

// Rejoin: link / camera QR / screenshot QR, always followed by the 6-digit PIN.
function Rejoin({ t, presetKey, onBack, onDone }: { t: Record<string, string>; presetKey?: string; onBack: () => void; onDone: (s: Session) => void }) {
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
      <p className="hint">{t.rejoinHint}</p>
      {!key && (
        <>
          {scanning ? (
            <div className="cam-wrap">
              <video ref={videoRef} className="cam" muted />
              <button onClick={stopCam}>✕</button>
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
            <input className="mono" value={paste} onChange={e => setPaste(e.target.value)} placeholder="https://…?rejoin=…" />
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
          ? <button onClick={() => { setKey(''); setPin(''); setErr(''); }}>← {t.back}</button>
          : <button onClick={onBack}>← {t.back}</button>}
      </div>
    </div>
  );
}

// Claim a pre-printed invite sticker: choose a PIN, case is created, and the
// printed QR itself becomes the personal rejoin QR (keep the sticker!).
function ClaimInvite({ t, lang, inviteKey, onRejoin, onDone }: { t: Record<string, string>; lang: Lang; inviteKey: string; onRejoin: () => void; onDone: (s: Session) => void }) {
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
      body: JSON.stringify({ key: inviteKey, pin: p, lang }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setErr(d.error || '?'); if (r.status === 409) setState('used'); return; }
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
        <div className="secret"><b>! {t.pinRemember}</b></div>
        <label>{t.yourId}</label>
        <div className="mono big-id">{res.anon_id}</div>
        <label>{t.pinYour}</label>
        <div className="big-pin">{res.pin}</div>
        <p className="hint">{t.inviteHint}</p>
        <button className="primary wide" onClick={() => onDone(res)}>{t.openCase}</button>
      </div>
    );
  }
  return (
    <div className="card center-card">
      <h3>{t.inviteTitle}</h3>
      <p className="hint">{t.inviteHint}</p>
      <label>{t.pinYour}</label>
      <PinPad value={pin} onChange={v => { setPin(v); setErr(''); }} />
      <button className="primary wide" disabled={busy || pin.length !== 6} onClick={() => claim(pin)}>{t.inviteClaim}</button>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function MyCase({ t, lang, presetId, rejoinKey, inviteKey }: { t: Record<string, string>; lang: Lang; presetId?: string; rejoinKey?: string; inviteKey?: string }) {
  const [anonId, setAnonId] = useState(presetId || localStorage.getItem('anon_id') || '');
  const [token, setToken] = useState(rejoinKey || inviteKey ? '' : localStorage.getItem('token') || '');
  const [mode, setMode] = useState<'welcome' | 'register' | 'rejoin' | 'invite' | 'case'>(
    inviteKey ? 'invite' : rejoinKey ? 'rejoin' : localStorage.getItem('token') ? 'case' : 'welcome');
  const [status, setStatus] = useState('reception');
  const [centerId, setCenterId] = useState('');
  const [note, setNote] = useState('');
  const [useGps, setUseGps] = useState(true);
  const [centers, setCenters] = useState<Center[]>([]);
  const [msg, setMsg] = useState('');
  const [share, setShare] = useState('');
  const [hist, setHist] = useState<any[]>([]);
  const [chain, setChain] = useState<null | boolean>(null);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [apptTitle, setApptTitle] = useState('');
  const [apptDue, setApptDue] = useState('');
  const [codes, setCodes] = useState<any[]>([]);
  const [accesses, setAccesses] = useState<any[]>([]);
  useEffect(() => { fetch('/api/centers').then(r => r.json()).then(setCenters); }, []);
  useEffect(() => { if (anonId && token) { localStorage.setItem('anon_id', anonId); localStorage.setItem('token', token); } }, [anonId, token]);
  const hdrs = { 'Content-Type': 'application/json', 'X-Case-Token': token };
  const ready = !!(anonId && token);

  const gps = async (): Promise<{ lat: number | null; lon: number | null }> => {
    if (!useGps || !navigator.geolocation) return { lat: null, lon: null };
    try {
      const p = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 8000 }));
      return { lat: p.coords.latitude, lon: p.coords.longitude };
    } catch { return { lat: null, lon: null }; }
  };

  const checkin = async () => {
    const { lat, lon } = await gps();
    const body = { anon_id: anonId, status, center_id: centerId ? Number(centerId) : null, lat, lon, note: note || null };
    try {
      const r = await fetch('/api/checkin', { method: 'POST', headers: hdrs, body: JSON.stringify(body) });
      if (r.status === 503 && (await r.clone().json().catch(() => ({}))).error === 'offline') throw new Error('offline');
      setMsg(r.ok ? t.sent : (await r.json()).error);
    } catch {
      // offline: queue locally, replayed automatically when back online
      enqueue({ path: '/api/checkin', body, token });
      setMsg(t.queued);
    }
  };

  const alert_ = async () => {
    const { lat, lon } = await gps();
    const body = { anon_id: anonId, lat, lon };
    try {
      const r = await fetch('/api/alert', { method: 'POST', headers: hdrs, body: JSON.stringify(body) });
      if (r.status === 503 && (await r.clone().json().catch(() => ({}))).error === 'offline') throw new Error('offline');
      setMsg(r.ok ? t.alertSent : (await r.json()).error);
    } catch {
      enqueue({ path: '/api/alert', body, token });
      setMsg(t.queued);
    }
  };

  const resolveAlert = async () => {
    const r = await fetch('/api/alert/resolve', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId }) });
    setMsg(r.ok ? t.alertResolved : (await r.json()).error);
  };

  const downloadIcs = () => { window.open(`/api/appointments/${anonId}/calendar.ics?token=${encodeURIComponent(token)}`, '_blank'); };

  // Printable one-pager: rejoin QR (works with memorized PIN), open appointments,
  // verification URL. For people without a reliable phone — the printed sheet
  // plus the 6-digit PIN alone recovers the case on any borrowed phone.
  const printSheet = () => {
    const qr = document.getElementById('case-qr')?.outerHTML || '';
    const rejoinKey_ = localStorage.getItem('rejoin_key');
    const link = rejoinKey_ ? `${location.origin}/?rejoin=${rejoinKey_}` : `${location.origin}/?id=${anonId}`;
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
      <table><tr><th>${t.apptTitlePh}</th><th>Date</th></tr>
      ${open_.map(a => `<tr><td>${a.title}</td><td>${new Date(a.due_ts).toLocaleString()}</td></tr>`).join('') || '<tr><td colspan=2>—</td></tr>'}
      </table>
      <p class="foot">${t.verify}: ${location.origin}/api/audit/${anonId}<br>${t.privacy}</p>
      </body></html>`);
    w.document.close(); w.focus(); w.print();
  };

  const [docType, setDocType] = useState('bescheid');
  const upload = async (f: File) => {
    const buf = await f.arrayBuffer();
    const b64 = btoa(new Uint8Array(buf).reduce((s, b) => s + String.fromCharCode(b), ''));
    const r = await fetch('/api/document', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, name: f.name, mime: f.type, data: b64, doc_type: docType }) });
    setMsg(r.ok ? t.sent : (await r.json()).error);
  };

  const consent = async () => {
    const r = await fetch('/api/consent', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId }) });
    if (r.ok) { setShare((await r.json()).code); loadCodes(); }
  };

  const loadCodes = async () => {
    const r = await fetch(`/api/consents/${anonId}`, { headers: hdrs });
    if (r.ok) { const d = await r.json(); setCodes(d.consents); setAccesses(d.accesses); }
  };

  const revoke = async (code: string) => {
    await fetch('/api/consent/revoke', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, code }) });
    loadCodes();
  };

  const loadHist = async () => {
    const r = await fetch(`/api/case/${anonId}`, { headers: hdrs });
    if (r.ok) setHist((await r.json()).events); else setMsg((await r.json()).error);
    const a = await fetch(`/api/audit/${anonId}`);
    if (a.ok) setChain((await a.json()).chain_intact);
    loadAppts(); loadCodes();
  };

  const loadAppts = async () => {
    const r = await fetch(`/api/appointments/${anonId}`, { headers: hdrs });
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

  const exportCase = () => { window.open(`/api/export/${anonId}?token=${encodeURIComponent(token)}`, '_blank'); };

  const erase = async () => {
    if (!confirm(t.eraseConfirm)) return;
    const r = await fetch('/api/erase', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId }) });
    setMsg(r.ok ? t.erased : (await r.json()).error);
    if (r.ok) { setHist([]); setShare(''); setCodes([]); }
  };

  const now = Date.now();
  const openSession = (s: Session) => { setAnonId(s.anon_id); setToken(s.token); setMode('case'); history.replaceState(null, '', '/'); };

  if (mode === 'welcome') {
    return (
      <div className="card center-card welcome">
        <button className="primary wide" onClick={() => setMode('register')}>{t.newHere} — {t.registerBtn}</button>
        <button className="wide" onClick={() => setMode('rejoin')}>{t.haveCase} — {t.rejoinTitle}</button>
      </div>
    );
  }
  if (mode === 'register') return <Register t={t} lang={lang} onBack={() => setMode('welcome')} onDone={openSession} />;
  if (mode === 'rejoin') return <Rejoin t={t} presetKey={rejoinKey} onBack={() => setMode(token ? 'case' : 'welcome')} onDone={openSession} />;
  if (mode === 'invite') return <ClaimInvite t={t} lang={lang} inviteKey={inviteKey!} onRejoin={() => setMode('rejoin')} onDone={openSession} />;

  return (
    <>
      <div className="card">
        <div className="case-head">
          <div><label>{t.anonId}</label><div className="mono big-id">{anonId}</div></div>
          <button onClick={() => setMode('rejoin')}>{t.rejoinTitle}</button>
        </div>
        <label>{t.statusL}</label>
        <select value={status} onChange={e => setStatus(e.target.value)}>
          {STATUSES.map(s => <option key={s} value={s}>{t['st_' + s]}</option>)}
        </select>
        <label>{t.center}</label>
        <select value={centerId} onChange={e => setCenterId(e.target.value)}>
          <option value="">{t.none}</option>
          {centers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label>{t.note}</label>
        <input value={note} onChange={e => setNote(e.target.value)} />
        <label><input type="checkbox" style={{ width: 'auto' }} checked={useGps} onChange={e => setUseGps(e.target.checked)} /> {t.useGps}</label>
        <div className="btnrow">
          <button className="primary" onClick={checkin} disabled={!ready}>{t.send}</button>
          <button className="danger" onClick={alert_} disabled={!ready}>! {t.alertBtn}</button>
          <button onClick={resolveAlert} disabled={!ready}>{t.resolveBtn}</button>
          <button onClick={printSheet} disabled={!ready}>{t.printBtn}</button>
        </div>
        <div style={{ display: 'none' }}><QRCodeSVG id="case-qr" value={localStorage.getItem('rejoin_key') ? `${location.origin}/?rejoin=${localStorage.getItem('rejoin_key')}` : `${location.origin}/?id=${anonId}`} size={140} /></div>
        {msg && <p className={msg === t.sent || msg === t.alertSent || msg === t.erased ? 'ok' : 'err'}>{msg}</p>}
      </div>

      <div className="card">
        <h3>{t.appointments}</h3>
        <div className="row">
          <div><input value={apptTitle} onChange={e => setApptTitle(e.target.value)} placeholder={t.apptTitlePh} /></div>
          <div><input type="datetime-local" value={apptDue} onChange={e => setApptDue(e.target.value)} /></div>
        </div>
        <div className="btnrow">
          <button onClick={addAppt} disabled={!ready || !apptTitle || !apptDue}>{t.apptAdd}</button>
          <button onClick={loadAppts} disabled={!ready}>{t.load}</button>
          <button onClick={downloadIcs} disabled={!ready || !appts.some(a => !a.done)}>{t.icsBtn}</button>
        </div>
        <p className="hint">{t.icsHint}</p>
        {appts.filter(a => !a.done).map(a => (
          <div key={a.id} className={`appt ${Date.parse(a.due_ts) < now ? 'appt-over' : ''}`}>
            <div>
              <b>{a.title}</b> — {fmtT(a.due_ts)}
              {Date.parse(a.due_ts) < now && <span className="alert-flag"> {t.overdue}</span>}
            </div>
            <button onClick={() => doneAppt(a.id)}>{t.apptDone}</button>
          </div>
        ))}
      </div>

      <div className="card">
        <label>{t.uploadDoc}</label>
        <p className="hint">{t.docTypeHint}</p>
        <label>{t.docType}</label>
        <select value={docType} onChange={e => setDocType(e.target.value)}>
          {['bescheid', 'ladung', 'verfahrensanordnung', 'zustellung', 'karte', 'sonstiges'].map(d =>
            <option key={d} value={d}>{t['dt_' + d]}</option>)}
        </select>
        <input type="file" accept="image/*,.pdf" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
        <div className="btnrow">
          <button onClick={consent} disabled={!ready}>{t.shareBtn}</button>
          <button onClick={exportCase} disabled={!ready}>{t.exportBtn}</button>
        </div>
        {share && <div className="secret">{t.shareCode}: <b className="mono">{share}</b><br /><QRCodeSVG value={`${location.origin}/?id=${anonId}&share=${share}`} size={90} /></div>}
        {codes.length > 0 && (
          <>
            <h3>{t.myCodes}</h3>
            {codes.map(c => (
              <div key={c.code} className="appt">
                <span className="mono">{c.code}</span>
                <span className="hint">{c.revoked ? 'revoked' : `→ ${fmt(c.expires_at)}`}</span>
                {!c.revoked && <button onClick={() => revoke(c.code)}>{t.revoke}</button>}
              </div>
            ))}
            {accesses.length > 0 && (
              <>
                <h3>{t.accessLog}</h3>
                {accesses.slice(0, 10).map((a, i) => <div key={i} className="hint mono">{fmtT(a.ts)} · {a.code} · {a.action}</div>)}
              </>
            )}
          </>
        )}
      </div>

      <OfflineProof t={t} anonId={anonId} token={token} ready={ready} />

      <div className="card">
        <div className="btnrow">
          <button onClick={loadHist} disabled={!anonId}>{t.history} — {t.load}</button>
          <button className="danger" onClick={erase} disabled={!ready}>{t.eraseBtn}</button>
        </div>
        {chain !== null && <p className={chain ? 'ok' : 'err'}>{chain ? t.chainOk : t.chainBad}</p>}
        {hist.length > 0 && <Timeline events={hist} t={t} />}
      </div>
    </>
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
  const issue = async () => {
    setErr('');
    try {
      const r = await fetch(`/api/proof/${anonId}`, { headers: { 'X-Case-Token': token } });
      if (!r.ok) return setErr((await r.json()).error);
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
        <div className="proof-box">
          <QRCodeSVG value={proof.proof} size={220} marginSize={2} level="M" />
          <div className="tl-sub">
            <b className="mono">{proof.payload.id}</b> · {t['st_' + proof.payload.status] || proof.payload.status}
            {proof.payload.center ? ` · ${proof.payload.center}` : ''}
          </div>
          <div className="hint">{t.proofIssued}: {fmtT(proof.payload.iat)} · chain #{proof.payload.chain_len} · <span className="mono">{(proof.payload.chain_head || '').slice(0, 12)}…</span></div>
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
      <h3>{t.proofCheckTitle}</h3>
      <p className="hint">{t.proofCheckHint}</p>
      {scanning ? (
        <div className="cam-wrap">
          <video ref={videoRef} className="cam" muted />
          <button onClick={() => { stopRef.current?.(); stopRef.current = null; setScanning(false); }}>✕</button>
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
        <button disabled={!text.trim()} onClick={() => check(text)}>OK</button>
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

// Read-only caseworker/NGO view, opened via QR link ?id=...&share=...
function Caseworker({ t, anonId, share }: { t: Record<string, string>; anonId: string; share: string }) {
  const [events, setEvents] = useState<any[]>([]);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [chain, setChain] = useState<null | boolean>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      const r = await fetch(`/api/case/${anonId}?share=${share}`);
      if (!r.ok) { setErr((await r.json()).error); return; }
      setEvents((await r.json()).events);
      const a = await fetch(`/api/audit/${anonId}`);
      if (a.ok) setChain((await a.json()).chain_intact);
      const ap = await fetch(`/api/appointments/${anonId}?share=${share}`);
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
      {events.length > 0 && <Timeline events={events} t={t} />}
      {events.length > 0 && (
        <a href={`/api/export/${anonId}?share=${share}`} target="_blank" rel="noreferrer">{t.exportBtn}</a>
      )}
    </div>
  );
}

function Centers({ t }: { t: Record<string, string> }) {
  const [rows, setRows] = useState<Center[]>([]);
  useEffect(() => { fetch('/api/centers').then(r => r.json()).then(setRows); }, []);
  return (
    <div className="card">
      <div className="tbl-scroll">
        <table>
          <thead><tr><th>CC</th><th>{t.center}</th><th>{t.status}</th><th>Operator</th></tr></thead>
          <tbody>{rows.map(c => (
            <tr key={c.id} title={c.notes}>
              <td>{c.country}</td><td>{c.name}</td>
              <td><span className={`pill ${c.type === 'detention' ? 'detention' : c.type === 'reception' ? 'reception' : ''}`}>{c.type}</span></td>
              <td>{c.operator}</td>
            </tr>))}</tbody>
        </table>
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
    else setCreateErr(r.status === 401 ? t.staffKeyMissing : (await r.json()).error);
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
      <h3>{t.batchTitle}</h3>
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
            <button onClick={() => setBatch(null)}>← {t.back}</button>
          </div>
          <div style={{ display: 'none' }} ref={qrsRef}>
            {batch.keys.map((k, i) => (
              <div key={k} className="sticker">
                <QRCodeSVG value={`${location.origin}/?invite=${k}`} size={110} marginSize={2} />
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
