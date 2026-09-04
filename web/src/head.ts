// Document head, kept in sync with language and screen.
//
// The app is one static HTML file, so index.html can only carry one language
// and one title. That is fine for a crawler (it gets English, the source of
// truth) but wrong for a person: someone who switched to Farsi should see a
// Farsi tab title, and a link to "#/centers" pasted into a chat should not read
// "My case". So the title, the description and the og:locale are updated live —
// from the same locale files as the rest of the UI, never hardcoded here.
//
// Nothing from a case ever reaches this. The title is derived from the tab
// alone; the fragment already keeps ids out of anything a server can see, and
// the title is one of the few strings a screenshot or a screen recording
// carries along.
import { useEffect } from 'react';
import type { Lang, Strings } from './i18n';

const SITE = 'refugeestatus.eu';

// og:locale wants a full BCP-47 tag with a region; the app's language codes do
// not have one. These are the regions the languages are actually read in here.
const OG_LOCALE: Record<string, string> = {
  en: 'en_GB', de: 'de_AT', ar: 'ar_AR', fa: 'fa_IR', ps: 'ps_AF', ckb: 'ckb_IQ',
  ku: 'ku_TR', tr: 'tr_TR', ru: 'ru_RU', uk: 'uk_UA', so: 'so_SO', hi: 'hi_IN',
  pa: 'pa_IN', fr: 'fr_FR',
};

function meta(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.content = content;
}

/** Keep <title>, the description and og:locale in step with language + tab. */
export function useHead(lang: Lang, t: Strings, tab: string) {
  useEffect(() => {
    const label: Record<string, string> = {
      public: t.public, mycase: t.mycase, centers: t.centers, help: t.help,
      about: t.about, impressum: 'Impressum', datenschutz: 'Datenschutz', license: t.openSource,
    };
    // The home tab gets the sentence that says what this is; the others get
    // their own name first, because that is what a row of browser tabs shows.
    document.title = tab === 'public' || !label[tab]
      ? `${SITE} — ${t.seoTitle}`
      : `${label[tab]} — ${SITE}`;
    meta('meta[name="description"]', 'name', 'description', t.seoDesc);
    meta('meta[property="og:locale"]', 'property', 'og:locale', OG_LOCALE[lang] || 'en_GB');
  }, [lang, t, tab]);
}
