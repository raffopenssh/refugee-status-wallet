export type Lang = 'en' | 'de' | 'ar' | 'fa' | 'so' | 'ps' | 'fr' | 'uk';

export const RTL: Lang[] = ['ar', 'fa', 'ps'];

export const LANGS: Record<Lang, string> = {
  en: 'English', de: 'Deutsch', ar: 'العربية', fa: 'فارسی',
  so: 'Soomaali', ps: 'پښتو', fr: 'Français', uk: 'Українська',
};

type Keys =
  | 'title' | 'tagline' | 'public' | 'register' | 'mycase' | 'centers'
  | 'registerBtn' | 'saveWarning' | 'yourId' | 'yourToken' | 'anonId' | 'token'
  | 'checkin' | 'statusL' | 'center' | 'note' | 'useGps' | 'send' | 'sent'
  | 'uploadDoc' | 'shareBtn' | 'shareCode' | 'history' | 'load'
  | 'status' | 'lastSeen' | 'days' | 'checkins' | 'none' | 'verify' | 'chainOk' | 'chainBad'
  | 'st_free' | 'st_reception' | 'st_detention' | 'st_deported' | 'st_released' | 'st_unknown'
  | 'privacy'
  | 'addCase' | 'addCaseHint' | 'filterPh' | 'allStatuses' | 'details' | 'activity'
  | 'qrHint' | 'alertBtn' | 'alertSent' | 'appointments' | 'apptTitlePh' | 'apptAdd'
  | 'apptDone' | 'overdue' | 'help' | 'eraseBtn' | 'eraseConfirm' | 'erased'
  | 'stats' | 'icsBtn' | 'icsHint' | 'resolveBtn' | 'alertResolved' | 'printBtn'
  | 'euNote' | 'euOver6m' | 'euDetLong' | 'missing30' | 'byStatus' | 'byCenter' | 'avgDays' | 'cases'
  | 'exportBtn' | 'myCodes' | 'revoke' | 'accessLog' | 'caseworker' | 'readOnly' | 'timeline' | 'daysHeld'
  | 'pin' | 'pinYour' | 'pinRemember' | 'pinEnter' | 'pinWrong' | 'pinLocked' | 'pinChoose' | 'pinKeep'
  | 'rejoinTitle' | 'rejoinHint' | 'rejoinLink' | 'rejoinScan' | 'rejoinUpload' | 'rejoinPaste' | 'rejoinOk'
  | 'rejoinNoQr' | 'rejoinCamErr' | 'openCase' | 'haveCase' | 'newHere' | 'saveLink' | 'copyLink' | 'copied'
  | 'screenshotHint' | 'docType' | 'docTypeHint'
  | 'dt_bescheid' | 'dt_ladung' | 'dt_verfahrensanordnung' | 'dt_zustellung' | 'dt_karte' | 'dt_sonstiges' | 'back'

