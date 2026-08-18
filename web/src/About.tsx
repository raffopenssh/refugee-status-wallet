import { navigate } from './route';
import { AnchorH, useAnchorScroll } from './anchor';

// Plain-language explanation of what this is and how each kind of person uses
// it. Deliberately its own page next to the Impressum rather than help text
// sprinkled through the app: people who are asked to trust an anonymous
// register — refugees, lawyers, staff, journalists — need one place where the
// whole mechanism is laid out, in the two languages the operator can stand
// behind. The in-app UI itself is translated into eight languages.
type L = 'de' | 'en';

// The whole page has an address, and so does every section of it: the language
// is the first segment (`#/about/de`), the section the second
// (`#/about/de/ngos`). Section ids are the same in both languages on purpose —
// switching language keeps you on the paragraph you were reading, and a link
// sent to a German-speaking colleague survives being read in English.
export default function About({ route }: { route: string[] }) {
  const fromUrl = route[0] === 'de' || route[0] === 'en' ? route[0] as L : null;
  const anchor = fromUrl ? route[1] : route[0];
  const l: L = fromUrl
    ?? ((navigator.languages || [navigator.language]).some(x => x.toLowerCase().startsWith('de')) ? 'de' : 'en');
  const setL = (x: L) => navigate('/about/' + x + (anchor ? '/' + anchor : ''), true);
  const c = l === 'de' ? DE : EN;
  const base = '/about/' + l;
  useAnchorScroll(anchor, [l]);
  return (
    <div className="card legal about" dir="ltr">
      <div className="about-head">
        <h2>{c.title}</h2>
        <div className="btnrow">
          <button className={`sm${l === 'de' ? ' primary' : ''}`} onClick={() => setL('de')}>Deutsch</button>
          <button className={`sm${l === 'en' ? ' primary' : ''}`} onClick={() => setL('en')}>English</button>
        </div>
      </div>
      <p className="lead">{c.lead}</p>

      {c.sections.map(s => (
        <section key={s.id}>
          <AnchorH base={base} id={s.id} text={s.h}>{s.h}</AnchorH>
          {s.p.map((x, i) => <p key={i}>{x}</p>)}
          {s.steps && (
            <ol className="flow">
              {s.steps.map((x, i) => <li key={i}>{x}</li>)}
            </ol>
          )}
        </section>
      ))}
    </div>
  );
}

type Sec = { id: string; h: string; p: string[]; steps?: string[] };

