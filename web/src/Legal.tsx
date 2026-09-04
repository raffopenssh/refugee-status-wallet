import { useEffect, useState } from 'react';
import { navigate } from './route';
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

type L = 'de' | 'en';

// Both legal pages are addressable down to the single point: "#/datenschutz/daten-3-5"
// opens the privacy notice at the anti-sybil paragraph. Lawyers, DPAs and
// journalists cite paragraphs, not pages. The language is an optional first
// segment ("#/datenschutz/en/daten-3-3"); old links without one keep working
// and follow the browser language. Section ids are identical in both languages,
// so switching keeps your place.
export default function Legal({ page, route }: { page: 'impressum' | 'datenschutz'; route: string[] }) {
  const fromUrl = route[0] === 'de' || route[0] === 'en' ? route[0] as L : null;
  const anchor = fromUrl ? route[1] : route[0];
  const l: L = fromUrl
    ?? ((navigator.languages || [navigator.language]).some(x => x.toLowerCase().startsWith('de')) ? 'de' : 'en');
  const setL = (x: L) => navigate('/' + page + '/' + x + (anchor ? '/' + anchor : ''), true);
  useAnchorScroll(anchor, [l]);
  const Body = page === 'impressum' ? (l === 'de' ? ImpressumDE : ImpressumEN)
    : (l === 'de' ? DatenschutzDE : DatenschutzEN);
  return (
    <div className="card legal" dir="ltr">
      <div className="about-head">
        <h2>{page === 'impressum' ? (l === 'de' ? 'Impressum' : 'Legal notice') : (l === 'de' ? 'Datenschutzerklärung' : 'Privacy notice')}</h2>
        <div className="btnrow">
          <button className={`sm${l === 'de' ? ' primary' : ''}`} onClick={() => setL('de')}>Deutsch</button>
          <button className={`sm${l === 'en' ? ' primary' : ''}`} onClick={() => setL('en')}>English</button>
        </div>
      </div>
      <Body base={'/' + page + '/' + l} />
    </div>
  );
}

type P = { base: string };

function ImpressumDE({ base }: P) {
  return (<>
    <AnchorH base={base} id="angaben" text="Angaben gemäß § 25 MedienG und § 5 ECG">Angaben gemäß § 25 MedienG und § 5 ECG</AnchorH>
    <p><b>Medieninhaber und Herausgeber:</b><br />
      {NAME}<br />{STREET}<br />1150 Wien<br />Österreich</p>
    <p><b>Kontakt:</b> E-Mail: <Contact /></p>
    <AnchorH base={base} id="richtung" text="Grundlegende Richtung">Grundlegende Richtung</AnchorH>
    <p>refugeestatus.eu ist ein nicht-kommerzielles Projekt zur anonymen, unabhängigen und
      manipulationssicheren Dokumentation des Aufenthalts und Verfahrensstands geflüchteter
      Menschen in Europa. Es verfolgt keine Gewinnabsicht und verwertet keine Nutzerdaten.</p>
    <AnchorH base={base} id="alpha" text="Alpha-Hinweis">Alpha-Hinweis</AnchorH>
    <p>Diese Anwendung befindet sich in einer frühen Alpha-Phase. Funktionen, Datenmodell und
      Verfügbarkeit können sich ändern; ein dauerhafter Betrieb wird derzeit nicht garantiert.
      Verlassen Sie sich in rechtlich kritischen Situationen nicht allein auf diese Anwendung,
      sondern wenden Sie sich zusätzlich an eine Rechtsberatung.</p>
    <AnchorH base={base} id="haftung" text="Haftungsausschluss">Haftungsausschluss</AnchorH>
    <p>Für die Richtigkeit, Vollständigkeit und Aktualität der Inhalte — insbesondere der von
      Nutzer:innen selbst eingetragenen Status und Dokumente sowie des Verzeichnisses von
      Einrichtungen — wird keine Gewähr übernommen. Für Inhalte externer Links sind deren
      Betreiber verantwortlich.</p>
    <AnchorH base={base} id="urheberrecht" text="Urheberrecht">Urheberrecht</AnchorH>
    <p>Die Software steht unter der MIT-Lizenz; aggregierte, anonymisierte Daten stehen zur
      Weiterverwendung zur Verfügung. Lizenztext und alle Datenquellen: <a href="#/lizenz">Open Source · Daten</a>.</p>
  </>);
}