const en: Record<Keys, string> = {
  title: 'refugeestatus.eu', tagline: 'Anonymous, tamper-evident tracking of refugee whereabouts. Nobody sees your details without your permission.',
  public: 'Public table', register: 'Register', mycase: 'My case', centers: 'Centers',
  registerBtn: 'Create my anonymous ID', saveWarning: 'Save these now — the secret token is shown only once. Screenshot the QR code.',
  yourId: 'Your public anonymous ID', yourToken: 'Your secret token (like a password)',
  anonId: 'Anonymous ID', token: 'Secret token',
  checkin: 'Check in', statusL: 'My situation', center: 'Center (if any)', note: 'Note (optional)',
  useGps: 'Attach my GPS location', send: 'Send check-in', sent: 'Saved OK',
  uploadDoc: 'Upload an official letter about your case (photo or PDF, max 5MB)', shareBtn: 'Create share code for an NGO',
  shareCode: 'Share code', history: 'My history', load: 'Load',
  status: 'Status', lastSeen: 'Last seen', days: 'Days in system', checkins: 'Check-ins', none: '—',
  verify: 'Verify chain', chainOk: 'Hash chain intact — record not tampered', chainBad: 'WARNING: chain broken',
  st_free: 'free', st_reception: 'reception', st_detention: 'detention', st_deported: 'deported', st_released: 'released', st_unknown: 'unknown',
  privacy: 'Public data: anonymous ID, status, timestamps, days in system. Private (token or share code needed): GPS points, documents, notes.',
  addCase: 'Add my case',
  addCaseHint: 'Are you a refugee? Create your free anonymous ID here. No name, no papers needed. Only you control who sees your data.',
  filterPh: 'Search ID or center…', allStatuses: 'All statuses', details: 'Details', activity: 'Activity',
  qrHint: 'Scan this QR code with any phone to open your case again — even from a printed list.',
  alertBtn: 'Emergency alert', alertSent: 'Alert recorded and publicly visible',
  appointments: 'Appointments and deadlines', apptTitlePh: 'e.g. BFA interview, appeal deadline', apptAdd: 'Add reminder',
  apptDone: 'Done', overdue: 'OVERDUE', help: 'Help',
  eraseBtn: 'Erase my private data', eraseConfirm: 'This permanently deletes your GPS points, notes and documents and revokes all share codes. Cannot be undone. Continue?',
  erased: 'Private data erased',
  exportBtn: 'Download my case (JSON)', myCodes: 'My share codes', revoke: 'Revoke',
  accessLog: 'Who accessed my case', caseworker: 'Caseworker view', readOnly: 'Read-only, shared with consent', timeline: 'Timeline',
  daysHeld: 'Days held',
  stats: 'Statistics', icsBtn: 'Add to phone calendar (.ics)',
  icsHint: 'Downloads a calendar file. Your phone will remind you 2 days and 3 hours before each date. No email or phone number needed.',
  resolveBtn: 'Resolve alert', alertResolved: 'Alert marked resolved',
  printBtn: 'Print case sheet',
  euNote: 'Thresholds follow the EU Pact on Migration and Asylum (2024): asylum decisions are due within 6 months (Regulation (EU) 2024/1348, extendable), and detention must be as short as possible with a strict upper bound (Directive (EU) 2024/1346, Return Directive 2008/115/EC).',
  euOver6m: 'Cases over 6-month decision deadline', euDetLong: 'Detention over 60 days',
  missing30: 'No contact for 30+ days', byStatus: 'By status', byCenter: 'By center',
  avgDays: 'Avg days', cases: 'Cases',
  pin: 'PIN', pinYour: 'Your 6-digit PIN', back: 'Back', pinRemember: 'Remember this PIN. You need it together with your link or QR code to open your case again.',
  pinEnter: 'Enter your 6-digit PIN', pinWrong: 'Wrong PIN or link', pinLocked: 'Too many tries. Wait 15 minutes.',
  pinChoose: 'Choose my own PIN', pinKeep: 'Keep this PIN',
  rejoinTitle: 'Open my case', rejoinHint: 'Use your personal link, scan your QR code, or upload a screenshot of it. Then enter your PIN.',
  rejoinLink: 'Your personal link', rejoinScan: 'Scan QR with camera', rejoinUpload: 'Upload QR screenshot',
  rejoinPaste: 'Or paste your link here', rejoinOk: 'Welcome back. Your case is open.',
  rejoinNoQr: 'No QR code found in this image. Try a clearer photo.', rejoinCamErr: 'Camera not available. Upload a screenshot instead.',
  openCase: 'Open case', haveCase: 'I already have a case', newHere: 'I am new here',
  saveLink: 'Save your link and PIN now: screenshot this QR code or copy the link. Together with your PIN it opens your case on any phone.',
  copyLink: 'Copy link', copied: 'Copied',
  screenshotHint: 'Screenshot this screen now.',
  docType: 'What kind of letter is this?', docTypeHint: 'Upload official letters about your case (Bescheid, summons). Do NOT upload your passport or ID card.',
  dt_bescheid: 'Decision (Bescheid)', dt_ladung: 'Summons / interview invitation (Ladung)',
  dt_verfahrensanordnung: 'Procedural order (Verfahrensanordnung)', dt_zustellung: 'Delivery note (Zustellung)',
  dt_karte: 'Procedure card (Verfahrenskarte / white card)', dt_sonstiges: 'Other letter',
};

