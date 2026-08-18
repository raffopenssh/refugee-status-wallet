import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const proxy = { '/api': { target: 'http://127.0.0.1:8787', xfwd: true } }

// --- Response headers --------------------------------------------------------
//
// The frontend is a static bundle, so nothing in src/ can set a header: they are
// set here (dev server and `vite preview`, which is how the build is served in
// this deployment) and, for the case where dist/ ends up on a dumb static host,
// repeated as a <meta http-equiv> inside the built index.html (cspMeta below).
//
// Referrer-Policy: no-referrer, not the browser default. Credentials now travel
// in the URL *fragment* (src/link.ts), which is never sent as a referrer -- but
// links and printed stickers made before that still carry ?rejoin=/?share=, and
// the default policy would put that whole URL in the Referer header of every
// same-origin request and the bare origin on every outbound click. Our users
// include people whose browsing is watched; "came from refugeestatus.eu" is
// itself a disclosure, so no request this app causes carries a referrer at all.
//
// The CSP is worth having here because the app holds a case token in
// localStorage and decrypted documents in memory: one injected script is the
// whole threat model. It can be strict because the app loads nothing from
// anywhere else -- no fonts, no CDN, no analytics, no iframes, no external
// images. Notes:
//   style-src 'unsafe-inline'  React style={{...}} attributes are inline styles.
//                              Removing it means moving every dynamic width/
//                              colour into CSS custom properties; worth doing,
//                              not worth pretending is done.
//   img-src data: blob:        the QR card is drawn on a canvas and the saved
//                              recovery poster is a blob; document previews and
//                              camera frames are blobs too.
//   connect-src 'self'         the app talks to nothing but its own /api.
//   frame-ancestors 'none'     nobody frames a page that shows a case.
//   form-action 'none'         there is no form submission anywhere; a POST to
//                              another origin would be an exfiltration route.
const csp = (dev: boolean) => [
  "default-src 'self'",
  // dev: Vite injects the react-refresh preamble inline and evals modules.
  dev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  // dev: HMR is a websocket to this same host.
  dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ')

const headers = (dev: boolean) => ({
  'Content-Security-Policy': csp(dev),
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  // Camera and location are used *on the device* (QR scanning, working out which
  // facility you are at). Everything else is switched off, so a compromised
  // dependency cannot quietly ask for a sensor.
  'Permissions-Policy':
    'geolocation=(self), camera=(self), microphone=(), payment=(), usb=(), interest-cohort=()',
})

// Same policy baked into the built HTML, so the guarantee survives being served
// by something that ignores our header config. A meta CSP cannot express
// frame-ancestors (ignored there), which is why the header above still matters.
const cspMeta = () => ({
  name: 'csp-meta',
  apply: 'build' as const,
  transformIndexHtml(html: string) {
    const policy = csp(false)
      .split('; ')
      .filter(d => !d.startsWith('frame-ancestors'))
      .join('; ')
    return html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
    )
  },
})

export default defineConfig({
  plugins: [react(), cspMeta()],
  server: {
    host: '0.0.0.0',
    port: 8000,
    allowedHosts: ['refugeestatus.exe.xyz'],
    // xfwd: pass the real client IP through, so the API's per-IP
    // registration rate limit doesn't treat everyone as 127.0.0.1
    proxy,
    headers: headers(true),
  },
  // production: `npm run build && npm run preview` serves dist/ with the same proxy
  preview: {
    host: '0.0.0.0',
    port: 8000,
    allowedHosts: ['refugeestatus.exe.xyz'],
    proxy,
    headers: headers(false),
  },
})