function ImpressumEN({ base }: P) {
  return (<>
    <AnchorH base={base} id="angaben" text="Information under § 25 MedienG and § 5 ECG (Austria)">Information under § 25 MedienG and § 5 ECG (Austria)</AnchorH>
    <p><b>Media owner and publisher:</b><br />
      {NAME}<br />{STREET}<br />1150 Vienna<br />Austria</p>
    <p><b>Contact:</b> e-mail: <Contact /></p>
    <AnchorH base={base} id="richtung" text="Editorial purpose">Editorial purpose</AnchorH>
    <p>refugeestatus.eu is a non-commercial project for the anonymous, independent and
      tamper-evident documentation of the whereabouts and procedural status of refugees in
      Europe. It has no profit motive and does not exploit user data.</p>
    <AnchorH base={base} id="alpha" text="Alpha notice">Alpha notice</AnchorH>
    <p>This application is in an early alpha phase. Features, data model and availability may
      change; continuous operation is not currently guaranteed. In legally critical situations,
      do not rely on this application alone — also contact a legal advice service.</p>
    <AnchorH base={base} id="haftung" text="Disclaimer">Disclaimer</AnchorH>
    <p>No warranty is given for the accuracy, completeness or currency of the content — in
      particular the statuses and documents entered by users themselves and the directory of
      facilities. The operators of external links are responsible for their content.</p>
    <AnchorH base={base} id="urheberrecht" text="Copyright">Copyright</AnchorH>
    <p>The software is released under the MIT licence; aggregated, anonymised data are available
      for reuse. Licence text and all data sources: <a href="#/license/en">Open Source · Data</a>.</p>
  </>);
}

