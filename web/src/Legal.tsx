import { useEffect, useState } from 'react';
import { AnchorH, useAnchorScroll } from './anchor';

// rot13, same scheme as kohlschwarz.at, keeps the address out of crawlers
const r = (s: string) => s.replace(/[a-z]/gi, c =>
  String.fromCharCode((c <= 'Z' ? 90 : 122) >= c.charCodeAt(0) + 13 ? c.charCodeAt(0) + 13 : c.charCodeAt(0) + 13 - 26));
const NAME = r('Enssnry Uvpxvfpu');
const STREET = r('Tbyqfpuyntfgen') + String.fromCharCode(223) + r('r 23/18');
const EMAIL = r('enssnryuvpxvfpu+ershtrrfgnghf@tznvy.pbz');

export function Contact() {
  const [e, setE] = useState('');
  useEffect(() => { setE(EMAIL); }, []);
  return <a href={'mai' + 'lto:' + e}>{e}</a>;
}

// Both legal pages are addressable down to the single point: "#/datenschutz/daten-3-5"
// opens the privacy notice at the anti-sybil paragraph. Lawyers, DPAs and
// journalists cite paragraphs, not pages, and a page that cannot be cited
// precisely gets quoted approximately instead.
export default function Legal({ page, route }: { page: 'impressum' | 'datenschutz'; route: string[] }) {
  useAnchorScroll(route[0]);
  return page === 'impressum' ? <Impressum /> : <Datenschutz />;
}

function Impressum() {
  return (
    <div className="card legal" dir="ltr">
      <h2>Impressum</h2>
      <AnchorH base="/impressum" id="angaben" text="Angaben gemäß § 25 MedienG und § 5 ECG">Angaben gemäß § 25 MedienG und § 5 ECG</AnchorH>
      <p><b>Medieninhaber und Herausgeber:</b><br />
        {NAME}<br />{STREET}<br />1150 Wien<br />Österreich</p>
      <p><b>Kontakt:</b> E-Mail: <Contact /></p>
      <AnchorH base="/impressum" id="richtung" text="Grundlegende Richtung">Grundlegende Richtung</AnchorH>
      <p>refugeestatus.eu ist ein nicht-kommerzielles Projekt zur anonymen, unabhängigen und
        manipulationssicheren Dokumentation des Aufenthalts und Verfahrensstands geflüchteter
        Menschen in Europa. Die Anwendung dient der Information der Öffentlichkeit, der
        Unterstützung von Betroffenen und NGOs sowie der Demonstration datenschutzfreundlicher
        Dokumentationsmethoden.</p>
      <AnchorH base="/impressum" id="alpha" text="Alpha-Hinweis">Alpha-Hinweis</AnchorH>
      <p>Diese Anwendung befindet sich in einer frühen Alpha-Phase. Funktionen, Datenmodell und
        Verfügbarkeit können sich jederzeit ändern; ein dauerhafter Betrieb wird derzeit nicht
        garantiert. Verlassen Sie sich in rechtlich kritischen Situationen nicht ausschließlich
        auf diese Anwendung, sondern wenden Sie sich zusätzlich an eine Rechtsberatung.</p>
      <AnchorH base="/impressum" id="haftung" text="Haftungsausschluss">Haftungsausschluss</AnchorH>
      <p>Die Inhalte dieser Website wurden mit größtmöglicher Sorgfalt erstellt. Für die
        Richtigkeit, Vollständigkeit und Aktualität der Inhalte — insbesondere der von
        Nutzer:innen selbst eingetragenen Standorte, Status und Dokumente sowie des
        Verzeichnisses von Einrichtungen — kann keine Gewähr übernommen werden. Die Nutzung
        erfolgt auf eigene Gefahr. Für Inhalte externer Links (z. B. Rechtsberatungsstellen)
        sind ausschließlich deren Betreiber verantwortlich.</p>
      <AnchorH base="/impressum" id="urheberrecht" text="Urheberrecht">Urheberrecht</AnchorH>
      <p>Die durch den Seitenbetreiber erstellten Inhalte unterliegen dem österreichischen
        Urheberrecht. Soweit nicht anders angegeben, stehen Software und aggregierte,
        anonymisierte Daten unter einer offenen Lizenz zur Weiterverwendung zur Verfügung.</p>
    </div>
  );
}

