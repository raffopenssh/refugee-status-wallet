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
        tun es, und zwar in erheblichem Umfang: frei geschriebene Notizen, Fotos behördlicher
        Schriftstücke und Termintitel sind Angaben über eine identifizierbare
        Person im Sinne von Art. 4 Nr. 1 DSGVO — auch ohne Namen, denn eine Kette von
        Aufenthaltsorten und Verfahrensdokumenten macht einen Menschen unterscheidbar und im
        Zweifel auffindbar. Dass wir keine Koordinaten speichern (3.1), ändert daran nichts:
        Auch die Folge „welche Einrichtung, an welchem Tag“ ist eine Aussage über einen Menschen. Ein Bescheid oder eine Ladung lässt überdies typischerweise auf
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
      <p id="daten-3-1"><b>3.1 Selbst eingetragene Falldaten.</b> Zeitstempel, Status, Einrichtung,
        optionale Notizen, optionale Termine und optionale Dokumentfotos. Diese
        Daten sind privat und nur mit dem geheimen Token der betroffenen Person oder einem von
        ihr ausgestellten, zeitlich befristeten und widerrufbaren Freigabecode abrufbar; sie
        erscheinen nie in der öffentlichen Tabelle (3.2).</p>
      <p><b>Keine Standortdaten.</b> Die Anwendung speichert <b>keine Koordinaten</b> — weder
        genaue noch gerundete. Ein Check-in hält fest: Zeitpunkt, Status und <i>Einrichtung</i>.
        Welche Einrichtung das ist, ermittelt <b>ausschließlich Ihr Gerät</b>: Die Liste der
        Einrichtungen ist öffentlich und wird auf Ihr Telefon geladen, dort wird Ihre Position mit
        dieser Liste verglichen, der Name eingetragen — und die Position anschließend verworfen.
        Sie wird nicht übertragen und nicht gespeichert.</p>
      <p>Diese Einschränkung ist bewusst und kostet den Nachweis nichts. Eine selbst gemeldete
        Koordinate ist keine unabhängige Bestätigung, sondern nur die Aussage dieses Telefons
        darüber, wo dieses Telefon war — also genau das, was die Angabe der Einrichtung ohnehin
        schon sagt. Was eine gespeicherte Koordinate zusätzlich erzeugen würde, ist ein
        lückenloses Bewegungsprofil von Menschen, die häufig verpflichtet sind, sich an einem
        bestimmten Ort aufzuhalten. Das ist der gefährlichste denkbare Datensatz in diesem
        Zusammenhang, und wir führen ihn nicht.</p>
      <p>Der Schalter „Meinen Standort verwenden“ (Voreinstellung „ein“, jederzeit umschaltbar)
        bedeutet daher: <i>auf diesem Gerät</i> die Einrichtung selbst ausfüllen. Ist er aus,
        wählen Sie die Einrichtung aus einer Liste; der Check-in zählt unverändert.</p>
      <p id="daten-3-1-art9"><b>Dokumente: ausdrückliche Einwilligung vor dem ersten Upload.</b> Ein
        Bescheid oder eine Ladung lässt regelmäßig auf Herkunft, Religion, politische Haltung
        oder Gesundheit schließen und fällt damit unter Art. 9 Abs. 1 DSGVO. Deshalb steht vor
        dem ersten Dokument-Upload eines Falles keine Schaltfläche, sondern ein Hinweis in
        einfacher Sprache — in allen Sprachen der Anwendung, nicht nur auf dieser Seite. Er
        benennt genau drei Dinge, weil an ihnen die Entscheidung hängt: dass das Foto mit einem
        Schlüssel verschlüsselt wird, der nur zu diesem Fall gehört; dass es außer Ihnen nur
        öffnen kann, wem Sie einen Freigabecode geben; und dass eine Löschung den Schlüssel
        vernichtet, wodurch das Foto endgültig unlesbar wird. Ebenso ausdrücklich nennt er die
        Grenze — keine Ende-zu-Ende-Verschlüsselung (3.6) — und die Bitte, keine Pässe, Ausweise,
        Gesundheitsunterlagen und keine Fotos von Personen hochzuladen. Erst nach der Zustimmung
        erscheint die Upload-Schaltfläche (Art. 9 Abs. 2 lit. a DSGVO); „Jetzt nicht“ ist ein
        gleichwertiger, gleich sichtbarer Weg zurück.</p>
      <p>Der Hinweis ist bewusst <b>kein Haken unter einem Feld</b>: „ausdrücklich“ heißt, dass
        er gelesen werden konnte. Er bleibt außerdem <b>abrufbar und widerruflich</b>: Über der
        Upload-Schaltfläche steht dauerhaft, dass Sie zugestimmt haben, mit einem Link „Nochmal
        lesen oder widerrufen“. Ein Widerruf entfernt die Upload-Möglichkeit sofort wieder und
        wirkt für die Zukunft; bereits hochgeladene Dokumente verschwinden dadurch nicht — dafür
        ist die Löschung nach Abschnitt 5 der Weg, und der Hinweis sagt das auch so. Dass Sie
        zugestimmt haben, wird <b>nur auf Ihrem Gerät</b> vermerkt und nicht bei uns gespeichert:
        Die Einwilligung ergibt sich aus dem Hinweis und dem Upload selbst, und ein
        Serverprotokoll „hat den Art.-9-Hinweis akzeptiert“ wäre genau eine weitere
        personenbezogene Aufzeichnung, die wir vermeiden. Aus demselben Grund wird der Vermerk
        bei einer Löschung mit den übrigen Gerätedaten entfernt (Abschnitt 4) — ein neuer Fall
        wird erneut gefragt. Uploads sind freiwillig; der Fall funktioniert ohne Dokumente.</p>
      <p><b>Die einzige Ausnahme, und sie ist Ihre Entscheidung.</b> Wer an einem Ort festgehalten
        wird, der im Verzeichnis fehlt, kann diese Einrichtung <i>vorschlagen</i> (und eine
        vorgeschlagene bestätigen). Dabei wird eine auf etwa 110 m gerundete Position
        übermittelt, denn nur so lässt sich ein Ort überhaupt auf eine Karte setzen und von
        anderen überprüfen. Das ist eine <b>Veröffentlichung über einen Ort</b>, die Sie aktiv
        auslösen, keine Erfassung Ihres Aufenthalts: Die Koordinate wird am Datensatz der{' '}
        <i>Einrichtung</i> gespeichert, nicht an Ihrem Fall. In Ihrer Ereigniskette erscheint
        ausschließlich der Name der vorgeschlagenen Einrichtung, ohne Koordinaten. Bei einer
        Bestätigung wird nur <span className="mono">sha256(Einrichtung|Fall)</span> gespeichert,
        um Doppelabstimmungen zu verhindern — daraus lässt sich kein Fall zurücklesen.</p>
      <p><b>Rechtsgrundlage.</b> Art. 6 Abs. 1 lit. a DSGVO (Einwilligung) und, soweit
        besondere Kategorien betroffen sind — wovon wir bei allen Notizen und Dokumenten
        ausgehen —, <b>Art. 9 Abs. 2 lit. a DSGVO (ausdrückliche Einwilligung)</b>. Die
        Einwilligung wird je Vorgang erteilt: Es gibt keinen Sammel-Haken bei der Anmeldung,
        sondern jeder Check-in, jede Notiz und jeder Upload ist eine eigene, bewusste
        Handlung. Ein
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
        keine Notizen und keine Dokumente.</p>
      <p id="daten-3-3"><b>3.3 Zugriffsprotokoll in der Hash-Kette.</b> Jeder lesende Zugriff auf
        private Inhalte durch jemand anderen als die betroffene Person wird <b>als Eintrag in den
        Verlauf des Falls selbst</b> geschrieben — nicht in eine gesonderte Tabelle, die sich
        unbemerkt leeren ließe. Der Eintrag ist Teil derselben Hash-Kette wie die Check-ins
        (3.7); Entfernen, Umsortieren oder Zurückdatieren bricht die Kette, die die betroffene
        Person, ihre Rechtsvertretung und die Öffentlichkeit selbst nachrechnen können. Art. 15
        DSGVO ist hier deshalb kein Auskunftsverfahren, sondern eine Anzeige im Fall.</p>
      <p><b>Was ein solcher Eintrag enthält.</b> Zeitpunkt, die Art des Zugriffs (Fall gelesen,
        Dokument geöffnet, Datenauszug geladen, Termine gelesen) und die <b>Kennung des benutzten
        Schlüssels</b> — <span className="mono">K-XXXX</span> für einen von der Person selbst
        erstellten Freigabecode, <span className="mono">OP-XXXX</span> für den Betreiberschlüssel.
        Diese Kennungen sind <i>Bezeichnungen, keine Geheimnisse</i>: Sie können gezeigt, gedruckt
        und in einem Schriftsatz zitiert werden, taugen aber nicht zum Zugriff. Der Freigabecode
        selbst steht in keinem Eintrag. Wiederholte Zugriffe mit demselben Schlüssel innerhalb von
        15 Minuten werden zu einem Eintrag zusammengefasst, damit eine Anwältin, die elf Dokumente
        durchsieht, nicht elf Zeilen erzeugt.</p>
      <p><b>Nicht protokolliert werden die Zugriffe der betroffenen Person auf ihren eigenen
        Fall.</b> Sonst bestünde der Verlauf überwiegend aus Einträgen über das eigene Blättern,
        und der eine fremde Zugriff, auf den es ankommt, ginge darin unter. Zugriffseinträge
        verändern außerdem nie „zuletzt gesehen“, erscheinen nicht in der öffentlichen Tabelle und
        zählen nicht als Aktivität: <b>Gelesen-werden darf niemanden aktiv aussehen lassen.</b> In
        der öffentlich abrufbaren Kettenprüfung ist die Zeile vorhanden — die Kette muss aufgehen —,
        ihre <i>Art</i> ist dort aber unterdrückt: dass jemand eine Rechtsvertretung hat, ist selbst
        eine Information über diese Person. Vollständig sichtbar ist der Eintrag nur ihr selbst und
        in ihrem Datenauszug.</p>
      <p><b>Diese Einträge überleben die Löschung.</b> Nach einer Löschung nach Abschnitt 5 sind
        Notizen, Dokumente und Termintitel unlesbar; die Zugriffseinträge bleiben lesbar erhalten.
        Andernfalls ließe sich ein Zugriff nachträglich dadurch aus der Welt schaffen, dass man
        der betroffenen Person eine Löschung nahelegt. Sie enthalten keine Inhalte, sondern nur
        Zeitpunkt, Art und Schlüsselkennung — also nichts, was gelöscht werden müsste.</p>
      <p id="daten-3-4"><b>3.4 Server-Logfiles.</b> Die Anwendung selbst führt kein Zugriffsprotokoll: es werden
        zu Anfragen keine IP-Adressen, Referrer oder User-Agents gespeichert. Auch die Begrenzung
        der Registrierungen pro Netz arbeitet ausschließlich mit dem unter 3.5 beschriebenen
        gepfefferten, nach 7 Tagen gelöschten Hash. Auf Ebene des Hosters bzw. eines vorgelagerten
        Reverse-Proxys können systembedingt kurzzeitig technische Verbindungsdaten anfallen, auf
        die wir keinen Einfluss haben; Rechtsgrundlage insoweit Art. 6 Abs. 1 lit. f DSGVO
        (Betriebssicherheit).</p>
      <p><b>Kein Referrer — auch nicht an Dritte.</b> Standardmäßig teilen Browser bei jedem
        Klick und bei jeder Anfrage mit, von welcher Seite sie kommen (Header{' '}
        <span className="mono">Referer</span>). Diese Anwendung schaltet das vollständig ab
        (<span className="mono">Referrer-Policy: no-referrer</span>, zusätzlich als{' '}
        <span className="mono">&lt;meta name="referrer"&gt;</span> im HTML, damit die Zusage auch
        dann gilt, wenn die Dateien einmal von einem anderen Server ausgeliefert werden). Das hat
        zwei Gründe. Erstens würde bei älteren Links und bereits gedruckten Aufklebern, die einen
        Wiedereinstiegs­schlüssel noch als Abfrageparameter enthalten (4.2), die vollständige
        Adresse samt Schlüssel im Referrer stehen. Zweitens ist schon die Angabe „kommt von
        refugeestatus.eu“ für unsere Zielgruppe eine Information, die niemand sonst braucht:
        Klickt jemand hier auf die Website einer Rechtsberatung, erfährt diese Website nicht,
        woher der Klick kam.</p>
      <p><b>Was der Browser laden darf (Content-Security-Policy).</b> Auf dem Gerät liegen der
        Zugangs-Token und geöffnete Dokumente; ein einziges eingeschleustes Skript wäre daher
        gleichbedeutend mit dem Verlust des Falles. Die Anwendung sendet deshalb eine strikte
        Content-Security-Policy: Skripte, Stile, Bilder und Verbindungen ausschließlich von
        dieser Herkunft (<span className="mono">'self'</span>), keine Plugins, kein Einbetten in
        fremde Seiten (<span className="mono">frame-ancestors 'none'</span>), keine Formularziele
        (<span className="mono">form-action 'none'</span>). Das ist ohne Funktionsverlust
        möglich, weil die Anwendung <b>von niemandem etwas nachlädt</b>: keine Schriftarten, kein
        CDN, keine Analyse-Skripte, keine Karten, keine externen Bilder, keine eingebetteten
        Inhalte Dritter. Antworten der Programmierschnittstelle erhalten zusätzlich{' '}
        <span className="mono">default-src 'none'; sandbox</span>, private Antworten außerdem{' '}
        <span className="mono">Cache-Control: no-store</span>, damit kein zwischengeschalteter
        Cache eine Kopie behält; nur die anonymen, ohnehin öffentlichen Abfragen sind kurz
        zwischenspeicherbar. Heruntergeladene Dokumente werden nur mit geprüftem Dateityp und
        ohne interpretierbaren Dateinamen ausgeliefert, damit ein hochgeladenes Foto nicht als
        Programmcode im Browser einer Beratungsstelle ausgeführt werden kann. Sensoren sind auf
        das Nötige beschränkt (<span className="mono">Permissions-Policy</span>): Kamera und
        Standort nur für diese Seite selbst — beides ausschließlich auf dem Gerät, siehe 3.1 —,
        Mikrofon und Bezahlung gar nicht. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO in
        Verbindung mit Art. 32 DSGVO (Sicherheit der Verarbeitung).</p>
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
        mehrere junge Fälle, die im selben Zehn-Minuten-Fenster in <i>derselben Einrichtung</i>{' '}
        einchecken. Die zweite Prüfung verwendet dazu die <b>Einrichtung</b>, die in der
        öffentlichen Falltabelle ohnehin sichtbar ist; sie greift also auf keine Angabe zu, die
        nicht bereits öffentlich ist, und sie benötigt keine Koordinaten. Der früher dafür
        verwendete gerundete Standort-Hash wurde ersatzlos abgeschafft, weil Check-ins keine
        Position mehr übermitteln. Markierte Fälle werden aus den veröffentlichten Zahlen
        ausgenommen, aber niemals gelöscht, und die Markierung wird aufgehoben, sobald sich der
        Fall wie ein realer Verlauf verhält.
        Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Integrität
        der veröffentlichten Statistik und am Schutz vor automatisierter Massenanlage).</p>
      <p id="daten-3-6"><b>3.6 Verschlüsselung und Zugriff im Haus.</b> Alle privaten Inhalte —
        Notizen, Dateinamen, Dokumentinhalte und Termintitel — werden vor dem
        Schreiben in die Datenbank verschlüsselt (AES-256-GCM). Jeder Fall hat dafür einen
        eigenen, zufälligen Schlüssel, der selbst nur verschlüsselt gespeichert wird; ein Fall
        lässt sich also nicht mit dem Schlüssel eines anderen öffnen. In der Datenbankdatei und
        in jeder Sicherungskopie stehen diese Felder ausschließlich als Chiffrat. Wer eine Kopie
        der Datenbank erlangt — durch Beschlagnahme, Einbruch oder Fehler — hat damit noch keinen
        Zugriff auf Inhalte.</p>
      <p>Wir sind aber ehrlich über die Grenze: <b>Dies ist keine Ende-zu-Ende-Verschlüsselung.</b>{' '}
        Damit ein Freigabecode einer NGO ein Dokument anzeigen kann, muss der Server es
        entschlüsseln können, solange der Fall besteht. Ein Angreifer mit laufendem Zugriff auf
        den Server (nicht nur auf die Datei) könnte daher mitlesen.</p>
      <p><b>Auch der Betreiber kann es technisch — aber nicht unbemerkt.</b> Die Stelle, an der ein
        fallbezogener Schlüssel ausgepackt wird, ist im Programm <i>eine einzige</i>, und sie
        schreibt jeden Vorgang nach 3.3 in die Hash-Kette des Falls. Es gibt daher keinen Weg —
        keine Schnittstelle, kein Wartungsskript, keine später hinzugefügte Funktion —, auf dem in
        diesem Programm Klartext entsteht, ohne dass die betroffene Person es in ihrem Verlauf mit
        der Kennung <span className="mono">OP-XXXX</span> stehen sieht. Ist die Herkunft eines
        Zugriffs unklar, gilt bewusst die ungünstigste Annahme: Er wird als Betreiberzugriff
        eingetragen. Ein fehlender Eintrag ist ein Fehler in unsere Richtung, nicht in Ihre. Wir
        können so einen Zugriff also nicht bestreiten, und wir können ihn auch nicht nachträglich
        aus der Welt räumen, ohne die Kette zu brechen.</p>
      <p><b>Die Grenze dieser Zusage, ebenso deutlich:</b> Wer die Datenbankdatei <i>und</i> die
        Schlüsseldatei des Servers besitzt, kann Inhalte außerhalb dieses Programms entschlüsseln —
        etwa nach Beschlagnahme beider Dateien oder als Person mit Root-Rechten auf dem Rechner.
        Ein Vorgang, der die Anwendung nicht durchläuft, kann von ihr auch nicht protokolliert
        werden; kein Protokoll auf demselben Rechner kann das leisten. Die Zusage lautet also
        nicht „niemand kann lesen“, sondern: <b>kein Lesen über diesen Dienst bleibt unsichtbar</b>,
        und wir minimieren, was überhaupt gespeichert wird. Wenn Sie ein
        Dokument als so gefährlich einschätzen, dass ein einzelner Serverzugriff nicht passieren
        darf, laden Sie es nicht hoch — ein Check-in ohne Dokument ist auch ein Nachweis.</p>
      <p id="daten-3-7"><b>3.7 Manipulationssicherheit und Datenschutz gleichzeitig.</b> Jeder Eintrag
        ist Teil einer Hash-Kette, damit niemand — auch wir nicht — nachträglich unbemerkt etwas
        ändern kann. In die Kette geht dabei <i>nicht</i> der Inhalt selbst ein, sondern ein
        gesalzener Hash davon (eine kryptografische Festlegung). Das hat zwei Folgen: Aus der
        öffentlich prüfbaren Kette lässt sich keine Notiz und kein Dokument rekonstruieren oder
        erraten, und eine Löschung nach Abschnitt 5 zerstört die Kette nicht. Der Nachweis, dass
        Ihr Verlauf unverändert ist, bleibt Ihnen also auch dann erhalten, wenn Sie die Inhalte
        löschen lassen.</p>
      <AnchorH base="/datenschutz" id="cookies" text="4. Cookies und lokale Speicherung">4. Cookies und lokale Speicherung</AnchorH>
      <p><b>Diese Website setzt keine Cookies</b> — keine technisch notwendigen, keine
        Analyse-Cookies, keine von Dritten. Es gibt daher auch keinen Cookie-Banner, und es
        besteht nichts, dem Sie zustimmen oder widersprechen müssten. Ein Cookie würde bei
        jeder einzelnen Anfrage automatisch mitgesendet; genau das wollen wir nicht.</p>
      <p>Stattdessen bleibt alles, was Ihr Gerät sich merken muss, <b>auf dem Gerät</b>{' '}
        (localStorage/sessionStorage) und wird nur dann mitgeschickt, wenn es für eine
        bestimmte Anfrage gebraucht wird: anonyme ID und Zugangs-Token, der QR-/Wiedereinstiegs­schlüssel,
        Ihre Sprachwahl, der Standort-Schalter, die Warteschlange für Offline-Check-ins, der
        Vermerk über die Dokument-Einwilligung (3.1) sowie der unter 3.5 beschriebene
        Geräte-Anker. Der Einwilligungsvermerk ist ein einzelnes Ja/Nein und wird nie an uns
        gesendet — er entscheidet nur, ob dieses Gerät die Upload-Schaltfläche zeigt. Das Löschen der Website-Daten im Browser
        entfernt all das restlos; ohne QR-Code und PIN ist der Fall dann allerdings auch für
        Sie nicht mehr erreichbar (Abschnitt 6). Auch die Löschung nach Abschnitt 5 räumt
        dieses Gerät mit auf: Zugangs-Token, ID, Wiedereinstiegs­schlüssel, die Warteschlange
        offener Offline-Check-ins (die Notizen im Klartext enthalten kann), der Vermerk über die
        Dokument-Einwilligung (3.1) sowie alle zwischengespeicherten Serverantworten werden
        gelöscht. Es wäre sinnlos, den Schlüssel auf
        dem Server zu vernichten und die empfindlichste Kopie auf dem Telefon liegen zu lassen.</p>
      <p id="daten-4-2"><b>Geheimnisse stehen nicht in der Adresse.</b> Wiedereinstiegs­schlüssel,
        Einladungs­schlüssel und Freigabecodes werden im <i>Fragment</i> eines Links übergeben
        (hinter dem <span className="mono">#</span>). Ein Fragment wird von Browsern
        <b>niemals an den Server gesendet</b>: Der Schlüssel verlässt Ihr Gerät nicht und kann
        damit auch in keinem Server- oder Proxy-Protokoll landen. Unmittelbar nach dem Öffnen
        entfernt die Anwendung ihn zusätzlich aus der Adresszeile, damit er nicht in der
        Browser-Chronik oder auf einem Screenshot stehen bleibt. Auch die privaten Schnittstellen
        werden ohne Ihre ID in der Adresse aufgerufen (<span className="mono">/api/me/…</span>),
        sodass selbst aus Protokollen vorgelagerter Systeme nicht hervorgeht, welcher Fall
        gelesen wurde. Ältere Links und bereits gedruckte Aufkleber, die den Schlüssel noch als
        Abfrageparameter enthalten, funktionieren weiterhin; die Anwendung weist in diesem Fall
        darauf hin und bietet an, QR-Code und Link zu ersetzen.</p>
      <AnchorH base="/datenschutz" id="speicherdauer" text="5. Speicherdauer und Löschung">5. Speicherdauer und Löschung</AnchorH>
      <p>Falldaten werden gespeichert, bis die betroffene Person die Löschung veranlasst. Es gibt
        keine automatische Löschfrist, weil der Zweck — ein Nachweis über Monate und Jahre — genau
        darin besteht, dass der Verlauf erhalten bleibt, solange die Person ihn haben will.</p>
      <p><b>Wie die Löschung technisch wirkt.</b> Die Anwendung bietet eine sofortige
        Selbstlöschung („Meine privaten Daten löschen“). Dabei wird nicht bloß ein Feld
        geleert, sondern <b>der fallbezogene Schlüssel vernichtet</b> (Art. 17 DSGVO). Weil
        Notizen, Dokumente und Termintitel ausschließlich mit diesem Schlüssel
        verschlüsselt vorliegen (3.6), sind sie danach auch dort unlesbar, wo wir sie nicht mehr
        erreichen können: in Sicherungskopien und in jeder Kopie der Datenbankdatei, die
        irgendwann angelegt wurde. Zusätzlich werden die Chiffrate in der aktiven Datenbank
        überschrieben, Termine gelöscht, alle Freigabecodes widerrufen, die gesonderte
        Zugriffstabelle gelöscht und Familienverknüpfungen getrennt. Erhalten bleiben die
        Zugriffseinträge in der Kette (3.3) — sie enthalten keine Inhalte, und ohne sie wäre eine
        Löschung ein Weg, einen fremden Zugriff verschwinden zu lassen. <b>Eine Wiederherstellung ist auch für uns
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
        Bestätigung ist dauerhaft unter <span className="mono">/api/erasure/&lt;ID&gt;</span>{' '}
        abrufbar und enthält eine maschinell geprüfte Aussage darüber, dass der Schlüssel
        vernichtet ist und keine privaten Felder verblieben sind. Sie können damit gegenüber
        Dritten belegen, dass gelöscht wurde; die Bestätigung selbst enthält keine
        personenbezogenen Daten.</p>
      <p>Auf Ebene des Hosters können unabhängig davon kurzzeitig technische Verbindungsdaten
        anfallen (3.4), auf die wir keinen Einfluss haben.</p>
      <p><b>Nach der Löschung ist der Fall geschlossen.</b> Ein gelöschter Fall nimmt keine
        neuen Einträge mehr an (HTTP 410); Lesen bleibt möglich, damit Sie Ihren eigenen
        Restdatensatz, die Löschbestätigung und die weiterhin prüfbare Kette sehen können. Das
        ist kein Selbstzweck: Ohne diese Sperre könnte ein Gerät, das noch offene Offline-
        Check-ins in der Warteschlange hat, den Fall nach der Löschung unbeabsichtigt
        wiederbeleben, während die eingegebenen Inhalte mangels Schlüssel verworfen würden.</p>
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
        <li><b>Widerruf der Einwilligung:</b> jederzeit; künftige Check-ins, Notizen und Uploads
          unterbleiben einfach, und Freigabecodes lassen sich einzeln widerrufen.</li>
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