function DatenschutzDE({ base }: P) {
  return (<>
    <AnchorH base={base} id="verantwortlicher" text="1. Verantwortlicher">1. Verantwortlicher</AnchorH>
    <p>{NAME}, {STREET}, 1150 Wien, Österreich — E-Mail: <Contact /></p>

    <AnchorH base={base} id="anonymitaet" text="2. Grundprinzip: Anonymität — und ihre Grenzen">2. Grundprinzip: Anonymität — und ihre Grenzen</AnchorH>
    <p>Es werden keine Klarnamen, Geburtsdaten oder Aktenzeichen erhoben. Die Registrierung
      erzeugt nur eine zufällige anonyme ID und einen geheimen Zugangs-Token, der ausschließlich
      als SHA-256-Hash gespeichert wird. Wir kennen Ihren Namen nicht und können ihn nicht
      erfahren. Auch Ihre Sprachwahl bleibt auf dem Gerät — der Server speichert nicht, in
      welcher Sprache Sie die Anwendung benutzen.</p>
    <p><b>Trotzdem verarbeiten wir personenbezogene Daten</b>: Notizen, Fotos behördlicher
      Schriftstücke und Termintitel machen einen Menschen auch ohne Namen unterscheidbar
      (Art. 4 Nr. 1 DSGVO), und ein Bescheid lässt regelmäßig auf Herkunft, Religion oder
      Gesundheit schließen. Wir behandeln daher alle selbst eingetragenen Inhalte vorsorglich
      als <b>besondere Kategorien nach Art. 9 Abs. 1 DSGVO</b>. Die Konsequenzen: ausdrückliche
      Einwilligung (3.1), fallweise Verschlüsselung (3.6) und eine Löschung, die den Schlüssel
      zerstört, nicht nur die Anzeige (5).</p>

    <AnchorH base={base} id="daten" text="3. Erhobene Daten">3. Erhobene Daten</AnchorH>
    <p id="daten-3-1"><b>3.1 Selbst eingetragene Falldaten.</b> Zeitstempel, Status, Einrichtung,
      optionale Notizen, Termine und Dokumentfotos. Privat; abrufbar nur mit dem geheimen Token
      der betroffenen Person oder einem von ihr ausgestellten, befristeten und widerrufbaren
      Freigabecode. Rechtsgrundlage: Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO
      (ausdrückliche Einwilligung, je Vorgang — es gibt keinen Sammel-Haken; ein Widerruf wirkt
      für die Zukunft, für die Vergangenheit greift Abschnitt 5).</p>
    <p><b>Keine Standortdaten.</b> Es werden <b>keine Koordinaten</b> gespeichert — weder genaue
      noch gerundete. Welche Einrichtung ein Check-in nennt, ermittelt <b>Ihr Gerät</b>: Es
      vergleicht Ihre Position lokal mit der öffentlichen Einrichtungsliste, sendet nur den Namen
      und verwirft die Position. Eine gespeicherte Koordinate wäre ein Bewegungsprofil von
      Menschen, die oft verpflichtet sind, sich an einem bestimmten Ort aufzuhalten — der
      gefährlichste Datensatz in diesem Zusammenhang, und wir führen ihn nicht. Der Schalter
      „Meinen Standort verwenden“ bedeutet nur: auf diesem Gerät die Einrichtung ausfüllen; aus
      bedeutet, Sie wählen sie aus der Liste. Auch <b>in hochgeladenen Fotos</b> bleibt keine
      Position zurück: Kameras schreiben GPS-Position und Aufnahmezeit in die Datei (EXIF); die
      Anwendung entfernt diese Metadaten <b>auf dem Gerät, vor dem Upload</b>.</p>
    <p><i>Die einzige Ausnahme, und sie ist Ihre Entscheidung:</i> Wer eine fehlende Einrichtung
      für das öffentliche Verzeichnis <i>vorschlägt</i> oder bestätigt, übermittelt dafür eine
      auf ~110 m gerundete Position. Sie wird am Datensatz der <i>Einrichtung</i> gespeichert,
      nie an Ihrem Fall; in Ihrer Kette erscheint nur der Name. Bestätigungen werden als{' '}
      <span className="mono">sha256(Einrichtung|Fall)</span> gespeichert — gegen Doppelabstimmung,
      nicht zurücklesbar.</p>
    <p id="daten-3-1-art9"><b>Dokumente: ausdrückliche Einwilligung vor dem ersten Upload.</b>{' '}
      Vor dem ersten Dokument steht keine Schaltfläche, sondern ein Hinweis in einfacher Sprache,
      in allen Sprachen der Anwendung. Er nennt die drei entscheidenden Fakten (fallbezogener
      Schlüssel; öffnen kann nur, wem Sie einen Freigabecode geben; Löschung vernichtet den
      Schlüssel endgültig), die Grenze (keine Ende-zu-Ende-Verschlüsselung, 3.6) und die Bitte,
      <b> keine Pässe, Ausweise, Gesundheitsunterlagen und keine Fotos von Personen</b>{' '}
      hochzuladen — gedacht ist die Funktion für Verfahrensdokumente (Bescheid, Ladung,
      Zustellnachweis); Inhalte prüfen wir nicht. Erst nach der Zustimmung erscheint die
      Upload-Schaltfläche (Art. 9 Abs. 2 lit. a DSGVO); „Jetzt nicht“ ist ein gleichwertiger Weg
      zurück. Der Hinweis bleibt über der Schaltfläche abrufbar und widerrufbar; ein Widerruf
      wirkt für die Zukunft, für bereits Hochgeladenes ist die Löschung (5) der Weg. Dass Sie
      zugestimmt haben, wird <b>nur auf Ihrem Gerät</b> vermerkt, nicht bei uns — ein
      Serverprotokoll über die Einwilligung wäre genau eine weitere personenbezogene
      Aufzeichnung, die wir vermeiden.</p>
    <p id="daten-3-2"><b>3.2 Öffentliche Daten.</b> Öffentlich sichtbar sind nur: anonyme ID,
      Status, Zeitstempel, Zahl der Check-ins, Tage im System und ggf. der Name der Einrichtung —
      keine Notizen, keine Dokumente.</p>
    <p id="daten-3-3"><b>3.3 Zugriffsprotokoll in der Hash-Kette.</b> Jeder lesende Zugriff auf
      private Inhalte durch jemand anderen als die betroffene Person wird als Eintrag <b>in die
      Hash-Kette des Falls selbst</b> geschrieben (3.7) — nicht in eine Tabelle, die sich
      unbemerkt leeren ließe. Der Eintrag enthält Zeitpunkt, Art des Zugriffs (Fall gelesen,
      Dokument geöffnet, Export, Termine) und die <b>Kennung des benutzten Schlüssels</b>:{' '}
      <span className="mono">K-XXXX</span> für einen Freigabecode,{' '}
      <span className="mono">OP-XXXX</span> für den Betreiberschlüssel — zitierbare Bezeichnungen,
      keine Geheimnisse; der Freigabecode selbst steht in keinem Eintrag. Wiederholte Zugriffe
      desselben Schlüssels innerhalb von 15 Minuten werden zusammengefasst. Eigene Zugriffe der
      betroffenen Person werden nicht protokolliert (der eine fremde Zugriff darf nicht im
      eigenen Blättern untergehen). Zugriffseinträge ändern nie „zuletzt gesehen“, erscheinen
      nicht öffentlich und zählen nicht als Aktivität; in der öffentlichen Kettenprüfung ist die
      Zeile vorhanden, ihre Art aber unterdrückt — dass jemand eine Rechtsvertretung hat, ist
      selbst eine Information. Diese Einträge <b>überleben die Löschung</b> (5): sonst ließe sich
      ein Zugriff beseitigen, indem man der Person eine Löschung nahelegt. Art. 15 DSGVO ist hier
      keine Auskunftsanfrage, sondern eine Anzeige im Fall.</p>
    <p id="daten-3-4"><b>3.4 Keine Server-Logfiles, kein Referrer.</b> Die Anwendung führt kein
      Zugriffsprotokoll: keine IP-Adressen, Referrer oder User-Agents. Browser werden angewiesen,
      nie mitzuteilen, dass ein Klick von dieser Seite kam
      (<span className="mono">Referrer-Policy: no-referrer</span>) — schon „kommt von
      refugeestatus.eu“ ist für unsere Zielgruppe eine Information, die niemand sonst braucht,
      und ältere gedruckte Aufkleber tragen den Wiedereinstiegsschlüssel noch in der Adresse
      (4.2). Eine strikte Content-Security-Policy erlaubt dem Browser nur Ressourcen dieser
      Herkunft — möglich, weil die Anwendung nichts nachlädt: keine Schriftarten, kein CDN, keine
      Analyse, keine Karten, keine Inhalte Dritter. Private Antworten sind nie zwischenspeicherbar
      (<span className="mono">no-store</span>); Dokumente werden nur mit geprüftem Dateityp und
      unschädlichem Dateinamen ausgeliefert, damit ein Upload im Browser einer Beratungsstelle
      nicht als Programmcode laufen kann; Kamera und Standort sind auf diese Seite beschränkt,
      Mikrofon und Bezahlung ganz abgeschaltet (<span className="mono">Permissions-Policy</span>).
      Auf Ebene des Hosters können systembedingt kurzzeitig technische Verbindungsdaten anfallen,
      auf die wir keinen Einfluss haben. Rechtsgrundlage: Art. 6 Abs. 1 lit. f in Verbindung mit
      Art. 32 DSGVO.</p>
    <p id="daten-3-5"><b>3.5 Missbrauchsabwehr (Anti-Sybil).</b> Damit niemand hunderte
      Scheinfälle anlegen und die Zahlen verfälschen kann, verlangt jede Registrierung einen
      Rechennachweis (Proof of Work). Seine Schwierigkeit steigt mit (a) Registrierungen aus
      demselben Netz — gespeichert nur als <i>sha256(täglich wechselndes Geheimnis + IP)</i>,
      rohe IP nie, Geheimnis und Hash nach 7 Tagen gelöscht — und (b) einem <b>Geräte-Anker</b>:
      einer Zufallszahl, die Ihr Browser selbst erzeugt und lokal speichert; serverseitig nur als
      gepfefferter Hash, getrennt von allen Falldaten, nach 2 Tagen gelöscht. <b>Kein
      Geräte-Fingerprinting</b>: keine Geräteeigenschaften werden ausgelesen, der Anker enthält
      nichts über Ihr Gerät und wird nie neben einem Fall gespeichert — zwei Fälle desselben
      Browsers sind für uns nicht verknüpfbar. Auffällige Muster (viele neue Fälle aus einem Netz
      am selben Tag; mehrere junge Fälle, die im selben Zehn-Minuten-Fenster in derselben —
      ohnehin öffentlich sichtbaren — Einrichtung einchecken) werden automatisch markiert:
      markierte Fälle fallen aus den veröffentlichten Zahlen, werden aber nie gelöscht, und die
      Markierung wird aufgehoben, sobald sich der Fall wie ein realer Verlauf verhält.
      Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Integrität der veröffentlichten Statistik).</p>
    <p id="daten-3-6"><b>3.6 Verschlüsselung und Zugriff im Haus.</b> Alle privaten Inhalte —
      Notizen, Dateinamen, Dokumentinhalte, Termintitel — werden vor dem Schreiben in die
      Datenbank verschlüsselt (AES-256-GCM), mit einem eigenen zufälligen Schlüssel je Fall, der
      selbst nur verschlüsselt gespeichert ist. Wer eine Kopie der Datenbank erlangt —
      Beschlagnahme, Einbruch, Fehler — hat damit keinen Zugriff auf Inhalte. Die Grenze,
      ehrlich: <b>keine Ende-zu-Ende-Verschlüsselung</b> — damit ein Freigabecode einer NGO ein
      Dokument zeigen kann, muss der Server entschlüsseln können; ein Angreifer mit laufendem
      Serverzugriff könnte mitlesen. <b>Auch der Betreiber kann es technisch — aber nicht
      unbemerkt:</b> Die Stelle, an der ein Fallschlüssel ausgepackt wird, ist im Programm eine
      einzige, und sie schreibt jeden Vorgang nach 3.3 in die Kette. Ist die Herkunft eines
      Zugriffs unklar, wird er als Betreiberzugriff (<span className="mono">OP-XXXX</span>)
      eingetragen — ein fehlender Eintrag ist ein Fehler in unsere Richtung. Wer allerdings
      Datenbank- <i>und</i> Schlüsseldatei besitzt (etwa nach Beschlagnahme oder mit Root-Zugriff
      auf den Rechner), kann außerhalb dieses Programms entschlüsseln, und das kann kein
      Protokoll auf demselben Rechner erfassen. Die Zusage lautet also nicht „niemand kann
      lesen“, sondern: <b>kein Lesen über diesen Dienst bleibt unsichtbar</b> — und wir
      minimieren, was überhaupt gespeichert wird. Halten Sie ein Dokument für so gefährlich, dass
      ein einzelner Serverzugriff nicht passieren darf, laden Sie es nicht hoch; ein Check-in
      ohne Dokument ist auch ein Nachweis.</p>
    <p id="daten-3-7"><b>3.7 Manipulationssicherheit und Datenschutz gleichzeitig.</b> Jeder
      Eintrag hängt an einer Hash-Kette; nachträgliches Ändern oder Löschen fällt auf, weil jede
      Kette öffentlich nachprüfbar ist — das schützt auch vor uns. In die Kette geht nicht der
      Inhalt ein, sondern ein gesalzener Hash davon: Aus der Kette lässt sich nichts
      rekonstruieren oder erraten, und die Löschung nach Abschnitt 5 zerstört die Kette nicht —
      der Nachweis, dass Ihr Verlauf unverändert ist, bleibt Ihnen auch nach der Löschung.</p>

    <AnchorH base={base} id="cookies" text="4. Cookies und lokale Speicherung">4. Cookies und lokale Speicherung</AnchorH>
    <p><b>Diese Website setzt keine Cookies</b> — keine technisch notwendigen, keine
      Analyse-Cookies, keine Dritter; darum gibt es auch keinen Cookie-Banner. Was Ihr Gerät sich
      merken muss, bleibt auf dem Gerät (localStorage/sessionStorage) und wird nur mitgeschickt,
      wenn eine Anfrage es braucht: ID und Zugangs-Token, der Wiedereinstiegsschlüssel, Sprache,
      Standort-Schalter, die Offline-Warteschlange, der Vermerk über die Dokument-Einwilligung
      (nie an uns gesendet) und der Geräte-Anker (3.5). Löschen der Website-Daten im Browser
      entfernt alles — ohne QR-Code und PIN ist der Fall dann auch für Sie unerreichbar. Die
      Löschung nach Abschnitt 5 räumt dieses Gerät mit auf: Token, ID, Wiedereinstiegsschlüssel,
      Offline-Warteschlange (die Klartext-Notizen enthalten kann), Einwilligungsvermerk und alle
      zwischengespeicherten Serverantworten.</p>
    <p id="daten-4-2"><b>Geheimnisse stehen nicht in der Adresse.</b> Wiedereinstiegs-,
      Einladungsschlüssel und Freigabecodes reisen im <i>Fragment</i> eines Links (hinter dem{' '}
      <span className="mono">#</span>), das Browser <b>nie an den Server senden</b>; unmittelbar
      nach dem Öffnen wird es zusätzlich aus der Adresszeile entfernt (Chronik, Screenshots).
      Private Schnittstellen werden ohne Ihre ID in der Adresse aufgerufen
      (<span className="mono">/api/me/…</span>), sodass auch vorgelagerte Systeme nicht sehen,
      welcher Fall gelesen wurde. Ältere Links und gedruckte Aufkleber mit dem Schlüssel als
      Abfrageparameter funktionieren weiter; die Anwendung bietet dann an, QR-Code und Link zu
      ersetzen.</p>

    <AnchorH base={base} id="speicherdauer" text="5. Speicherdauer und Löschung">5. Speicherdauer und Löschung</AnchorH>
    <p>Falldaten bleiben gespeichert, bis die betroffene Person die Löschung veranlasst — der
      Zweck ist ein Nachweis über Monate und Jahre. Die Selbstlöschung („Meine privaten Daten
      löschen“) leert nicht bloß Felder, sondern <b>vernichtet den fallbezogenen Schlüssel</b>{' '}
      (Art. 17 DSGVO): Notizen, Dokumente und Termintitel sind danach auch dort unlesbar, wo wir
      sie nicht erreichen — in Sicherungskopien und jeder je angelegten Kopie der Datenbank.
      Zusätzlich werden Chiffrate überschrieben, Termine gelöscht, Freigabecodes widerrufen und
      Familienverknüpfungen getrennt. <b>Eine Wiederherstellung ist auch uns unmöglich</b> —
      nicht als Absichtserklärung, sondern weil der Schlüssel nicht mehr existiert; das gilt auch
      gegenüber späteren behördlichen Auskunftsverlangen. Bewusst bleiben: ein anonymer Reststand
      (ID, Zeitpunkte, Status), damit Statistik und Prüfkette nicht rückwirkend verfälscht werden
      (Art. 17 Abs. 3 DSGVO), als gelöscht gekennzeichnet — und die inhaltsfreien
      Zugriffseinträge (3.3). Sie erhalten eine dauerhaft abrufbare, maschinell geprüfte
      Bestätigung (<span className="mono">/api/erasure/&lt;ID&gt;</span>), dass der Schlüssel
      vernichtet ist und keine privaten Felder verblieben. Danach ist der Fall geschlossen: keine
      neuen Einträge mehr (HTTP 410), Lesen bleibt möglich — sonst könnte ein Gerät mit offener
      Offline-Warteschlange den Fall unbeabsichtigt wiederbeleben.</p>

    <AnchorH base={base} id="rechte" text="6. Ihre Rechte">6. Ihre Rechte</AnchorH>
    <p>Sie haben die Rechte aus Art. 15–21 DSGVO. Da wir Ihre Identität nicht kennen, müssen wir
      sie nicht prüfen: Token bzw. QR-Code und PIN sind der Nachweis. Alle Rechte werden direkt
      in der Anwendung ausgeübt — ohne Antrag, ohne Wartezeit:</p>
    <ul>
      <li><b>Auskunft und Datenübertragbarkeit:</b> „Mein Fall“ → Verlauf und Export (JSON mit
        allen Einträgen samt Anleitung, jeden Hash unabhängig von uns nachzurechnen).</li>
      <li><b>Löschung:</b> „Meine privaten Daten löschen“, mit den Wirkungen aus Abschnitt 5.</li>
      <li><b>Widerruf der Einwilligung:</b> jederzeit; Freigabecodes einzeln widerrufbar.</li>
      <li><b>Berichtigung:</b> Das Protokoll ist bewusst nicht überschreibbar — sonst wäre es als
        Nachweis wertlos. Korrektur erfolgt durch einen neuen Eintrag, der den alten
        richtigstellt; soll eine falsche Angabe verschwinden, ist die Löschung der Weg.</li>
    </ul>
    <p>Sie können sich auch an uns wenden (Abschnitt 1) — bitte ohne Falldaten oder Dokumente per
      E-Mail: Wir könnten sie nicht sicherer behandeln als die Anwendung selbst.</p>

    <AnchorH base={base} id="beschwerde" text="7. Beschwerderecht">7. Beschwerderecht</AnchorH>
    <p>Österreichische Datenschutzbehörde, Barichgasse 40-42, 1030 Wien, www.dsb.gv.at</p>

    <AnchorH base={base} id="hosting" text="8. Hosting">8. Hosting</AnchorH>
    <p>Diese Website wird bei exe.dev (Bold Software, Inc., USA) gehostet; die Server stehen in
      den USA. Übermittlung auf Grundlage von Art. 49 Abs. 1 lit. a und b DSGVO. Angesichts der
      Schutzbedürftigkeit der Zielgruppe ist für den Produktivbetrieb ein Umzug auf EU-Hosting
      vorgesehen.</p>
    <p><i>Stand: August 2026 — Alpha-Version</i></p>
  </>);
}

