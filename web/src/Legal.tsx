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
      <AnchorH base="/datenschutz" id="anonymitaet" text="2. Grundprinzip: Anonymität — und ihre Grenzen">2. Grundprinzip: Anonymität — und ihre Grenzen</AnchorH>
      <p>Diese Anwendung ist bewusst so gestaltet, dass keine Klarnamen, Geburtsdaten oder
        behördlichen Aktenzeichen erhoben werden. Die Registrierung erzeugt ausschließlich eine
        zufällige anonyme ID und einen geheimen Zugangs-Token, der nur als Hash (SHA-256)
        gespeichert wird. Wir kennen Ihren Namen nicht und können ihn nicht erfahren.</p>
      <p><b>Daraus folgt aber nicht, dass wir keine personenbezogenen Daten verarbeiten.</b> Wir
        tun es, und zwar in erheblichem Umfang: GPS-Positionen, frei geschriebene Notizen,
        Fotos behördlicher Schriftstücke und Termintitel sind Angaben über eine identifizierbare
        Person im Sinne von Art. 4 Nr. 1 DSGVO — auch ohne Namen, denn eine Kette von
        Standorten und Verfahrensdokumenten macht einen Menschen unterscheidbar und im Zweifel
        auffindbar. Ein Bescheid oder eine Ladung lässt überdies typischerweise auf
        Aufenthaltsstatus, Herkunft und häufig auf Fluchtgründe schließen; damit handelt es sich
        regelmäßig um <b>besondere Kategorien personenbezogener Daten nach Art. 9 Abs. 1 DSGVO</b>{' '}
        (etwa Daten, aus denen die ethnische Herkunft, politische Meinungen, religiöse
        Überzeugungen oder Gesundheitsdaten hervorgehen). Wir behandeln alle Inhalte, die
        Nutzer:innen selbst eintragen oder hochladen, vorsorglich als Art.-9-Daten.</p>
      <p>Die Anonymität senkt also das Risiko, hebt die Verarbeitung aber nicht auf. Was daraus
        folgt, steht in 3.1 (Rechtsgrundlage), 3.6 (Verschlüsselung) und 5 (Löschung): Die
        Verarbeitung beruht auf Ihrer ausdrücklichen Einwilligung, die Daten sind fallweise
        einzeln verschlüsselt, und die Löschung zerstört den Schlüssel, nicht nur die Anzeige.</p>
      <AnchorH base="/datenschutz" id="daten" text="3. Erhobene Daten">3. Erhobene Daten</AnchorH>
      <p id="daten-3-1"><b>3.1 Selbst eingetragene Falldaten.</b> Zeitstempel, Status, Einrichtung, optionale
        GPS-Position, optionale Notizen, optionale Termine und optionale Dokumentfotos. Diese
        Daten sind privat und nur mit dem geheimen Token der betroffenen Person oder einem von
        ihr ausgestellten, zeitlich befristeten und widerrufbaren Freigabecode abrufbar; sie
        erscheinen nie in der öffentlichen Tabelle (3.2).</p>
      <p><b>Rechtsgrundlage.</b> Art. 6 Abs. 1 lit. a DSGVO (Einwilligung) und, soweit
        besondere Kategorien betroffen sind — wovon wir bei allen Notizen und Dokumenten
        ausgehen —, <b>Art. 9 Abs. 2 lit. a DSGVO (ausdrückliche Einwilligung)</b>. Die
        Einwilligung wird je Vorgang erteilt: Es gibt keinen Sammel-Haken bei der Anmeldung,
        sondern jede Positionsangabe, jede Notiz und jeder Upload ist eine eigene, bewusste
        Handlung. Die GPS-Erfassung ist einzeln abschaltbar (Schalter im Check-in, Voreinstellung
        „an“, jederzeit widerruflich), und ein Check-in bleibt auch ohne Position gültig. Ein
        Widerruf wirkt für die Zukunft; für die Vergangenheit greift die Löschung nach
        Abschnitt 5.</p>
      <p><b>Was wir ausdrücklich nicht wollen.</b> Die Upload-Funktion ist für behördliche
        Schriftstücke zum Verfahren gedacht (Bescheid, Ladung, Verfahrensanordnung,
        Zustellnachweis). Wir bitten ausdrücklich darum, <b>keine Pässe, Ausweise, Gesundheits-
        oder Meldeunterlagen und keine Fotos von Personen</b> hochzuladen; ein entsprechender
        Hinweis steht direkt am Upload. Wir können das technisch nicht verhindern und prüfen
        Inhalte nicht — was Sie hochladen, verarbeiten wir.</p>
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
        Wiedererkennung von Personen. Ergänzend werden auffällige Muster automatisiert
        markiert: viele neue Fälle aus einem Netz am selben Tag ohne eigenständige Aktivität, oder
        mehrere junge Fälle, die im selben Zehn-Minuten-Fenster vom selben Ort einchecken. Für die
        zweite Prüfung wird die Position <b>nicht im Klartext</b> ausgewertet, sondern nur ein auf
        etwa 100 m gerundeter, täglich neu gepfefferter Hash, der nach 7 Tagen gelöscht wird: Die
        Prüfung kann damit erkennen, dass zwei Check-ins am selben Ort erfolgten, aber nicht, um
        welchen Ort es sich handelt. Markierte Fälle werden aus den veröffentlichten Zahlen
        ausgenommen, aber niemals gelöscht, und die Markierung wird aufgehoben, sobald sich der
        Fall wie ein realer Verlauf verhält.
        Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Integrität
        der veröffentlichten Statistik und am Schutz vor automatisierter Massenanlage).</p>
      <p id="daten-3-6"><b>3.6 Verschlüsselung und Zugriff im Haus.</b> Alle privaten Inhalte —
        GPS-Positionen, Notizen, Dateinamen, Dokumentinhalte und Termintitel — werden vor dem
        Schreiben in die Datenbank verschlüsselt (AES-256-GCM). Jeder Fall hat dafür einen
        eigenen, zufälligen Schlüssel, der selbst nur verschlüsselt gespeichert wird; ein Fall
        lässt sich also nicht mit dem Schlüssel eines anderen öffnen. In der Datenbankdatei und
        in jeder Sicherungskopie stehen diese Felder ausschließlich als Chiffrat. Wer eine Kopie
        der Datenbank erlangt — durch Beschlagnahme, Einbruch oder Fehler — hat damit noch keinen
        Zugriff auf Inhalte.</p>
      <p>Wir sind aber ehrlich über die Grenze: <b>Dies ist keine Ende-zu-Ende-Verschlüsselung.</b>{' '}
        Damit ein Freigabecode einer NGO ein Dokument anzeigen kann, muss der Server es
        entschlüsseln können, solange der Fall besteht. Ein Angreifer mit laufendem Zugriff auf
        den Server (nicht nur auf die Datei) könnte daher mitlesen. Auch der Betreiber könnte
        dies technisch tun; wir tun es nicht, protokollieren fachliche Zugriffe über Freigabecodes
        für die Betroffenen (3.3) und minimieren, was überhaupt gespeichert wird. Wenn Sie ein
        Dokument als so gefährlich einschätzen, dass ein einzelner Serverzugriff nicht passieren
        darf, laden Sie es nicht hoch — ein Check-in ohne Dokument ist auch ein Nachweis.</p>
      <p id="daten-3-7"><b>3.7 Manipulationssicherheit und Datenschutz gleichzeitig.</b> Jeder Eintrag
        ist Teil einer Hash-Kette, damit niemand — auch wir nicht — nachträglich unbemerkt etwas
        ändern kann. In die Kette geht dabei <i>nicht</i> der Inhalt selbst ein, sondern ein
        gesalzener Hash davon (eine kryptografische Festlegung). Das hat zwei Folgen: Aus der
        öffentlich prüfbaren Kette lässt sich kein Standort und keine Notiz rekonstruieren oder
        erraten, und eine Löschung nach Abschnitt 5 zerstört die Kette nicht. Der Nachweis, dass
        Ihr Verlauf unverändert ist, bleibt Ihnen also auch dann erhalten, wenn Sie die Inhalte
        löschen lassen.</p>
      <AnchorH base="/datenschutz" id="cookies" text="4. Cookies">4. Cookies</AnchorH>
      <p>Diese Website verwendet keine Cookies und keine Tracking-Dienste von Drittanbietern.
        Anmeldedaten (anonyme ID, Token) sowie der unter 3.5 beschriebene Geräte-Anker werden
        ausschließlich lokal auf Ihrem Gerät (localStorage) gespeichert.</p>
      <AnchorH base="/datenschutz" id="speicherdauer" text="5. Speicherdauer und Löschung">5. Speicherdauer und Löschung</AnchorH>
      <p>Falldaten werden gespeichert, bis die betroffene Person die Löschung veranlasst. Es gibt
        keine automatische Löschfrist, weil der Zweck — ein Nachweis über Monate und Jahre — genau
        darin besteht, dass der Verlauf erhalten bleibt, solange die Person ihn haben will.</p>
      <p><b>Wie die Löschung technisch wirkt.</b> Die Anwendung bietet eine sofortige
        Selbstlöschung („Meine privaten Daten löschen“). Dabei wird nicht bloß ein Feld
        geleert, sondern <b>der fallbezogene Schlüssel vernichtet</b> (Art. 17 DSGVO). Weil
        GPS-Punkte, Notizen, Dokumente und Termintitel ausschließlich mit diesem Schlüssel
        verschlüsselt vorliegen (3.6), sind sie danach auch dort unlesbar, wo wir sie nicht mehr
        erreichen können: in Sicherungskopien und in jeder Kopie der Datenbankdatei, die
        irgendwann angelegt wurde. Zusätzlich werden die Chiffrate in der aktiven Datenbank
        überschrieben, Termine gelöscht, alle Freigabecodes widerrufen, das Zugriffsprotokoll
        gelöscht und Familienverknüpfungen getrennt. <b>Eine Wiederherstellung ist auch für uns
        ausgeschlossen</b> — nicht als Absichtserklärung, sondern weil der Schlüssel nicht mehr
        existiert. Das gilt auch gegenüber späteren behördlichen Auskunftsverlangen.</p>
      <p><b>Was bewusst bleibt.</b> Ein anonymer Reststand (anonyme ID, Zeitpunkte, Status) bleibt
        erhalten, damit die veröffentlichte Statistik über wartende Menschen nicht rückwirkend
        verfälscht wird und die Prüfkette lückenlos bleibt. Dieser Reststand enthält keine
        Angaben zur Person; die Aufbewahrung stützt sich auf Art. 17 Abs. 3 DSGVO. Die Einträge
        sind als gelöscht gekennzeichnet — die Anwendung zeigt „Auf deinen Wunsch gelöscht“
        statt einer stillen Lücke.</p>
      <p><b>Nachweis der Löschung.</b> Nach der Löschung erhalten Sie eine Bestätigung mit Datum
        und Umfang (wie viele Einträge, Dokumente, Termine, widerrufene Freigaben). Dieselbe
        Bestätigung ist dauerhaft unter <span className="mono">/api/erasure/&lt;ID&gt;</span>
        abrufbar und enthält eine maschinell geprüfte Aussage darüber, dass der Schlüssel
        vernichtet ist und keine privaten Felder verblieben sind. Sie können damit gegenüber
        Dritten belegen, dass gelöscht wurde; die Bestätigung selbst enthält keine
        personenbezogenen Daten.</p>
      <p>Auf Ebene des Hosters können unabhängig davon kurzzeitig technische Verbindungsdaten
        anfallen (3.4), auf die wir keinen Einfluss haben.</p>
      <AnchorH base="/datenschutz" id="rechte" text="6. Ihre Rechte">6. Ihre Rechte</AnchorH>
      <p>Sie haben das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung
        (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch
        (Art. 21 DSGVO). Da wir Ihre Identität nicht kennen, können und müssen wir sie für die
        Ausübung dieser Rechte nicht prüfen: Ihr geheimer Token beziehungsweise QR-Code und PIN
        sind der Nachweis. Alle Rechte werden unmittelbar in der Anwendung ausgeübt, ohne Antrag,
        ohne Wartezeit und ohne Kontakt mit uns.</p>
      <ul>
        <li><b>Auskunft und Datenübertragbarkeit:</b> „Mein Fall“ → Verlauf und Export. Der Export
          ist eine JSON-Datei mit allen Einträgen samt der Anleitung, wie sich jeder Eintrag
          unabhängig von uns nachrechnen lässt.</li>
        <li><b>Löschung:</b> „Meine privaten Daten löschen“, mit den in Abschnitt 5 beschriebenen
          Wirkungen und einer Bestätigung.</li>
        <li><b>Widerruf der Einwilligung:</b> jederzeit; der GPS-Schalter wirkt sofort für alle
          künftigen Check-ins, Freigabecodes lassen sich einzeln widerrufen.</li>
        <li><b>Berichtigung:</b> Das Ereignisprotokoll ist bewusst nicht überschreibbar — sonst
          wäre es als Nachweis wertlos. Eine Korrektur erfolgt daher durch einen neuen Eintrag,
          der den alten richtigstellt; die ursprüngliche Angabe bleibt sichtbar, damit niemand
          Ihnen unterstellen kann, den Verlauf nachträglich geglättet zu haben. Ist eine Angabe
          falsch <i>und</i> soll sie verschwinden, ist die Löschung nach Abschnitt 5 der Weg.</li>
      </ul>
      <p>Sie können sich auch direkt an uns wenden (Abschnitt 1). Bitte senden Sie dabei keine
        Falldaten oder Dokumente per E-Mail — wir könnten sie nicht sicherer behandeln als die
        Anwendung selbst und würden sie dadurch aus der Verschlüsselung herausholen.</p>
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