const de: Record<Keys, string> = {
  ...en,
  tagline: 'Anonyme, manipulationssichere Erfassung des Aufenthalts von Geflüchteten. Niemand sieht deine Daten ohne deine Zustimmung.',
  public: 'Öffentliche Tabelle', register: 'Registrieren', mycase: 'Mein Fall', centers: 'Einrichtungen',
  registerBtn: 'Anonyme ID erstellen', saveWarning: 'Jetzt speichern — der geheime Token wird nur einmal angezeigt. QR-Code abfotografieren.',
  yourId: 'Deine öffentliche anonyme ID', yourToken: 'Dein geheimer Token (wie ein Passwort)',
  anonId: 'Anonyme ID', token: 'Geheimer Token',
  checkin: 'Einchecken', statusL: 'Meine Situation', center: 'Einrichtung (falls zutreffend)', note: 'Notiz (optional)',
  useGps: 'GPS-Position anhängen', send: 'Check-in senden', sent: 'Gespeichert OK',
  uploadDoc: 'Amtliches Schreiben zu deinem Verfahren hochladen (Foto oder PDF, max. 5MB)', shareBtn: 'Freigabecode für NGO erstellen',
  shareCode: 'Freigabecode', history: 'Mein Verlauf', load: 'Laden',
  status: 'Status', lastSeen: 'Zuletzt gesehen', days: 'Tage im System', checkins: 'Check-ins',
  verify: 'Kette prüfen', chainOk: 'Hash-Kette intakt — nicht manipuliert', chainBad: 'WARNUNG: Kette unterbrochen',
  st_free: 'frei', st_reception: 'Erstaufnahme', st_detention: 'Schubhaft', st_deported: 'abgeschoben', st_released: 'entlassen', st_unknown: 'unbekannt',
  privacy: 'Öffentlich: anonyme ID, Status, Zeitstempel, Tage im System. Privat (Token oder Freigabecode nötig): GPS, Dokumente, Notizen.',
  addCase: 'Meinen Fall anlegen',
  addCaseHint: 'Du bist geflüchtet? Erstelle hier deine kostenlose anonyme ID. Kein Name, keine Papiere nötig. Nur du bestimmst, wer deine Daten sieht.',
  filterPh: 'ID oder Einrichtung suchen…', allStatuses: 'Alle Status', details: 'Details', activity: 'Aktivität',
  qrHint: 'Diesen QR-Code mit jedem Handy scannen, um deinen Fall wieder zu öffnen — auch von einer gedruckten Liste.',
  alertBtn: 'Notfall-Alarm', alertSent: 'Alarm gespeichert und öffentlich sichtbar',
  appointments: 'Termine und Fristen', apptTitlePh: 'z. B. BFA-Einvernahme, Beschwerdefrist', apptAdd: 'Erinnerung anlegen',
  apptDone: 'Erledigt', overdue: 'ÜBERFÄLLIG', help: 'Hilfe',
  eraseBtn: 'Meine privaten Daten löschen', eraseConfirm: 'Löscht GPS, Notizen und Dokumente unwiderruflich und widerruft alle Freigabecodes. Fortfahren?',
  erased: 'Private Daten gelöscht',
  exportBtn: 'Meinen Fall herunterladen (JSON)', myCodes: 'Meine Freigabecodes', revoke: 'Widerrufen',
  accessLog: 'Wer hat meinen Fall eingesehen', caseworker: 'Sachbearbeiter-Ansicht', readOnly: 'Nur lesend, mit Zustimmung geteilt', timeline: 'Verlauf',
  daysHeld: 'Tage angehalten',
  stats: 'Statistik', icsBtn: 'In Handy-Kalender übernehmen (.ics)',
  icsHint: 'Lädt eine Kalenderdatei. Dein Handy erinnert dich 2 Tage und 3 Stunden vor jedem Termin. Keine E-Mail, keine Telefonnummer nötig.',
  resolveBtn: 'Alarm aufheben', alertResolved: 'Alarm als aufgehoben vermerkt',
  printBtn: 'Fallblatt drucken',
  euNote: 'Schwellenwerte folgen dem EU-Migrations- und Asylpakt (2024): Asylentscheidungen binnen 6 Monaten (Verordnung (EU) 2024/1348, verlängerbar), Schubhaft so kurz wie möglich mit strikter Obergrenze (Richtlinie (EU) 2024/1346, Rückführungsrichtlinie 2008/115/EG).',
  euOver6m: 'Fälle über 6-Monats-Entscheidungsfrist', euDetLong: 'Schubhaft über 60 Tage',
  missing30: 'Kein Kontakt seit 30+ Tagen', byStatus: 'Nach Status', byCenter: 'Nach Einrichtung',
  avgDays: 'Ø Tage', cases: 'Fälle',
  pin: 'PIN', pinYour: 'Deine 6-stellige PIN', back: 'Zurück', pinRemember: 'Merk dir diese PIN. Du brauchst sie zusammen mit deinem Link oder QR-Code, um deinen Fall wieder zu öffnen.',
  pinEnter: 'Gib deine 6-stellige PIN ein', pinWrong: 'Falsche PIN oder falscher Link', pinLocked: 'Zu viele Versuche. 15 Minuten warten.',
  pinChoose: 'Eigene PIN wählen', pinKeep: 'Diese PIN behalten',
  rejoinTitle: 'Meinen Fall öffnen', rejoinHint: 'Nutze deinen persönlichen Link, scanne deinen QR-Code oder lade einen Screenshot davon hoch. Dann PIN eingeben.',
  rejoinLink: 'Dein persönlicher Link', rejoinScan: 'QR mit Kamera scannen', rejoinUpload: 'QR-Screenshot hochladen',
  rejoinPaste: 'Oder Link hier einfügen', rejoinOk: 'Willkommen zurück. Dein Fall ist offen.',
  rejoinNoQr: 'Kein QR-Code im Bild gefunden. Versuche ein schärferes Foto.', rejoinCamErr: 'Kamera nicht verfügbar. Lade stattdessen einen Screenshot hoch.',
  openCase: 'Fall öffnen', haveCase: 'Ich habe schon einen Fall', newHere: 'Ich bin neu hier',
  saveLink: 'Speichere Link und PIN jetzt: QR-Code abfotografieren oder Link kopieren. Zusammen mit der PIN öffnet er deinen Fall auf jedem Handy.',
  copyLink: 'Link kopieren', copied: 'Kopiert',
  screenshotHint: 'Mach jetzt einen Screenshot von diesem Bildschirm.',
  docType: 'Was für ein Schreiben ist das?', docTypeHint: 'Lade amtliche Schreiben zu deinem Verfahren hoch (Bescheid, Ladung). KEINEN Reisepass oder Ausweis hochladen.',
  dt_bescheid: 'Bescheid', dt_ladung: 'Ladung / Einvernahmetermin',
  dt_verfahrensanordnung: 'Verfahrensanordnung', dt_zustellung: 'Zustellnachweis (RSa/RSb)',
  dt_karte: 'Verfahrenskarte (weiße Karte)', dt_sonstiges: 'Anderes Schreiben',
};

