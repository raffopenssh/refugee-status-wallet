import { navigate } from './route';
import { AnchorH, useAnchorScroll } from './anchor';

// "#/license" (alias "#/lizenz"): the software is open source under MIT, and
// this page names every third-party source the product relies on. Kept in step
// with the LICENSE file at the repository root — change both or neither.
// DE/EN only, like About and Legal. No map attribution block: the app loads no
// tiles, no external fonts, no third-party API (see the CSP in vite.config.ts);
// the facility is matched on the device against our own seeded list.

const REPO = 'https://github.com/raffopenssh/refugee-status-wallet';
const YEAR0 = 2026;

type L = 'de' | 'en';

export default function License({ route }: { route: string[] }) {
  const fromUrl = route[0] === 'de' || route[0] === 'en' ? route[0] as L : null;
  const anchor = fromUrl ? route[1] : route[0];
  const l: L = fromUrl
    ?? ((navigator.languages || [navigator.language]).some(x => x.toLowerCase().startsWith('de')) ? 'de' : 'en');
  const setL = (x: L) => navigate('/license/' + x + (anchor ? '/' + anchor : ''), true);
  useAnchorScroll(anchor, [l]);
  const year = new Date().getFullYear();
  const span = year > YEAR0 ? `${YEAR0}–${year}` : `${YEAR0}`;
  const base = '/license/' + l;
  return (
    <div className="card legal" dir="ltr">
      <div className="about-head">
        <h2>{l === 'de' ? 'Lizenz und Datenquellen' : 'Licence and data sources'}</h2>
        <div className="btnrow">
          <button className={`sm${l === 'de' ? ' primary' : ''}`} onClick={() => setL('de')}>Deutsch</button>
          <button className={`sm${l === 'en' ? ' primary' : ''}`} onClick={() => setL('en')}>English</button>
        </div>
      </div>
      {l === 'de' ? <DE base={base} span={span} /> : <EN base={base} span={span} />}
    </div>
  );
}

type P = { base: string; span: string };

