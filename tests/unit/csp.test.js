// v433: the Content Security Policy in index.html must name every inline
// <script> by its current fingerprint, or the browser refuses to run it (the
// splash, the crash guard and Sentry would silently stop working).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INDEX, META_RE, policy, inlineScripts } from '../../tools/csp-hash.mjs';

const html = fs.readFileSync(INDEX, 'utf8');

test('index.html carries the CSP meta before its first script', () => {
  const meta = html.search(META_RE), script = html.indexOf('<script');
  assert.ok(meta > 0, 'no CSP <meta>');
  assert.ok(meta < script, 'the CSP <meta> must come before the first <script>');
});

test('the CSP fingerprints match the inline scripts (else run: node tools/csp-hash.mjs)', () => {
  assert.equal(html.match(META_RE)[1], policy(html));
  assert.ok(inlineScripts(html).length >= 5);
});

test('no inline event-handler attributes (the policy blocks onerror="" and the like)', () => {
  const attr = /<[a-z][^>]*\son[a-z]+\s*=\s*["']/i;
  const strip = s => s.replace(/<script(\s[^>]*)?>[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!attr.test(strip(html)), 'index.html has an on…="" attribute');
  const dir = path.join(path.dirname(INDEX), 'js');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/<[a-z][^<>`]*\son(error|load|click|input|change|submit|mouse\w+|key\w+|focus|blur|touch\w+|pointer\w+)\s*=\s*\\?["']/i.test(src), `${f} builds HTML with an on…="" attribute`);
    assert.ok(!/setAttribute\(\s*['"]on[a-z]+['"]/.test(src), `${f} sets an on… attribute`);
  }
});
