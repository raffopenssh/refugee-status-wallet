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
  | 'privacy';

const en: Record<Keys, string> = {
  title: 'refugeestatus.eu', tagline: 'Anonymous, tamper-evident tracking of refugee whereabouts. Nobody sees your details without your permission.',
  public: 'Public table', register: 'Register', mycase: 'My case', centers: 'Centers',
  registerBtn: 'Create my anonymous ID', saveWarning: 'Save these now — the secret token is shown only once. Screenshot the QR code.',
  yourId: 'Your public anonymous ID', yourToken: 'Your secret token (like a password)',
  anonId: 'Anonymous ID', token: 'Secret token',
  checkin: 'Check in', statusL: 'My situation', center: 'Center (if any)', note: 'Note (optional)',
  useGps: 'Attach my GPS location', send: 'Send check-in', sent: 'Saved OK',
  uploadDoc: 'Upload a document (photo of papers, max 5MB)', shareBtn: 'Create share code for an NGO',
  shareCode: 'Share code', history: 'My history', load: 'Load',
  status: 'Status', lastSeen: 'Last seen', days: 'Days in system', checkins: 'Check-ins', none: '—',
  verify: 'Verify chain', chainOk: 'Hash chain intact — record not tampered', chainBad: 'WARNING: chain broken',
  st_free: 'free', st_reception: 'reception', st_detention: 'detention', st_deported: 'deported', st_released: 'released', st_unknown: 'unknown',
  privacy: 'Public data: anonymous ID, status, timestamps, days in system. Private (token or share code needed): GPS points, documents, notes.',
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
  uploadDoc: 'Dokument hochladen (Foto der Papiere, max. 5MB)', shareBtn: 'Freigabecode für NGO erstellen',
  shareCode: 'Freigabecode', history: 'Mein Verlauf', load: 'Laden',
  status: 'Status', lastSeen: 'Zuletzt gesehen', days: 'Tage im System', checkins: 'Check-ins',
  verify: 'Kette prüfen', chainOk: 'Hash-Kette intakt — nicht manipuliert', chainBad: 'WARNUNG: Kette unterbrochen',
  st_free: 'frei', st_reception: 'Erstaufnahme', st_detention: 'Schubhaft', st_deported: 'abgeschoben', st_released: 'entlassen', st_unknown: 'unbekannt',
  privacy: 'Öffentlich: anonyme ID, Status, Zeitstempel, Tage im System. Privat (Token oder Freigabecode nötig): GPS, Dokumente, Notizen.',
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