const DE: { title: string; lead: string; sections: Sec[] } = {
  title: 'Was diese App macht',
  lead: 'refugeestatus.eu ist ein anonymes, fälschungssicheres Verzeichnis darüber, wo geflüchtete Menschen sind und wie lange sie warten. Es gibt keine Namen, keine Geburtsdaten, keine Aktenzeichen — und trotzdem einen Nachweis, den man vor Gericht und in der Öffentlichkeit verwenden kann.',
  sections: [
    {
      id: 'problem',
      h: 'Das Problem',
      p: [
        'Menschen verschwinden nicht spurlos, aber sie verschwinden aus dem Blickfeld: verlegt von einem Lager ins nächste, in Schubhaft genommen, abgeschoben. Wer draußen wartet — Angehörige, Anwältinnen, NGOs — weiß oft tagelang nicht, wo jemand ist. Und niemand führt eine unabhängige Statistik darüber, wie lange Menschen tatsächlich warten.',
        'Ein Register, das Namen sammelt, wäre für genau diese Gruppe gefährlich. Deshalb sammelt diese App keine. Sie hält nur fest: eine zufällige Nummer, ein Zeitpunkt, ein Status, optional eine Einrichtung. Der Rest bleibt auf dem Gerät der betroffenen Person oder verschlüsselt auf dem Server.',
      ],
    },
    {
      id: 'chain',
      h: 'Das Grundprinzip: nachträglich nicht änderbar',
      p: [
        'Jeder Eintrag wird an eine Kette gehängt: Der Hash eines Eintrags enthält den Hash des vorherigen. Wer einen alten Eintrag ändern oder löschen wollte, müsste alle folgenden ebenfalls neu berechnen — und das fällt sofort auf, weil jede Kette öffentlich nachprüfbar ist (`/api/audit/RS-XXXX-XXXX`).',
        'Das schützt auch vor uns selbst: Der Betreiber dieser Seite kann nicht heimlich Wartezeiten verkürzen oder Fälle verschwinden lassen.',
      ],
    },
    {
      id: 'refugees',
      h: 'Für geflüchtete Menschen',
      p: ['Kostenlos, ohne Namen, ohne Papiere, auf jedem Handy — auch geliehen, auch offline.'],
      steps: [
        'Fall anlegen: Du wählst nur eine 6-stellige PIN. Du bekommst sofort eine anonyme Nummer (RS-XXXX-XXXX) und einen QR-Code. Foto vom QR-Code machen oder ausdrucken — QR-Code plus PIN öffnen deinen Fall später auf jedem Gerät.',
        'Check-in, immer wieder: Das ist der Schritt, der sich wiederholt. Bei jedem Ortswechsel — neues Lager, Verlegung, Entlassung, wieder Haft — checkst du erneut ein. Ein einzelner Check-in ist eine Notiz; eine Kette über Monate ist ein Beleg. Wähle deine Situation (frei, Aufnahme, Haft, abgeschoben, entlassen); die Einrichtung schlägt dir die App selbst vor — dein Handy vergleicht deinen Standort mit der öffentlichen Liste der Einrichtungen, und zwar auf dem Gerät; gesendet wird nur der Name. Fehlt der Ort, kannst du ihn selbst eintragen.',
        'Dein Standort verlässt dein Handy nicht: Wir speichern keine Koordinaten. Dein Standort wird nur auf dem Gerät benutzt, um herauszufinden, in welcher Einrichtung du bist — gespeichert wird deren Name, Datum und Status. Das ist es, was „ich war an diesem Tag dort“ belegt; ein Punkt auf zehn Meter wäre kein besserer Beleg, sondern nur ein Bewegungsprofil. Du kannst den Schalter ausschalten und die Einrichtung selbst wählen.',
        'Dokumente: Bescheide, Ladungen, Verfahrensanordnungen fotografieren. Sie liegen verschlüsselt auf dem Server — heran kommst nur du, und wem du einen Freigabecode gibst. Weil so ein Foto meist etwas über Herkunft, Religion oder Gesundheit sagt, fragen wir vor dem ersten Dokument ausdrücklich: Der Hinweis sagt in einfacher Sprache, wer es öffnen kann, dass eine Löschung den Schlüssel vernichtet und wo die Grenze liegt — erst danach erscheint die Schaltfläche. „Jetzt nicht“ ist gleich groß daneben, und du kannst die Zustimmung später nachlesen und widerrufen.',
        'Termine: Einvernahmen und Fristen eintragen, als Kalenderdatei exportieren, auf dem Fallblatt ausdrucken.',
        'Teilen: Für Beratungsstellen erzeugst du einen Freigabecode, der abläuft und den du jederzeit zurückziehen kannst. Jedes Lesen durch jemand anderen steht danach in deinem Verlauf — mit der Kennung des Schlüssels, der benutzt wurde, und was gelesen wurde. Auch ein Zugriff des Betreibers. Du musst niemanden fragen, um es zu erfahren.',
        'Familie: Wer gemeinsam reist, kann die Fälle verknüpfen. Alle sehen voneinander nur das, was ohnehin öffentlich ist — nie Notizen und keine Dokumente. Austreten geht sofort und ohne Zustimmung der anderen.',
        'Löschen: Ein Klick entfernt Notizen, Dokumente und Termine unwiderruflich, widerruft alle Freigaben und trennt die Familienverknüpfung. Auch dein Gerät wird aufgeräumt: Zugang, Schlüssel und noch nicht gesendete Check-ins verschwinden. Der Fall nimmt danach keine neuen Einträge mehr an, bleibt aber lesbar — damit du die Bestätigung und die weiterhin prüfbare Kette sehen kannst. Ein anonymer Reststand bleibt für die Statistik.',
      ],
    },
    {
      id: 'ngos',
      h: 'Für Beratungsstellen, NGOs und Anwält:innen',
      p: ['Zugriff gibt es nur mit Einwilligung, und die Einwilligung läuft ab.'],
      steps: [
        'Die betroffene Person erzeugt einen Freigabecode (Standard: 30 Tage) und gibt ihn dir — als Link oder abgetippt. Ohne Link: „Mein Fall“ → „Ich habe einen Freigabecode“, dort anonyme Nummer und Code eingeben.',
        'Mit dem Code siehst du die vollständige Fallgeschichte inklusive Notizen, Terminen und Dokumenten, schreibgeschützt. Dokumente und Kalenderdatei lassen sich direkt herunterladen.',
        'Jeder Zugriff erscheint im Verlauf der betroffenen Person — mit Kennung deines Codes, Art des Zugriffs und Zeitpunkt — und zwar als Eintrag in derselben Hash-Kette, die auch ihre Check-ins trägt: nicht nachträglich entfernbar, auch nicht von uns. Das ist Absicht und gilt für uns selbst genauso: Vertrauen entsteht durch Nachvollziehbarkeit, nicht durch Zusicherungen.',
        'Für Eingaben und Beschwerden gibt es einen JSON-Export der gesamten Kette; er enthält die Rechenvorschrift, mit der eine Gegenseite jeden Hash unabhängig nachrechnen kann.',
        'Die Person kann den Code jederzeit widerrufen — auch wenn sie dir vorher vertraut hat.',
      ],
    },
    {
      id: 'staff',
      h: 'Für Personal in Einrichtungen und Behörden',
      p: ['Der einzige Weg, wie Personal auf Fälle einwirkt, ist die Ausgabe von Erstzugangs-Stickern. Personal sieht keine Falldaten.'],
      steps: [
        'Mit einem Staff-Key erzeugst du im Reiter „Hilfe" eine Charge von QR-Stickern. Die Schlüssel werden genau einmal angezeigt und nur als Hash gespeichert.',
        'Sticker ausdrucken und in der Einrichtung ausgeben. Der Server weiß nicht, welcher Sticker zu welchem Fall wird — es gibt bewusst keine Verknüpfung.',
        'Wer den Sticker scannt, wählt nur eine PIN. Der aufgedruckte QR-Code wird danach zum dauerhaften Wiedereinstiegs-Code.',
        'Der Chargen-Status zeigt, welche Sticker benutzt wurden — mit auf den Tag gerundeter Zeit, damit sich daraus kein Fall rekonstruieren lässt.',
        'Über Sticker angelegte Fälle gelten als „bestätigt" und zählen in den öffentlichen Zahlen. Von Nutzer:innen vorgeschlagene Einrichtungen bestätigst du unter „Hilfe" → „Vorgeschlagene Einrichtungen".',
      ],
    },
    {
      id: 'public',
      h: 'Für Öffentlichkeit, Presse und Forschung',
      p: [
        'Die öffentliche Tabelle zeigt anonyme Nummer, Status, Zeitstempel, Tage im System und gegebenenfalls die Einrichtung — nie Notizen und keine Dokumente.',
        'Die Statistik zählt bewusst nicht jeden Eintrag: Nur Fälle, die über echte Zeit hinweg Aktivität zeigen oder von Personal ausgegeben wurden, gehen in die Kennzahlen ein. Wie gezählt wird und wie viele Fälle je Stufe existieren, steht unter „Integrität" — inklusive der ungewichteten Zahlen, damit der Filter selbst überprüfbar ist.',
        'Massenanlage wird aktiv erschwert: Rechenaufwand pro Registrierung, Vertrauensstufen und eine stündliche Korrelationsprüfung. Verdächtige Fälle werden markiert, nie gelöscht.',
        'Jede Kette und jede Kennzahl ist über die offene API abrufbar. Wer den Zahlen nicht glaubt, kann sie nachrechnen.',
      ],
    },
    {
      id: 'limits',
      h: 'Was wir nicht können und nicht wollen',
      p: [
        'Wir können nicht bestätigen, dass eine Person diejenige ist, die sie zu sein behauptet — das ist der Preis der Anonymität und ausdrücklich so gewollt.',
        'Wir haben keinen Notruf und keine Alarmfunktion. Diese App holt niemanden aus der Haft. Bei rechtlichen Schritten ist sie eine Ergänzung zur Rechtsberatung, kein Ersatz.',
        'Wir speichern keine IP-Adressen, weder im Klartext noch in einem Zugriffsprotokoll — nur einen täglich neu gepfefferten Hash zur Missbrauchsabwehr, der nach 7 Tagen verschwindet. Keine Cookies, keine Tracker, keine Fremdressourcen. Und dein Browser verrät auch anderen nicht, dass er hier war: Wir senden grundsätzlich keinen Referrer, weder an uns noch an eine Seite, die du von hier aus öffnest.',
        'Wir behaupten aber nicht, nichts über dich zu speichern. Notizen, Dokumente und Termine sind personenbezogene Daten, Dokumente meist besonders sensible — auch ohne deinen Namen. Sie werden einzeln verschlüsselt, jeder Fall mit eigenem Schlüssel, und sind ohne dein Zutun nicht abrufbar.',
        'Es ist keine Ende-zu-Ende-Verschlüsselung: Damit eine NGO mit deinem Freigabecode ein Dokument sehen kann, muss der Server es entschlüsseln können. Auch der Betreiber könnte das — aber nicht unbemerkt: Es gibt genau eine Stelle im Programm, an der ein Fall aufgeschlossen wird, und die schreibt jeden Vorgang in deinen Verlauf. Bleibt die Herkunft unklar, wird sie als Betreiberzugriff eingetragen. Was so ein Protokoll nicht kann: Wer die Datenbank- und die Schlüsseldatei besitzt, entschlüsselt außerhalb dieses Programms. Lade deshalb nichts hoch, dessen Bekanntwerden du unter keinen Umständen riskieren kannst.',
        'Löschen heißt bei uns: Der Schlüssel deines Falls wird vernichtet. Danach sind deine Inhalte auch in unseren Sicherungskopien unlesbar — wir könnten sie selbst dann nicht herausgeben, wenn jemand es später verlangt. Was bleibt, ist ein anonymer Eintrag ohne Angaben und der Nachweis, dass nichts verändert wurde.',
        'Diese Anwendung ist in einer frühen Alpha-Phase. Verlass dich in kritischen Situationen nicht allein auf sie.',
      ],
    },
  ],
};