const ar: Record<Keys, string> = {
  ...en,
  tagline: 'تتبع مجهول ومضاد للتلاعب لأماكن وجود اللاجئين. لا أحد يرى بياناتك دون إذنك.',
  public: 'الجدول العام', register: 'التسجيل', mycase: 'ملفي', centers: 'المراكز',
  registerBtn: 'إنشاء هويتي المجهولة', saveWarning: 'احفظ هذا الآن — الرمز السري يظهر مرة واحدة فقط. صوّر رمز QR.',
  yourId: 'هويتك العامة المجهولة', yourToken: 'رمزك السري (مثل كلمة مرور)',
  anonId: 'الهوية المجهولة', token: 'الرمز السري',
  checkin: 'تسجيل الحضور', statusL: 'وضعي', center: 'المركز (إن وجد)', note: 'ملاحظة (اختياري)',
  useGps: 'إرفاق موقعي GPS', send: 'إرسال', sent: 'تم الحفظ OK',
  uploadDoc: 'رفع مستند (صورة الأوراق، حد أقصى 5MB)', shareBtn: 'إنشاء رمز مشاركة لمنظمة',
  shareCode: 'رمز المشاركة', history: 'سجلي', load: 'تحميل',
  status: 'الحالة', lastSeen: 'آخر ظهور', days: 'أيام في النظام', checkins: 'تسجيلات',
  verify: 'التحقق من السلسلة', chainOk: 'السلسلة سليمة — لم يتم التلاعب', chainBad: 'تحذير: السلسلة مكسورة',
  st_free: 'حر', st_reception: 'استقبال', st_detention: 'احتجاز', st_deported: 'مُرحّل', st_released: 'مُفرج عنه', st_unknown: 'غير معروف',
  privacy: 'عام: الهوية المجهولة والحالة والأوقات. خاص (يتطلب رمزاً): GPS والمستندات والملاحظات.',
  pin: 'الرقم السري PIN', pinYour: 'رقمك السري المكوّن من 6 أرقام', back: 'رجوع',
  pinRemember: 'احفظ هذا الرقم. تحتاجه مع رابطك أو رمز QR لفتح ملفك مرة أخرى.',
  pinEnter: 'أدخل رقمك السري (6 أرقام)', pinWrong: 'رقم سري أو رابط خاطئ', pinLocked: 'محاولات كثيرة. انتظر 15 دقيقة.',
  pinChoose: 'اختيار رقم خاص بي', pinKeep: 'الاحتفاظ بهذا الرقم',
  rejoinTitle: 'فتح ملفي', rejoinHint: 'استخدم رابطك الشخصي، أو امسح رمز QR، أو ارفع لقطة شاشة له. ثم أدخل رقمك السري.',
  rejoinLink: 'رابطك الشخصي', rejoinScan: 'مسح QR بالكاميرا', rejoinUpload: 'رفع لقطة شاشة QR',
  rejoinPaste: 'أو الصق رابطك هنا', rejoinOk: 'أهلاً بعودتك. ملفك مفتوح.',
  rejoinNoQr: 'لم يُعثر على رمز QR في الصورة. جرّب صورة أوضح.', rejoinCamErr: 'الكاميرا غير متاحة. ارفع لقطة شاشة بدلاً من ذلك.',
  openCase: 'فتح الملف', haveCase: 'لدي ملف بالفعل', newHere: 'أنا جديد هنا',
  saveLink: 'احفظ الرابط والرقم السري الآن: صوّر رمز QR أو انسخ الرابط. مع رقمك السري يفتح ملفك على أي هاتف.',
  copyLink: 'نسخ الرابط', copied: 'تم النسخ',
  screenshotHint: 'خذ لقطة شاشة لهذه الشاشة الآن.',
  docType: 'ما نوع هذا الكتاب؟', docTypeHint: 'ارفع الرسائل الرسمية المتعلقة بقضيتك (قرار، استدعاء). لا ترفع جواز سفرك أو بطاقة هويتك.',
  dt_bescheid: 'قرار (Bescheid)', dt_ladung: 'استدعاء / موعد مقابلة (Ladung)',
  dt_verfahrensanordnung: 'أمر إجرائي (Verfahrensanordnung)', dt_zustellung: 'إشعار تسليم (Zustellung)',
  dt_karte: 'بطاقة الإجراء (البطاقة البيضاء)', dt_sonstiges: 'كتاب آخر',
};