function Datenschutz() {
  return (
    <div className="card legal" dir="ltr">
      <h2>Datenschutzerklärung</h2>
      <AnchorH base="/datenschutz" id="verantwortlicher" text="1. Verantwortlicher">1. Verantwortlicher</AnchorH>
      <p>{NAME}, {STREET}, 1150 Wien, Österreich — E-Mail: <Contact /></p>
      <AnchorH base="/datenschutz" id="anonymitaet" text="2. Grundprinzip: Anonymität">2. Grundprinzip: Anonymität</AnchorH>
      <p>Diese Anwendung ist bewusst so gestaltet, dass keine Klarnamen, Geburtsdaten oder
        behördlichen Aktenzeichen erhoben werden. Die Registrierung erzeugt ausschließlich eine
        zufällige anonyme ID und einen geheimen Zugangs-Token, der nur als Hash (SHA-256)
        gespeichert wird. Eine Zuordnung zu einer natürlichen Person ist uns technisch nicht
        möglich, solange Nutzer:innen keine identifizierenden Inhalte hochladen.</p>
      <AnchorH base="/datenschutz" id="daten" text="3. Erhobene Daten">3. Erhobene Daten</AnchorH>
      <p id="daten-3-1"><b>3.1 Selbst eingetragene Falldaten.</b> Zeitstempel, Status, Einrichtung, optionale
        GPS-Position, optionale Notizen und optionale Dokumentfotos. GPS, Notizen und Dokumente
        sind privat und nur mit dem geheimen Token der betroffenen Person oder einem von ihr
        ausgestellten, zeitlich befristeten und widerrufbaren Freigabecode abrufbar.
        Rechtsgrundlage: Art. 6 Abs. 1 lit. a DSGVO (Einwilligung); bei Dokumenten mit
        besonderen Kategorien Art. 9 Abs. 2 lit. a DSGVO (ausdrückliche Einwilligung).</p>
      <p id="daten-3-2"><b>3.2 Öffentliche Daten.</b> Öffentlich sichtbar sind nur: anonyme ID, Status,
        Zeitstempel, Zahl der Check-ins, Tage im System und ggf. der Name der Einrichtung —
        keine GPS-Punkte, Notizen oder Dokumente.</p>
      <p id="daten-3-3"><b>3.3 Zugriffsprotokoll.</b> Jeder Zugriff über einen Freigabecode wird protokolliert
        und ist für die betroffene Person einsehbar (Transparenz gem. Art. 15 DSGVO).</p>
      <p id="daten-3-4"><b>3.4 Server-Logfiles.</b> Die Anwendung selbst führt kein Zugriffsprotokoll: es werden
        zu Anfragen keine IP-Adressen, Referrer oder User-Agents gespeichert. Auch die Begrenzung
        der Registrierungen pro Netz arbeitet ausschließlich mit dem unter 3.5 beschriebenen
        gepfefferten, nach 7 Tagen gelöschten Hash. Auf Ebene des Hosters bzw. eines vorgelagerten
        Reverse-Proxys können systembedingt kurzzeitig technische Verbindungsdaten anfallen, auf
        die wir keinen Einfluss haben; Rechtsgrundlage insoweit Art. 6 Abs. 1 lit. f DSGVO
        (Betriebssicherheit).</p>
      <p id="daten-3-5"><b>3.5 Missbrauchsabwehr (Anti-Sybil).</b> Damit nicht eine einzelne Person hunderte
        Scheinfälle anlegen und die öffentlichen Zahlen verfälschen kann, verlangt jede
        Registrierung einen Rechennachweis (Proof of Work) des Browsers. Dessen Schwierigkeit
        richtet sich nach zwei Signalen: (a) der Anzahl bereits erfolgter Registrierungen aus
        demselben Netz, gespeichert ausschließlich als <i>sha256(täglich wechselndes
        Geheimnis + IP)</i> — die rohe IP-Adresse wird nicht gespeichert, Geheimnis und Hash
        werden nach 7 Tagen gelöscht, wodurch alte Werte dauerhaft nicht mehr umkehrbar sind;
        (b) einem <b>Geräte-Anker</b>: einer Zufallszahl, die Ihr Browser beim ersten Aufruf
        selbst erzeugt und lokal speichert. Serverseitig wird davon nur ein ebenso
        gepfefferter Hash gespeichert, getrennt von allen Falldaten und nach 2 Tagen gelöscht.
        <b>Es findet kein Geräte-Fingerprinting statt</b>: es werden keine Geräteeigenschaften
        ausgelesen (kein Canvas-, Schriften-, Hardware- oder Browser-Fingerprint), der Anker
        enthält keinerlei Information über Ihr Gerät, er wird mit dem Löschen der
        Website-Daten wertlos, und er wird niemals neben einem Fall gespeichert — zwei Fälle
        desselben Browsers sind für uns nachträglich nicht als zusammengehörig erkennbar. Der
        Anker dient ausschließlich der Preisbildung des Rechennachweises, nicht der
        Wiedererkennung von Personen. Ergänzend werden auffällige Muster (viele neue Fälle aus
        einem Netz am selben Tag ohne eigenständige Aktivität) automatisiert markiert; markierte
        Fälle werden aus den veröffentlichten Zahlen ausgenommen, aber niemals gelöscht, und die
        Markierung wird aufgehoben, sobald sich der Fall wie ein realer Verlauf verhält.
        Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Integrität
        der veröffentlichten Statistik und am Schutz vor automatisierter Massenanlage).</p>
      <AnchorH base="/datenschutz" id="cookies" text="4. Cookies">4. Cookies</AnchorH>
      <p>Diese Website verwendet keine Cookies und keine Tracking-Dienste von Drittanbietern.
        Anmeldedaten (anonyme ID, Token) sowie der unter 3.5 beschriebene Geräte-Anker werden
        ausschließlich lokal auf Ihrem Gerät (localStorage) gespeichert.</p>
      <AnchorH base="/datenschutz" id="speicherdauer" text="5. Speicherdauer und Löschung">5. Speicherdauer und Löschung</AnchorH>
      <p>Falldaten werden gespeichert, bis die betroffene Person die Löschung veranlasst. Die
        Anwendung bietet eine sofortige Selbstlöschung: private Daten (GPS, Notizen, Dokumente)
        werden unwiderruflich entfernt, alle Freigabecodes widerrufen; ein anonymer, nicht
        rückführbarer Eintrag bleibt für Statistik und Prüfkette erhalten (Art. 17 DSGVO).
        Server-Logfiles werden vom Hosting-Anbieter nach dessen Richtlinien aufbewahrt.</p>
      <AnchorH base="/datenschutz" id="rechte" text="6. Ihre Rechte">6. Ihre Rechte</AnchorH>
      <p>Sie haben das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung
        (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20 — als
        JSON-Export direkt in der Anwendung verfügbar) und Widerspruch (Art. 21 DSGVO).
        Auskunft und Export erfolgen über den geheimen Token direkt in der Anwendung, ohne dass
        wir Ihre Identität kennen müssen.</p>
      <AnchorH base="/datenschutz" id="beschwerde" text="7. Beschwerderecht">7. Beschwerderecht</AnchorH>
      <p>Österreichische Datenschutzbehörde, Barichgasse 40-42, 1030 Wien, www.dsb.gv.at</p>
      <AnchorH base="/datenschutz" id="hosting" text="8. Hosting">8. Hosting</AnchorH>
      <p>Diese Website wird bei exe.dev (Bold Software, Inc., USA) gehostet. Die Server befinden
        sich in den USA. Die Datenübermittlung erfolgt auf Grundlage von Art. 49 Abs. 1
        lit. a DSGVO (Einwilligung durch Nutzung) bzw. Art. 49 Abs. 1 lit. b DSGVO
        (Erfüllung des Nutzungsvertrags). Angesichts der Schutzbedürftigkeit der Zielgruppe
        ist für den Produktivbetrieb ein Umzug auf EU-Hosting vorgesehen.</p>
      <p><i>Stand: August 2026 — Alpha-Version</i></p>
    </div>
  );
}
