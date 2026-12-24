// v433: the Content Security Policy in index.html lets a page script run only
// when it comes from our own site, from the few outside services the app needs
// (Sentry, Google sign-in, reCAPTCHA for App Check), or when it is one of the
// inline <script> blocks in index.html, named by its SHA-256 fingerprint.
//
// Change one character of an inline <script> and its fingerprint changes: the
// browser would then refuse to run it. So after ANY edit to an inline script in
// index.html run
//   node tools/csp-hash.mjs
// which writes the new fingerprints into the policy. tests/unit/csp.test.js
// fails (npm.cmd run test:tree) when they are out of date.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

// Everything except the fingerprints, which are added at the end of script-src.
export const SCRIPT_SOURCES = [
  "'self'",
  "'wasm-unsafe-eval'",                 // the chess engine and the PDF reader are WebAssembly
  'https://js.sentry-cdn.com',          // the crash reports' loader (index.html, real site only)
  'https://browser.sentry-cdn.com',     // ...and the Sentry library it fetches
  'https://apis.google.com',            // Google sign-in (Firebase Auth's popup helper)
  'https://www.google.com/recaptcha/',  // App Check
  'https://www.gstatic.com/recaptcha/',
];

// GitHub stores and serves index.html with LF line ends (core.autocrlf), and
// the browser fingerprints the bytes it is served: so do we, whatever this
// computer's copy of the file uses.
export function inlineScripts(html) {
  html = html.replace(/\r\n/g, '\n');
  const out = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    if (/\ssrc\s*=/.test(m[1] || '')) continue;
    out.push(m[2]);
  }
  return out;
}

export const hashOf = text => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;

export function policy(html) {
  const hashes = inlineScripts(html).map(hashOf);
  return `script-src ${[...SCRIPT_SOURCES, ...hashes].join(' ')}; object-src 'none'; base-uri 'self'`;
}

export const META_RE = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = fs.readFileSync(INDEX, 'utf8');
  if (!META_RE.test(html)) { console.error('No CSP <meta> in index.html'); process.exit(1); }
  const next = html.replace(META_RE, `<meta http-equiv="Content-Security-Policy" content="${policy(html)}">`);
  if (next === html) console.log('CSP already up to date');
  else { fs.writeFileSync(INDEX, next); console.log('CSP updated:', inlineScripts(html).length, 'inline scripts'); }
}