const fa: Record<Keys, string> = {
  ...en,
  tagline: 'ردیابی ناشناس و غیرقابل دستکاری محل پناهجویان. هیچ‌کس بدون اجازه شما اطلاعاتتان را نمی‌بیند.',
  public: 'جدول عمومی', register: 'ثبت‌نام', mycase: 'پرونده من', centers: 'مراکز',
  registerBtn: 'ساخت شناسه ناشناس', saveWarning: 'همین حالا ذخیره کنید — توکن مخفی فقط یک بار نمایش داده می‌شود.',
  yourId: 'شناسه عمومی ناشناس شما', yourToken: 'توکن مخفی شما (مانند رمز عبور)',
  anonId: 'شناسه ناشناس', token: 'توکن مخفی',
  checkin: 'اعلام حضور', statusL: 'وضعیت من', center: 'مرکز (در صورت وجود)', note: 'یادداشت (اختیاری)',
  useGps: 'پیوست موقعیت GPS', send: 'ارسال', sent: 'ذخیره شد OK',
  uploadDoc: 'بارگذاری سند (عکس مدارک، حداکثر 5MB)', shareBtn: 'ساخت کد اشتراک برای سازمان',
  shareCode: 'کد اشتراک', history: 'تاریخچه من', load: 'بارگیری',
  status: 'وضعیت', lastSeen: 'آخرین بازدید', days: 'روزها در سیستم', checkins: 'حضورها',
  verify: 'بررسی زنجیره', chainOk: 'زنجیره سالم است — دستکاری نشده', chainBad: 'هشدار: زنجیره شکسته',
  st_free: 'آزاد', st_reception: 'پذیرش', st_detention: 'بازداشت', st_deported: 'اخراج شده', st_released: 'آزاد شده', st_unknown: 'نامشخص',
  privacy: 'عمومی: شناسه ناشناس، وضعیت، زمان‌ها. خصوصی (نیاز به توکن): GPS، اسناد، یادداشت‌ها.',
  pin: 'پین (PIN)', pinYour: 'پین ۶ رقمی شما', back: 'بازگشت',
  pinRemember: 'این پین را به خاطر بسپارید. برای باز کردن دوباره پرونده به آن همراه لینک یا کد QR نیاز دارید.',
  pinEnter: 'پین ۶ رقمی خود را وارد کنید', pinWrong: 'پین یا لینک اشتباه', pinLocked: 'تلاش بیش از حد. ۱۵ دقیقه صبر کنید.',
  pinChoose: 'انتخاب پین دلخواه', pinKeep: 'همین پین بماند',
  rejoinTitle: 'باز کردن پرونده من', rejoinHint: 'از لینک شخصی خود استفاده کنید، کد QR را اسکن کنید یا اسکرین‌شات آن را بارگذاری کنید. سپس پین را وارد کنید.',
  rejoinLink: 'لینک شخصی شما', rejoinScan: 'اسکن QR با دوربین', rejoinUpload: 'بارگذاری اسکرین‌شات QR',
  rejoinPaste: 'یا لینک را اینجا بچسبانید', rejoinOk: 'خوش آمدید. پرونده شما باز شد.',
  rejoinNoQr: 'کد QR در تصویر پیدا نشد. عکس واضح‌تری امتحان کنید.', rejoinCamErr: 'دوربین در دسترس نیست. اسکرین‌شات بارگذاری کنید.',
  openCase: 'باز کردن پرونده', haveCase: 'من پرونده دارم', newHere: 'من تازه اینجا هستم',
  saveLink: 'لینک و پین را همین حالا ذخیره کنید: از کد QR اسکرین‌شات بگیرید یا لینک را کپی کنید. همراه پین، پرونده شما را روی هر گوشی باز می‌کند.',
  copyLink: 'کپی لینک', copied: 'کپی شد',
  screenshotHint: 'همین حالا از این صفحه اسکرین‌شات بگیرید.',
  docType: 'این چه نوع نامه‌ای است؟', docTypeHint: 'نامه‌های رسمی پرونده خود را بارگذاری کنید (تصمیم، احضاریه). پاسپورت یا کارت شناسایی خود را بارگذاری نکنید.',
  dt_bescheid: 'تصمیم (Bescheid)', dt_ladung: 'احضاریه / وقت مصاحبه (Ladung)',
  dt_verfahrensanordnung: 'دستور روند پرونده (Verfahrensanordnung)', dt_zustellung: 'رسید ابلاغ (Zustellung)',
  dt_karte: 'کارت روند پناهندگی (کارت سفید)', dt_sonstiges: 'نامه دیگر',
};

