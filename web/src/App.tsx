import { useEffect, useMemo, useState } from 'react';
import Legal from './Legal';
import { QRCodeSVG } from 'qrcode.react';
import { LANGS, RTL, T, WHY, type Lang } from './i18n';
import './index.css';

type Tab = 'public' | 'mycase' | 'centers' | 'help' | 'impressum' | 'datenschutz';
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
              <b>{e.kind === 'document' ? `[doc] ${e.doc_name || ''}` : e.kind === 'checkin' ? (t['st_' + e.status] || e.status) : e.kind}</b>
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
  const [tab, setTab] = useState<Tab>(shareView ? 'mycase' : params.get('id') ? 'mycase' : 'public');
  // follow live browser language changes while the user hasn't chosen explicitly
  useEffect(() => {
    const onChange = () => { if (!localStorage.getItem('lang')) setLangState(detectLang()); };
    window.addEventListener('languagechange', onChange);
    return () => window.removeEventListener('languagechange', onChange);
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return (
    <div className="wrap" dir={RTL.includes(lang) ? 'rtl' : 'ltr'}>
      <div className="alpha">ALPHA — early test version. Do not rely on this alone in legal matters. / Frühe Testversion — keine alleinige Grundlage für rechtliche Schritte.</div>
      <header>
        <h1><span>[rs]</span> {t.title}</h1>
        <select style={{ width: 'auto' }} value={lang} onChange={e => setLang(e.target.value as Lang)}>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </header>
      <p className="tag">{t.tagline}</p>
      <nav>
        {(['public', 'mycase', 'centers', 'help'] as Tab[]).map(x =>
          <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t[x as 'public']}</button>)}
      </nav>
      {tab === 'public' && <><PublicTable t={t} lang={lang} /><Why lang={lang} /></>}
      {tab === 'mycase' && (shareView
        ? <Caseworker t={t} anonId={params.get('id')!} share={params.get('share')!} />
        : <MyCase t={t} presetId={params.get('id') || undefined} />)}
      {tab === 'centers' && <Centers t={t} />}
      {tab === 'help' && <Help />}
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

function PublicTable({ t, lang }: { t: Record<string, string>; lang: Lang }) {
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

  if (adding) return <Register t={t} lang={lang} onBack={() => setAdding(false)} />;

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

function Register({ t, lang, onBack }: { t: Record<string, string>; lang: Lang; onBack: () => void }) {
  const [res, setRes] = useState<{ anon_id: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const doReg = async () => {
    setBusy(true);
    const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang }) });
    const d = await r.json();
    setRes(d); setBusy(false);
    localStorage.setItem('anon_id', d.anon_id); localStorage.setItem('token', d.token);
  };
  return (
    <div className="card">
      {!res ? (
        <>
          <p className="hint">{t.addCaseHint}</p>
          <button className="primary" disabled={busy} onClick={doReg}>{t.registerBtn}</button>
          {' '}<button onClick={onBack}>←</button>
        </>
      ) : (
        <>
          <div className="secret"><b>! {t.saveWarning}</b></div>
          <label>{t.yourId}</label>
          <div className="mono" style={{ fontSize: 22 }}>{res.anon_id}</div>
          <label>{t.yourToken}</label>
          <div className="mono">{res.token}</div>
          <div className="qr">
            <div><QRCodeSVG value={JSON.stringify({ anon_id: res.anon_id, token: res.token })} size={160} /><div className="hint">{t.yourToken}</div></div>
            <div><QRCodeSVG value={`${location.origin}/?id=${res.anon_id}`} size={100} /><div className="hint">{t.qrHint}</div></div>
          </div>
          <button onClick={onBack}>OK</button>
        </>
      )}
    </div>
  );
}

function MyCase({ t, presetId }: { t: Record<string, string>; presetId?: string }) {
  const [anonId, setAnonId] = useState(presetId || localStorage.getItem('anon_id') || '');
  const [token, setToken] = useState(localStorage.getItem('token') || '');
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
  useEffect(() => { localStorage.setItem('anon_id', anonId); localStorage.setItem('token', token); }, [anonId, token]);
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
    const r = await fetch('/api/checkin', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, status, center_id: centerId ? Number(centerId) : null, lat, lon, note: note || null }) });
    setMsg(r.ok ? t.sent : (await r.json()).error);
  };

  const alert_ = async () => {
    const { lat, lon } = await gps();
    const r = await fetch('/api/alert', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, lat, lon }) });
    setMsg(r.ok ? t.alertSent : (await r.json()).error);
  };

  const upload = async (f: File) => {
    const buf = await f.arrayBuffer();
    const b64 = btoa(new Uint8Array(buf).reduce((s, b) => s + String.fromCharCode(b), ''));
    const r = await fetch('/api/document', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, name: f.name, mime: f.type, data: b64 }) });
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
  return (
    <>
      <div className="card">
        <div className="row">
          <div><label>{t.anonId}</label><input className="mono" value={anonId} onChange={e => setAnonId(e.target.value.toUpperCase())} placeholder="RS-XXXX-XXXX" /></div>
          <div><label>{t.token}</label><input className="mono" type="password" value={token} onChange={e => setToken(e.target.value)} /></div>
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
        </div>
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
        </div>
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