function DatenschutzEN({ base }: P) {
  return (<>
    <AnchorH base={base} id="verantwortlicher" text="1. Controller">1. Controller</AnchorH>
    <p>{NAME}, {STREET}, 1150 Vienna, Austria — e-mail: <Contact /></p>

    <AnchorH base={base} id="anonymitaet" text="2. Basic principle: anonymity — and its limits">2. Basic principle: anonymity — and its limits</AnchorH>
    <p>We do not collect real names, dates of birth or file numbers. Registration creates only
      a random anonymous ID and a secret access token, which is stored solely as a SHA-256 hash.
      We do not know your name and cannot discover it. Your language choice also remains on your
      device — the server does not store which language you use the application in.</p>
    <p><b>Nevertheless, we process personal data</b>: Notes, photos of official documents and
      appointment titles can distinguish a person even without a name (Art. 4(1) GDPR), and a
      decision will often reveal information about origin, religion or health. As a precaution,
      we therefore treat all content entered by users as <b>special categories of personal data
      under Art. 9(1) GDPR</b>. The consequences are: explicit consent (3.1), case-specific
      encryption (3.6), and deletion that destroys the key rather than merely hiding the data
      (5).</p>

    <AnchorH base={base} id="daten" text="3. Data collected">3. Data collected</AnchorH>
    <p id="daten-3-1"><b>3.1 Case data entered by users.</b> Timestamps, status, facility,
      optional notes, appointments and document photos. Private; accessible only with the
      affected person’s secret token or a temporary, revocable share code issued by that person.
      Legal basis: Art. 6(1)(a) and Art. 9(2)(a) GDPR (explicit consent for each action — there is
      no blanket checkbox; withdrawal applies to the future, while section 5 applies to existing
      data).</p>
    <p><b>No location data.</b> We store <b>no coordinates</b> — neither precise nor rounded.
      The facility named in a check-in is determined by <b>your device</b>: It compares your
      position locally with the public facility list, sends only the name and discards the
      position. Stored coordinates would create a movement profile of people who are often
      required to remain at a particular place — the most dangerous dataset in this context,
      and we do not keep it. The “Use my location” switch only means: fill in the facility on
      this device; when it is off, you select the facility from the list. Nor is any location
      retained <b>in uploaded photos</b>: Cameras write GPS location and capture time into the
      file (EXIF); the application removes this metadata <b>on the device, before upload</b>.</p>
    <p><i>The only exception, and it is your choice:</i> Anyone who <i>suggests</i> or confirms
      a missing facility for the public directory submits a location rounded to approximately
      110 metres for that purpose. It is stored with the <i>facility</i> record, never with your
      case; only the name appears in your chain. Confirmations are stored as{' '}
      <span className="mono">sha256(facility|case)</span> — to prevent duplicate voting, and
      cannot be reversed.</p>
    <p id="daten-3-1-art9"><b>Documents: explicit consent before the first upload.</b>{' '}
      Before the first document, there is no button but instead a plain-language notice in all
      languages of the application. It states the three key facts (case-specific key; only
      someone to whom you give a share code can open the document; deletion permanently destroys
      the key), the limitation (no end-to-end encryption, 3.6), and the request <b>not to upload
      passports, identity documents, health records or photos of people</b>{' '}— the feature is
      intended for procedural documents (decision, summons, proof of service); we do not review
      their content. The upload button appears only after consent is given (Art. 9(2)(a) GDPR);
      “Not now” is an equally valid way back. The notice remains accessible above the button and
      consent can be withdrawn; withdrawal applies to the future, while deletion (5) is the
      method for anything already uploaded. Your consent is recorded <b>only on your device</b>,
      not by us — a server record of consent would be precisely one more personal record that we
      avoid creating.</p>
    <p id="daten-3-2"><b>3.2 Public data.</b> Only the following are publicly visible: anonymous
      ID, status, timestamp, number of check-ins, days in the system and, where applicable, the
      facility name — no notes and no documents.</p>
    <p id="daten-3-3"><b>3.3 Access log in the hash chain.</b> Every read access to private
      content by someone other than the affected person is written as an entry <b>in the case’s
      own hash chain</b> (3.7) — not in a table that could be emptied unnoticed. The entry
      contains the time, type of access (case viewed, document opened, export, appointments) and
      the <b>identifier of the key used</b>:{' '}
      <span className="mono">K-XXXX</span> for a share code,{' '}
      <span className="mono">OP-XXXX</span> for the operator key — identifiers that can be
      referenced, not secrets; the share code itself is never included in an entry. Repeated
      access using the same key within 15 minutes is grouped together. The affected person’s own
      access is not logged (the one outside access must not get lost among their own browsing).
      Access entries never change “last seen”, are not shown publicly and do not count as
      activity; the row is present in the public chain verification, but its type is hidden —
      the fact that someone has legal representation is itself information. These entries
      <b>survive deletion</b> (5): otherwise, access could be erased by encouraging the person
      to delete their data. Art. 15 GDPR is implemented here not as an access request, but as a
      display within the case.</p>
    <p id="daten-3-4"><b>3.4 No server log files, no referrer.</b> The application keeps no
      access log: no IP addresses, referrers or user agents. Browsers are instructed never to
      disclose that a click came from this website
      (<span className="mono">Referrer-Policy: no-referrer</span>) — even “came from
      refugeestatus.eu” is information about our target group that nobody else needs, and older
      printed stickers still contain the rejoin key in the address (4.2). A strict
      Content-Security-Policy permits the browser to load resources only from this origin —
      possible because the application loads nothing externally: no fonts, no CDN, no analytics,
      no maps and no third-party content. Private responses must never be cached
      (<span className="mono">no-store</span>); documents are served only with a verified file
      type and a harmless file name, so that an upload cannot run as program code in the browser
      of an advice centre; camera and location access are restricted to this website, while
      microphone and payment access are disabled entirely
      (<span className="mono">Permissions-Policy</span>). At hosting-provider level, technical
      connection data may briefly be generated for system-related reasons beyond our control.
      Legal basis: Art. 6(1)(f) in conjunction with Art. 32 GDPR.</p>
    <p id="daten-3-5"><b>3.5 Abuse prevention (anti-Sybil).</b> To prevent anyone from creating
      hundreds of fake cases and distorting the figures, every registration requires a
      computational proof (proof of work). Its difficulty increases based on (a) registrations
      from the same network — stored only as <i>sha256(daily changing secret + IP)</i>, never as
      a raw IP address, with the secret and hash deleted after 7 days — and (b) a <b>device
      anchor</b>: a random number generated and stored locally by your browser; on the server it
      is stored only as a peppered hash, separately from all case data, and deleted after 2 days.
      <b>No device fingerprinting</b>: no device characteristics are read, the anchor contains
      no information about your device and is never stored alongside a case — we cannot link two
      cases from the same browser. Suspicious patterns (many new cases from one network on the
      same day; several recent cases checking in at the same — already publicly visible —
      facility within the same ten-minute window) are flagged automatically: flagged cases are
      excluded from published figures but are never deleted, and the flag is removed as soon as
      the case begins to behave like a genuine history. Legal basis: Art. 6(1)(f) GDPR
      (integrity of the published statistics).</p>
    <p id="daten-3-6"><b>3.6 Encryption and internal access.</b> All private content — notes,
      file names, document contents and appointment titles — is encrypted before being written
      to the database (AES-256-GCM), using a separate random key for each case, which is itself
      stored only in encrypted form. Anyone who obtains a copy of the database — through
      seizure, intrusion or error — cannot access the content with that copy alone. The honest
      limitation: <b>there is no end-to-end encryption</b> — for an NGO’s share code to display
      a document, the server must be able to decrypt it; an attacker with live access to the
      server could read it. <b>The operator can technically do so too — but not unnoticed:</b>{' '}
      The program has a single place where a case key is unpacked, and it writes every operation
      to the chain under 3.3. If the origin of access is unclear, it is recorded as operator
      access (<span className="mono">OP-XXXX</span>) — a missing entry is treated as an error on
      the side of disclosure. However, anyone who possesses both the database <i>and</i> the key
      file (for example after seizure or with root access to the computer) can decrypt outside
      this program, and no log on the same computer can record that. The promise is therefore not
      “nobody can read it”, but: <b>no reading through this service remains invisible</b> — and
      we minimise what is stored at all. If you consider a document so sensitive that even a
      single instance of server access must not occur, do not upload it; a check-in without a
      document is also evidence.</p>
    <p id="daten-3-7"><b>3.7 Tamper resistance and data protection at the same time.</b> Every
      entry is linked in a hash chain; later changes or deletions are detectable because every
      chain can be verified publicly — this also protects against us. The chain contains not the
      content itself, but a salted hash of it: Nothing can be reconstructed or guessed from the
      chain, and deletion under section 5 does not destroy the chain — proof that your history
      has not been altered remains available to you even after deletion.</p>

    <AnchorH base={base} id="cookies" text="4. Cookies and local storage">4. Cookies and local storage</AnchorH>
    <p><b>This website does not use cookies</b> — neither technically necessary cookies,
      analytics cookies nor third-party cookies; therefore, there is no cookie banner. Anything
      your device needs to remember remains on the device (localStorage/sessionStorage) and is
      sent only when a request requires it: ID and access token, rejoin key, language, location
      switch, offline queue, record of document consent (never sent to us), and the device anchor
      (3.5). Deleting website data in the browser removes everything — without the QR code and
      PIN, the case will then be inaccessible even to you. Deletion under section 5 also clears
      this device: token, ID, rejoin key, offline queue (which may contain plain-text notes),
      consent record and all cached server responses.</p>
    <p id="daten-4-2"><b>Secrets are not included in the address.</b> Rejoin keys, invitation
      keys and share codes travel in the <i>fragment</i> of a link (after the{' '}
      <span className="mono">#</span>), which browsers <b>never send to the server</b>; it is
      also removed from the address bar immediately after opening (history, screenshots).
      Private interfaces are accessed without your ID in the address
      (<span className="mono">/api/me/…</span>), so upstream systems cannot see which case was
      read either. Older links and printed stickers containing the key as a query parameter
      continue to work; the application then offers to replace the QR code and link.</p>

    <AnchorH base={base} id="speicherdauer" text="5. Storage period and deletion">5. Storage period and deletion</AnchorH>
    <p>Case data remains stored until the affected person initiates deletion — its purpose is to
      provide evidence over months and years. Self-service deletion (“Delete my private data”)
      does not merely empty fields, but <b>destroys the case-specific key</b>{' '}
      (Art. 17 GDPR): Notes, documents and appointment titles then become unreadable even where
      we cannot reach them — in backups and every copy of the database ever created. In
      addition, ciphertext is overwritten, appointments are deleted, share codes are revoked and
      family links are separated. <b>Recovery is impossible even for us</b> — not merely as a
      statement of intent, but because the key no longer exists; this also applies to later
      official requests for information. The following are deliberately retained: an anonymous
      residual record (ID, timestamps, status), marked as deleted, so that statistics and the
      verification chain cannot be distorted retrospectively (Art. 17(3) GDPR), and the
      content-free access entries (3.3). You receive a permanently accessible, machine-verified
      confirmation (<span className="mono">/api/erasure/&lt;ID&gt;</span>) that the key has been
      destroyed and no private fields remain. The case is then closed: no new entries are
      accepted (HTTP 410), while reading remains possible — otherwise, a device with a pending
      offline queue could unintentionally revive the case.</p>

    <AnchorH base={base} id="rechte" text="6. Your rights">6. Your rights</AnchorH>
    <p>You have the rights provided by Art. 15–21 GDPR. Because we do not know your identity, we
      do not need to verify it: the token or QR code and PIN serve as proof. All rights can be
      exercised directly in the application — without a request and without waiting:</p>
    <ul>
      <li><b>Access and data portability:</b> “My case” → history and export (JSON containing all
        entries, together with instructions for independently recalculating every hash).</li>
      <li><b>Deletion:</b> “Delete my private data”, with the effects described in section 5.</li>
      <li><b>Withdrawal of consent:</b> at any time; share codes can be revoked individually.</li>
      <li><b>Rectification:</b> The record is deliberately not overwritable — otherwise it would
        be worthless as evidence. Corrections are made through a new entry correcting the old
        one; if incorrect information must disappear, deletion is the appropriate method.</li>
    </ul>
    <p>You may also contact us (section 1) — please do not send case data or documents by e-mail:
      We could not handle them more securely than the application itself.</p>

    <AnchorH base={base} id="beschwerde" text="7. Right to lodge a complaint">7. Right to lodge a complaint</AnchorH>
    <p>Österreichische Datenschutzbehörde, Barichgasse 40-42, 1030 Wien, www.dsb.gv.at</p>

    <AnchorH base={base} id="hosting" text="8. Hosting">8. Hosting</AnchorH>
    <p>This website is hosted by exe.dev (Bold Software, Inc., USA); the servers are located in
      the USA. Transfer is based on Art. 49(1)(a) and (b) GDPR. Given the vulnerability of the
      target group, migration to EU hosting is planned for production use.</p>
    <p><i>Version: August 2026 — alpha</i></p>
  </>);
}