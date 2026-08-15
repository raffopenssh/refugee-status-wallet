import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { LANGS, RTL, T, type Lang } from './i18n';
import './index.css';

type Tab = 'public' | 'register' | 'mycase' | 'centers';
type PubRow = { anon_id: string; status: string | null; last_seen: string | null; checkins: number; center: string | null; center_type: string | null; days_in_system: number };
type Center = { id: number; country: string; name: string; type: string; operator: string; notes: string };

const STATUSES = ['free', 'reception', 'detention', 'deported', 'released', 'unknown'] as const;

function fmt(ts?: string | null) { return ts ? new Date(ts).toLocaleString() : '—'; }

export default function App() {
  const [lang, setLang] = useState<Lang>((localStorage.getItem('lang') as Lang) || 'en');
  const t = T[lang];
  const [tab, setTab] = useState<Tab>('public');
  useEffect(() => { localStorage.setItem('lang', lang); }, [lang]);

  return (
    <div className="wrap" dir={RTL.includes(lang) ? 'rtl' : 'ltr'}>
      <header>
        <h1><span>[rs]</span> {t.title}</h1>
        <select style={{ width: 'auto' }} value={lang} onChange={e => setLang(e.target.value as Lang)}>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </header>
      <p className="tag">{t.tagline}</p>
      <nav>
        {(['public', 'register', 'mycase', 'centers'] as Tab[]).map(x =>
          <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t[x]}</button>)}
      </nav>
      {tab === 'public' && <PublicTable t={t} />}
      {tab === 'register' && <Register t={t} lang={lang} />}
      {tab === 'mycase' && <MyCase t={t} />}
      {tab === 'centers' && <Centers t={t} />}
      <footer>{t.privacy}</footer>
    </div>
  );
}

function PublicTable({ t }: { t: Record<string, string> }) {
  const [rows, setRows] = useState<PubRow[]>([]);
  useEffect(() => { fetch('/api/public').then(r => r.json()).then(setRows); }, []);
  return (
    <div className="card">
      <table>
        <thead><tr><th>{t.anonId}</th><th>{t.status}</th><th>{t.days}</th><th>{t.checkins}</th><th>{t.center}</th><th>{t.lastSeen}</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.anon_id}>
              <td className="mono">{r.anon_id}</td>
              <td><span className={`pill ${r.status || ''}`}>{t['st_' + (r.status || 'unknown')] || r.status}</span></td>
              <td className={r.days_in_system > 180 ? 'days-bad' : ''}>{r.days_in_system}</td>
              <td>{r.checkins}</td>
              <td>{r.center || t.none}</td>
              <td>{fmt(r.last_seen)}</td>
            </tr>))}
          {!rows.length && <tr><td colSpan={6}>{t.none}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Register({ t, lang }: { t: Record<string, string>; lang: Lang }) {
  const [res, setRes] = useState<{ anon_id: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const doReg = async () => {
    setBusy(true);
    const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang }) });
    setRes(await r.json()); setBusy(false);
  };
  return (
    <div className="card">
      {!res ? <button className="primary" disabled={busy} onClick={doReg}>{t.registerBtn}</button> : (
        <>
          <div className="secret"><b>! {t.saveWarning}</b></div>
          <label>{t.yourId}</label>
          <div className="mono" style={{ fontSize: 22 }}>{res.anon_id}</div>
          <label>{t.yourToken}</label>
          <div className="mono">{res.token}</div>
          <div className="qr">
            <QRCodeSVG value={JSON.stringify({ anon_id: res.anon_id, token: res.token })} size={160} />
            <QRCodeSVG value={`${location.origin}/?id=${res.anon_id}`} size={100} />
          </div>
        </>
      )}
    </div>
  );
}

function MyCase({ t }: { t: Record<string, string> }) {
  const [anonId, setAnonId] = useState(localStorage.getItem('anon_id') || '');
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
  useEffect(() => { fetch('/api/centers').then(r => r.json()).then(setCenters); }, []);
  useEffect(() => { localStorage.setItem('anon_id', anonId); localStorage.setItem('token', token); }, [anonId, token]);
  const hdrs = { 'Content-Type': 'application/json', 'X-Case-Token': token };

  const checkin = async () => {
    let lat: number | null = null, lon: number | null = null;
    if (useGps && navigator.geolocation) {
      try {
        const p = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 8000 }));
        lat = p.coords.latitude; lon = p.coords.longitude;
      } catch { /* offline / denied: still record */ }
    }
    const r = await fetch('/api/checkin', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, status, center_id: centerId ? Number(centerId) : null, lat, lon, note: note || null }) });
    setMsg(r.ok ? t.sent : (await r.json()).error);
  };

  const upload = async (f: File) => {
    const buf = await f.arrayBuffer();
    const b64 = btoa(new Uint8Array(buf).reduce((s, b) => s + String.fromCharCode(b), ''));
    const r = await fetch('/api/document', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId, name: f.name, mime: f.type, data: b64 }) });
    setMsg(r.ok ? t.sent : (await r.json()).error);
  };

  const consent = async () => {
    const r = await fetch('/api/consent', { method: 'POST', headers: hdrs, body: JSON.stringify({ anon_id: anonId }) });
    if (r.ok) setShare((await r.json()).code);
  };

  const loadHist = async () => {
    const r = await fetch(`/api/case/${anonId}`, { headers: hdrs });
    if (r.ok) setHist((await r.json()).events); else setMsg((await r.json()).error);
    const a = await fetch(`/api/audit/${anonId}`);
    if (a.ok) setChain((await a.json()).chain_intact);
  };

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
        <div style={{ marginTop: 12 }}>
          <button className="primary" onClick={checkin} disabled={!anonId || !token}>{t.send}</button>
          {' '}{msg && <span className={msg === t.sent ? 'ok' : 'err'}>{msg}</span>}
        </div>
      </div>
      <div className="card">
        <label>{t.uploadDoc}</label>
        <input type="file" accept="image/*,.pdf" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
        <button onClick={consent} disabled={!anonId || !token}>{t.shareBtn}</button>
        {share && <div className="secret">{t.shareCode}: <b className="mono">{share}</b> <QRCodeSVG value={`${location.origin}/?id=${anonId}&share=${share}`} size={90} /></div>}
      </div>
      <div className="card">
        <button onClick={loadHist} disabled={!anonId}>{t.history} — {t.load}</button>
        {chain !== null && <p className={chain ? 'ok' : 'err'}>{chain ? t.chainOk : t.chainBad}</p>}
        {hist.length > 0 && (
          <table>
            <thead><tr><th>#</th><th>ts</th><th>{t.status}</th><th>{t.center}</th><th>GPS</th><th>{t.note}</th></tr></thead>
            <tbody>{hist.map(e => (
              <tr key={e.seq}>
                <td>{e.seq}</td><td>{fmt(e.ts)}</td>
                <td>{e.kind === 'document' ? `[doc] ${e.doc_name}` : (t['st_' + e.status] || e.kind)}</td>
                <td>{e.center || '—'}</td>
                <td className="mono">{e.lat ? `${e.lat.toFixed(4)},${e.lon.toFixed(4)}` : '—'}</td>
                <td>{e.note || '—'}</td>
              </tr>))}</tbody>
          </table>)}
      </div>
    </>
  );
}

function Centers({ t }: { t: Record<string, string> }) {
  const [rows, setRows] = useState<Center[]>([]);
  useEffect(() => { fetch('/api/centers').then(r => r.json()).then(setRows); }, []);
  return (
    <div className="card">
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
  );
}