const fr: Record<Keys, string> = {
  ...en,
  tagline: 'Suivi anonyme et inviolable de la situation des réfugiés. Personne ne voit vos données sans votre permission.',
  public: 'Tableau public', register: 'S’inscrire', mycase: 'Mon dossier', centers: 'Centres',
  registerBtn: 'Créer mon identifiant anonyme', saveWarning: 'Enregistrez maintenant — le jeton secret ne s’affiche qu’une fois.',
  yourId: 'Votre identifiant public anonyme', yourToken: 'Votre jeton secret (comme un mot de passe)',
  anonId: 'Identifiant anonyme', token: 'Jeton secret',
  checkin: 'Pointer', statusL: 'Ma situation', center: 'Centre (le cas échéant)', note: 'Note (facultatif)',
  useGps: 'Joindre ma position GPS', send: 'Envoyer', sent: 'Enregistré OK',
  uploadDoc: 'Téléverser un document (photo des papiers, max 5MB)', shareBtn: 'Créer un code de partage pour une ONG',
  shareCode: 'Code de partage', history: 'Mon historique', load: 'Charger',
  status: 'Statut', lastSeen: 'Vu le', days: 'Jours dans le système', checkins: 'Pointages',
  verify: 'Vérifier la chaîne', chainOk: 'Chaîne intacte — non falsifiée', chainBad: 'ATTENTION : chaîne rompue',
  st_free: 'libre', st_reception: 'accueil', st_detention: 'rétention', st_deported: 'expulsé', st_released: 'libéré', st_unknown: 'inconnu',
  privacy: 'Public : identifiant anonyme, statut, horodatages. Privé (jeton ou code requis) : GPS, documents, notes.',
};