function Sources({ base, l }: { base: string; l: L }) {
  const de = l === 'de';
  return (<>
    <AnchorH base={base} id="daten" text={de ? 'Datenquellen' : 'Data sources'}>{de ? 'Datenquellen' : 'Data sources'}</AnchorH>
    <ul>
      <li>{de
        ? 'Einrichtungsverzeichnis (Namen, Art, Betreiber österreichischer Erstaufnahme-, Bundesbetreuungs- und Anhaltezentren), zusammengestellt aus öffentlichen Angaben von '
        : 'Facility directory (names, kinds and operators of Austrian reception, federal-care and detention facilities), compiled from public information of the '}
        <a href="https://www.bmi.gv.at/" rel="noreferrer">{de ? 'Bundesministerium für Inneres (BMI)' : 'Federal Ministry of the Interior (BMI)'}</a>
        {de ? ' und der ' : ' and the '}
        <a href="https://www.bbu.gv.at/" rel="noreferrer">BBU GmbH</a>
        {de ? '. Ungefähre Positionen (~110 m) wurden von Hand aus öffentlichen Adressen eingetragen.'
            : '. Approximate positions (~110 m) were entered by hand from public addresses.'}</li>
      <li>{de ? 'Sprachauswahl nach der ' : 'Language selection follows the '}
        <a href="https://www.bmi.gv.at/301/Statistiken/" rel="noreferrer">{de ? 'BMI-Asylstatistik' : 'BMI asylum statistics'}</a>.</li>
      <li>{de
        ? 'Von Nutzer:innen vorgeschlagene Einrichtungen werden unter denselben Bedingungen veröffentlicht (siehe '
        : 'Facilities proposed by users are published under the same terms (see '}
        <a href="#/datenschutz/daten-3-1">{de ? 'Datenschutz 3.1' : 'privacy notice 3.1'}</a>).</li>
    </ul>
    <AnchorH base={base} id="apis" text="APIs">APIs</AnchorH>
    <ul>
      <li><a href="https://www.w3.org/TR/geolocation/" rel="noreferrer">Geolocation API</a>{de
        ? ' — nur auf dem Gerät; es wird keine Position übertragen.'
        : ' — on the device only; no position is transmitted.'}</li>
      <li><a href="https://www.w3.org/TR/WebCryptoAPI/" rel="noreferrer">Web Crypto API</a>{de
        ? ' — Prüfung signierter Nachweise im Browser.'
        : ' — verification of signed proofs in the browser.'}</li>
      <li>{de
        ? 'Keine Kartenkacheln, Schriften, CDNs, Analysedienste oder fremden HTTP-Schnittstellen. Die Content-Security-Policy der App erlaubt keine externe Quelle.'
        : 'No map tiles, fonts, CDNs, analytics or third-party HTTP APIs. The app\u2019s Content Security Policy allows no external origin.'}</li>
    </ul>
    <AnchorH base={base} id="assets" text={de ? 'Grafik' : 'Assets'}>{de ? 'Grafik' : 'Assets'}</AnchorH>
    <ul>
      <li>{de ? 'App-Icon: ' : 'App icon: '}<a href="https://lucide.dev/icons/map-pin-check" rel="noreferrer">Lucide “map-pin-check”</a> (ISC).</li>
    </ul>
    <AnchorH base={base} id="bibliotheken" text={de ? 'Bibliotheken' : 'Libraries'}>{de ? 'Bibliotheken' : 'Libraries'}</AnchorH>
    <ul>
      <li><a href="https://react.dev/" rel="noreferrer">React</a> (MIT), <a href="https://vite.dev/" rel="noreferrer">Vite</a> (MIT)</li>
      <li><a href="https://github.com/zpao/qrcode.react" rel="noreferrer">qrcode.react</a> (ISC), <a href="https://github.com/cozmo/jsQR" rel="noreferrer">jsQR</a> (Apache-2.0)</li>
      <li><a href="https://expressjs.com/" rel="noreferrer">Express</a> (MIT), <a href="https://github.com/WiseLibs/better-sqlite3" rel="noreferrer">better-sqlite3</a> (MIT), <a href="https://sqlite.org/" rel="noreferrer">SQLite</a> (Public Domain)</li>
    </ul>
  </>);
}

function DE({ base, span }: P) {
  return (<>
    <AnchorH base={base} id="mit" text="Open Source (MIT)">Open Source (MIT)</AnchorH>
    <p>refugeestatus.eu ist freie Software. Der gesamte Quellcode — Server, App, Tests — steht
      unter der <a href="https://opensource.org/license/mit" rel="noreferrer">MIT-Lizenz</a> und
      kann geprüft, kopiert, verändert und weiterverwendet werden, auch kommerziell, solange der
      Lizenzhinweis erhalten bleibt.</p>
    <p>Copyright © {span} Raffael Hickisch.</p>
    <p>Quellcode und vollständiger Lizenztext: <a href={REPO} rel="noreferrer">{REPO.replace('https://', '')}</a></p>
    <p>Bei einem Register für genau diese Gruppe ist Offenheit keine Geste, sondern Voraussetzung:
      jedes Versprechen der <a href="#/datenschutz">Datenschutzerklärung</a> lässt sich am Code
      nachlesen, nicht nur an unserer Aussage.</p>
    <Sources base={base} l="de" />
  </>);
}

function EN({ base, span }: P) {
  return (<>
    <AnchorH base={base} id="mit" text="Open source (MIT)">Open source (MIT)</AnchorH>
    <p>refugeestatus.eu is free software. The entire source code — server, app, tests — is
      released under the <a href="https://opensource.org/license/mit" rel="noreferrer">MIT licence</a> and
      may be inspected, copied, modified and reused, commercially too, as long as the licence
      notice is kept.</p>
    <p>Copyright © {span} Raffael Hickisch.</p>
    <p>Source code and full licence text: <a href={REPO} rel="noreferrer">{REPO.replace('https://', '')}</a></p>
    <p>For a register serving exactly this group, openness is not a gesture but a precondition:
      every promise in the <a href="#/datenschutz/en">privacy notice</a> can be checked against
      the code, not just against our word.</p>
    <Sources base={base} l="en" />
  </>);
}