const EN: { title: string; lead: string; sections: Sec[] } = {
  title: 'What this app does',
  lead: 'refugeestatus.eu is an anonymous, tamper-evident record of where refugees are and how long they wait. No names, no dates of birth, no file numbers — and still a record that holds up in court and in public.',
  sections: [
    {
      id: 'problem',
      h: 'The problem',
      p: [
        'People do not vanish without a trace, but they vanish from view: moved from one camp to the next, taken into detention, deported. Those waiting outside — relatives, lawyers, NGOs — often do not know for days where someone is. And nobody keeps an independent record of how long people actually wait.',
        'A register that collects names would be dangerous for exactly this group. So this app collects none. It records only a random number, a timestamp, a status and optionally a facility. Everything else stays on the person\u2019s own device or encrypted on the server.',
      ],
    },
    {
      id: 'chain',
      h: 'The core idea: it cannot be changed afterwards',
      p: [
        'Every entry is appended to a chain: the hash of an entry includes the hash of the one before it. Changing or deleting an old entry would mean recomputing every entry after it — and that is immediately visible, because every chain can be checked by anyone (`/api/audit/RS-XXXX-XXXX`).',
        'This also protects against us: the operator of this site cannot quietly shorten waiting times or make cases disappear.',
      ],
    },
    {
      id: 'refugees',
      h: 'For refugees',
      p: ['Free, no name, no papers, on any phone — borrowed phones and offline included.'],
      steps: [
        'Create a case: you only pick a 6-digit PIN. You immediately get an anonymous number (RS-XXXX-XXXX) and a QR code. Photograph or print the QR code — QR code plus PIN reopens your case on any device.',
        'Check in, again and again: this is the one step that repeats. Every time you move — a new camp, a transfer, release, detention again — you check in once more. One check-in is a note; a chain of them over months is evidence. Pick your situation (free, reception, detention, deported, released); the app works out the facility for you — your phone compares your location against the public list of facilities, on the device itself, and only the name is sent. If the place is missing, you can add it yourself.',
        'Your location never leaves your phone: we store no coordinates. Your position is used on the device only, to work out which facility you are at — what gets stored is its name, the date and your status. That is what proves “I was held here on this day”; a fix accurate to ten metres would not be better evidence, only a movement history. You can switch it off and pick the facility yourself.',
        'Documents: photograph decisions, summonses and procedural orders. They are stored encrypted — only you can open them, and whoever you give a share code to. Because such a photo usually says something about origin, religion or health, we ask explicitly before the first one: the notice says in plain words who can open it, that erasing destroys the key, and where the limit is — only then does the button appear. “Not now” sits right beside it, the same size, and you can re-read or withdraw your agreement later.',
        'Appointments: record interviews and deadlines, export them as a calendar file, print them on your case sheet.',
        'Sharing: for a counselling service you create a share code that expires and that you can revoke at any time. Every read by anyone but you then stands in your own history — which key was used, what was read, when. The operator’s key included. You do not have to ask anybody to find out.',
        'Family: people travelling together can link their cases. Members see only what is public anyway — never notes and never documents. Leaving is instant and needs nobody\u2019s consent.',
        'Erasure: one tap irreversibly removes notes, documents and appointments, revokes every share code and cuts any family link. Your device is cleaned up too: access, keys and any check-ins not yet sent are gone. Afterwards the case accepts no new entries but stays readable, so you can still see the confirmation and the chain that still verifies. An anonymous remainder stays for the statistics.',
      ],
    },
    {
      id: 'ngos',
      h: 'For NGOs, counselling services and lawyers',
      p: ['Access exists only with consent, and consent expires.'],
      steps: [
        'The person creates a share code (30 days by default) and gives it to you, as a link or typed out. Without a link: “My case” → “I have a share code”, then enter the anonymous ID and the code.',
        'With the code you see the full case history including notes, appointments and documents, read-only. Documents and the calendar file can be downloaded directly.',
        'Every access appears in the person’s own history — the reference of your code, what was read, when — as an entry in the same hash chain that carries their check-ins: not removable afterwards, not by us either. That is deliberate, and it applies to us in exactly the same way: trust comes from traceability, not from assurances.',
        'For submissions and complaints there is a JSON export of the whole chain; it carries the exact recipe an opposing party needs to recompute every hash independently.',
        'The person can revoke the code at any time — even after having trusted you.',
      ],
    },
    {
      id: 'staff',
      h: 'For facility and agency staff',
      p: ['The only way staff act on cases is by handing out first-login stickers. Staff see no case data.'],
      steps: [
        'With a staff key you generate a batch of QR stickers in the "Help" tab. The keys are shown exactly once and stored only as hashes.',
        'Print the stickers and hand them out. The server does not know which sticker becomes which case — that link deliberately does not exist.',
        'Whoever scans a sticker only picks a PIN. The printed QR code then becomes their permanent re-entry code.',
        'Batch status shows which stickers were used, with the time rounded to the day so that no case can be reconstructed from it.',
        'Cases created from stickers count as "verified" and are included in the public figures. Facilities proposed by users are reviewed under "Help" → "Proposed facilities".',
      ],
    },
    {
      id: 'public',
      h: 'For the public, press and research',
      p: [
        'The public table shows the anonymous number, status, timestamps, days in the system and possibly the facility — never notes and never documents.',
        'The statistics deliberately do not count every entry: only cases that show activity over real time, or that were issued by staff, feed the headline figures. The counting rule and the number of cases per tier are published under "Integrity", including the unweighted figures, so the filter itself can be audited.',
        'Mass creation is actively made hard: computational cost per registration, trust tiers, and an hourly correlation scan. Suspicious cases are flagged, never deleted.',
        'Every chain and every figure is available through the open API. If you do not believe the numbers, recompute them.',
      ],
    },
    {
      id: 'limits',
      h: 'What we cannot and will not do',
      p: [
        'We cannot confirm that a person is who they claim to be — that is the price of anonymity, and it is intended.',
        'There is no panic button and no alarm feature. This app does not get anyone out of detention. In legal matters it supplements legal advice; it does not replace it.',
        'We store no IP addresses — neither in plaintext nor in an access log; only a daily re-peppered hash for abuse prevention, which disappears after 7 days. No cookies, no trackers, no third-party resources. And your browser does not tell anyone else it was here: we send no referrer at all, not to us and not to a site you open from here.',
        'We do not, however, claim to store nothing about you. Notes, documents and appointments are personal data, and documents are usually sensitive personal data — even without your name. They are encrypted individually, each case under its own key, and cannot be read without an action by you.',
        'This is not end-to-end encryption: for an NGO holding your share code to see a document, the server has to be able to decrypt it. The operator could do the same — but not invisibly: there is exactly one place in the code where a case is unlocked, and it writes every such event into your history. Where the origin is unclear, it is recorded as an operator access. What no such record can do: whoever holds both the database file and the key file decrypts outside this program. So do not upload anything whose disclosure you cannot risk under any circumstances.',
        'Erasure here means the key to your case is destroyed. After that your content is unreadable even in our backups — we could not hand it over even if somebody demanded it later. What remains is an anonymous entry with no details, plus the proof that nothing was altered.',
        'This application is in an early alpha stage. Do not rely on it alone in critical situations.',
      ],
    },
  ],
};