const uk: Record<Keys, string> = {
  ...en,
  tagline: 'Анонімне, захищене від підробки відстеження місцезнаходження біженців. Ніхто не бачить ваші дані без вашого дозволу.',
  public: 'Публічна таблиця', register: 'Реєстрація', mycase: 'Моя справа', centers: 'Центри',
  registerBtn: 'Створити анонімний ID', saveWarning: 'Збережіть зараз — секретний токен показується лише раз.',
  yourId: 'Ваш публічний анонімний ID', yourToken: 'Ваш секретний токен (як пароль)',
  anonId: 'Анонімний ID', token: 'Секретний токен',
  checkin: 'Відмітитися', statusL: 'Моя ситуація', center: 'Центр (якщо є)', note: 'Нотатка (необов’язково)',
  useGps: 'Додати GPS-локацію', send: 'Надіслати', sent: 'Збережено OK',
  uploadDoc: 'Завантажити документ (фото, макс. 5MB)', shareBtn: 'Створити код доступу для НГО',
  shareCode: 'Код доступу', history: 'Моя історія', load: 'Завантажити',
  status: 'Статус', lastSeen: 'Останнє', days: 'Днів у системі', checkins: 'Відмітки',
  verify: 'Перевірити ланцюг', chainOk: 'Ланцюг цілий — без втручань', chainBad: 'УВАГА: ланцюг розірвано',
  st_free: 'вільний', st_reception: 'прийом', st_detention: 'затримання', st_deported: 'депортовано', st_released: 'звільнено', st_unknown: 'невідомо',
  privacy: 'Публічно: анонімний ID, статус, час. Приватно (потрібен токен): GPS, документи, нотатки.',
};

// Somali and Pashto fall back to English with a few key terms.
const so: Record<Keys, string> = { ...en,
  public: 'Shaxda dadweynaha', register: 'Isdiiwaangeli', mycase: 'Kiiskayga', centers: 'Xarumaha',
  registerBtn: 'Samee aqoonsigayga qarsoon', checkin: 'Isdiiwaangeli goobta', send: 'Dir', load: 'Rar',
  st_free: 'xor', st_detention: 'xabsi', st_deported: 'la masaafuriyay', st_unknown: 'lama yaqaan' };
const ps: Record<Keys, string> = { ...en,
  public: 'عامه جدول', register: 'راجستر', mycase: 'زما دوسیه', centers: 'مرکزونه',
  registerBtn: 'زما نامعلوم پیژند جوړ کړه', checkin: 'حاضري', send: 'ولیږه', load: 'بار کړه',
  st_free: 'آزاد', st_detention: 'توقیف', st_deported: 'ایستول شوی', st_unknown: 'نامعلوم' };

export const T: Record<Lang, Record<Keys, string>> = { en, de, ar, fa, so, ps, fr, uk };

