// Deep links to a section of a long page. Every heading that someone might
// want to send to a lawyer, a journalist or a colleague ("read point 3 of the
// privacy notice") gets an id and a small link next to it, so the address bar
// carries the exact place and a bookmark reopens it.
//
// The marker is a plain "#", never an icon font or an emoji, and it only
// becomes visible on hover/focus so the prose stays quiet.
import { useEffect, type ReactNode } from 'react';
import { navigate } from './route';

export function slugify(s: string): string {
  return s.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

/**
 * Scroll to the anchor named in the route, once its section is on screen.
 * Sections on the figures and help tabs appear only after their data has been
 * fetched, so a bookmarked anchor is retried for a couple of seconds rather
 * than silently missed on a slow connection.
 */
export function useAnchorScroll(id: string | undefined, deps: unknown[] = []) {
  useEffect(() => {
    if (!id) return;
    let tries = 0, raf = 0, timer = 0;
    const tick = () => {
      const el = document.getElementById(id);
      if (el) { raf = requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' })); return; }
      if (tries++ < 20) timer = window.setTimeout(tick, 100);
    };
    tick();
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
    /* eslint-disable-next-line */
  }, [id, ...deps]);
}

/**
 * A linkable heading. `base` is the route of the page it lives on
 * ("/datenschutz"), `id` the anchor (defaults to the slug of the text).
 */
export function AnchorH({ base, id, level = 3, className, children, text }: {
  base: string; id?: string; level?: 2 | 3; className?: string; children: ReactNode; text?: string;
}) {
  const anchor = id || slugify(text ?? (typeof children === 'string' ? children : ''));
  const H = (level === 2 ? 'h2' : 'h3') as 'h2' | 'h3';
  return (
    <H id={anchor} className={'anchored' + (className ? ' ' + className : '')}>
      {children}
      <a className="anchor-link" href={`#${base}/${anchor}`} aria-label={`Link: ${text ?? anchor}`}
        onClick={e => { e.preventDefault(); navigate(`${base}/${anchor}`); }}>#</a>
    </H>
  );
}
