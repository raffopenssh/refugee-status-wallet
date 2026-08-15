// UI strings live in src/locales/<lang>.json, one flat file per language, so a
// translator can work on a single readable file without touching TypeScript.
// English is the source of truth: its keys define the `Keys` type, and any
// string a language has not translated yet falls back to the English one.
import en from './locales/en.json';
import de from './locales/de.json';
import ar from './locales/ar.json';
import fa from './locales/fa.json';
import ps from './locales/ps.json';
import ckb from './locales/ckb.json';
import ku from './locales/ku.json';
import tr from './locales/tr.json';
import ru from './locales/ru.json';
import uk from './locales/uk.json';
import so from './locales/so.json';
import hi from './locales/hi.json';
import pa from './locales/pa.json';
import fr from './locales/fr.json';

export type Keys = keyof typeof en;
export type Strings = Record<Keys, string>;

// The languages people actually arrive with in Austria (BMI asylum statistics:
// Syria, Afghanistan, Turkey, Somalia, Morocco, Russia, Iran, India, Iraq,
// Ukraine) plus the two languages of the country itself.
export const LANGS = {
  en: 'English', de: 'Deutsch', ar: 'العربية', fa: 'فارسی / دری',
  ps: 'پښتو', ckb: 'کوردیی ناوەندی', ku: 'Kurdî', tr: 'Türkçe',
  ru: 'Русский', uk: 'Українська', so: 'Soomaali', hi: 'हिन्दी',
  pa: 'ਪੰਜਾਬੀ', fr: 'Français',
} as const;

export type Lang = keyof typeof LANGS;

export const RTL: Lang[] = ['ar', 'fa', 'ps', 'ckb'];

const raw: Record<Lang, Partial<Strings>> = {
  en, de, ar, fa, ps, ckb, ku, tr, ru, uk, so, hi, pa, fr,
};

// Missing keys fall back to English rather than rendering blank: an untranslated
// label is survivable, an empty button is not.
const fill = (o: Partial<Strings>): Strings => ({ ...(en as Strings), ...o });

export const T = Object.fromEntries(
  (Object.keys(raw) as Lang[]).map(l => [l, fill(raw[l])]),
) as Record<Lang, Strings>;

// Short mission statement shown below the public table, rotating through all
// languages. Kept in the same per-language file, under the key `why`.
export const WHY = Object.fromEntries(
  (Object.keys(raw) as Lang[]).map(l => [l, T[l].why]),
) as Record<Lang, string>;