// 5-sentence mission statement, shown below the public table, rotating through all languages.
export const WHY: Record<Lang, string> = {
  en: 'Every year, thousands of people wait in reception and detention centers across Europe with no independent record of where they are or for how long. This app gives every refugee a free anonymous ID and a tamper-evident history of their own journey — nobody sees names, documents, or locations without the person’s explicit consent. NGOs and lawyers can spot the worst cases and act with the person’s permission. Governments benefit too: anonymous statistics reveal overloaded centers, long waits, and lost contacts early, a verifiable record settles disputes fairly, and appointment reminders mean fewer missed hearings. What is recorded here cannot be silently changed — by anyone, on any side.',
  de: 'Jedes Jahr warten tausende Menschen in Aufnahme- und Anhaltezentren in Europa, ohne dass unabhängig festgehalten wird, wo sie sind und wie lange. Diese App gibt jedem Geflüchteten eine kostenlose anonyme ID und eine manipulationssichere Geschichte des eigenen Weges — niemand sieht Namen, Dokumente oder Orte ohne ausdrückliche Zustimmung. NGOs und Anwälte können die schlimmsten Fälle erkennen und mit Erlaubnis handeln. Auch Behörden profitieren: Anonyme Statistiken zeigen überlastete Zentren, lange Wartezeiten und Kontaktabbrüche früh, ein prüfbarer Verlauf klärt Streitfälle fair, und Terminerinnerungen bedeuten weniger versäumte Anhörungen. Was hier festgehalten ist, kann niemand still ändern — auf keiner Seite.',
  ar: 'كل عام، ينتظر آلاف الأشخاص في مراكز الاستقبال والاحتجاز في أوروبا دون أي سجل مستقل لمكانهم أو مدة انتظارهم. يمنح هذا التطبيق كل لاجئ هوية مجهولة مجانية وسجلاً مضاداً للتلاعب لرحلته — لا أحد يرى الأسماء أو المستندات أو المواقع دون موافقة صريحة. تستطيع المنظمات والمحامون رصد أسوأ الحالات والتصرف بإذن الشخص. وتستفيد الحكومات أيضاً: إحصاءات مجهولة تكشف مبكراً المراكز المكتظة وفترات الانتظار الطويلة وانقطاع التواصل، وسجل قابل للتحقق يحسم النزاعات بإنصاف، وتذكيرات المواعيد تعني جلسات فائتة أقل. ما يُسجل هنا لا يمكن لأحد تغييره بصمت — من أي طرف كان.',
  fa: 'هر سال هزاران نفر در مراکز پذیرش و بازداشت در اروپا منتظر می‌مانند، بدون هیچ سابقه مستقلی از اینکه کجا هستند و چقدر طول می‌کشد. این برنامه به هر پناهجو یک شناسه ناشناس رایگان و تاریخچه‌ای غیرقابل دستکاری می‌دهد — هیچ‌کس بدون رضایت صریح نام‌ها، مدارک یا مکان‌ها را نمی‌بیند. سازمان‌ها و وکلا می‌توانند بدترین موارد را ببینند و با اجازه فرد اقدام کنند. دولت‌ها هم سود می‌برند: آمار ناشناس مراکز پرازدحام، انتظارهای طولانی و قطع تماس‌ها را زود نشان می‌دهد، سابقه قابل راستی‌آزمایی اختلافات را منصفانه حل می‌کند و یادآوری وقت‌ها یعنی جلسات ازدست‌رفته کمتر. آنچه اینجا ثبت می‌شود را هیچ‌کس نمی‌تواند بی‌صدا تغییر دهد — از هیچ طرفی.',
  so: 'Sannad kasta, kumanaan qof ayaa ku suga xarumaha soo-dhaweynta iyo xabsiga ee Yurub iyagoo aan lahayn diiwaan madax-bannaan oo muujinaya halka ay joogaan iyo inta ay sugayeen. Barnaamijkan wuxuu qof kasta oo qaxooti ah siinayaa aqoonsi qarsoon oo bilaash ah iyo taariikh aan la beddeli karin oo safarkiisa ah. Qofna ma arki karo magacyada, dukumentiyada, ama goobaha iyada oo aan qaxootigu si cad u oggolaan. Ururada iyo qareennadu waxay arki karaan kiisaska ugu xun — dadka muddo aad u dheer la hayay ama la waayay — waxayna ku dhaqmi karaan oggolaanshaha qofka. Waxa halkan lagu qoro qofna si aamusan uma beddeli karo.',
  ps: 'هر کال زرګونه خلک د اروپا په منلو او توقیف مرکزونو کې انتظار کوي، پرته له دې چې کوم خپلواک ستونزې ریکارډ ولري چې دوی چېرته دي او څومره وخت. دا اپ هر کډوال ته وړیا نامعلوم پیژند او د هغه د سفر نه بدلېدونکې تاریخچه ورکوي. هیڅوک نشي کولی د کډوال له څرګندې رضا پرته نومونه، اسناد یا ځایونه وګوري. موسسې او وکیلان کولی تر ټولو بد حالتونه وټاکي — هغه کسان چې ډېر اوږد ساتل شوي یا ورک شوي — او د هغه په اجازه ګام پورته کړي. څه چې دلته ثبت کیږي هیڅوک یې په پټه نشي بدلولای.',
  fr: 'Chaque année, des milliers de personnes attendent dans des centres d’accueil et de rétention en Europe sans aucun registre indépendant de l’endroit où elles se trouvent ni de la durée. Cette application donne à chaque réfugié un identifiant anonyme gratuit et un historique inviolable de son propre parcours. Personne ne peut voir les noms, documents ou lieux sans le consentement explicite du réfugié. Les ONG et les avocats peuvent repérer les pires cas — personnes retenues bien trop longtemps ou disparues — et agir avec la permission de la personne. Ce qui est enregistré ici ne peut être modifié en silence, par personne.',
  uk: 'Щороку тисячі людей чекають у центрах прийому та затримання по всій Європі без жодного незалежного запису про те, де вони і як довго. Цей застосунок дає кожному біженцю безкоштовний анонімний ID та захищену від підробки історію власного шляху. Ніхто не бачить імен, документів чи місць без явної згоди біженця. НГО та юристи можуть помітити найгірші випадки — людей, яких тримають занадто довго або які зникли — і діяти з дозволу людини. Те, що записано тут, ніхто не може непомітно змінити.',
};
