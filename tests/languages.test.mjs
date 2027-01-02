import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
const TRANSLATION = new Function(read('js/fr.js') + ';return TRANSLATION')();
const dir = new URL('../docs/js/app/', import.meta.url);
const app = readdirSync(dir)
  .map((f) => readFileSync(new URL(f, dir), 'utf8'))
  .join('\n');
// Reads a template `...` from i (just after the backtick): text with {0}, {1}... and end position
function template(s, i) {
  let k = '';
  let n = 0;
  for (;;) {
    if (s[i] == '\\') {
      k += s[i + 1] == 'n' ? '\n' : s[i + 1];
      i += 2;
    } else if (s[i] == '`') {
      return [k, i + 1];
    } else if (s.startsWith('${', i)) {
      k += `{${n++}}`;
      i += 2;
      for (let p = 1; p;) {
        const c = s[i++];
        if (c == '{') {
          p++;
        } else if (c == '}') {
          p--;
        } else if (c == '`') {
          i = template(s, i)[1];
        } else if (c == "'") {
          while (s[i] != "'") {
            i += s[i] == '\\' ? 2 : 1;
          }
          i++;
        }
      }
    } else {
      k += s[i++];
    }
  }
}
// Every English text of the code: tr('...'), tr`...` and the names of land covers and conditions
const keys = new Set(
  [
    ...app.matchAll(/\btr\(\s*'((?:[^'\\]|\\.)*)',?\s*\)/g),
    ...app.matchAll(/\btr\(\s*"((?:[^"\\]|\\.)*)",?\s*\)/g),
  ].map((m) => m[1].replace(/\\(.)/g, '$1')),
);
for (const m of app.matchAll(/\btr`/g)) {
  keys.add(template(app, m.index + 3)[0]);
}
for (const f of ['js/landcover.js', 'js/conditions.js']) {
  for (const m of read(f).matchAll(/\bname: (?:'([^']+)'|"([^"]+)")/g)) {
    keys.add(m[1] || m[2]);
  }
}
// examples in the comments of state.js
keys.delete('text');
keys.delete('text {0}');

test('each text of the code has a French translation, with the same values', (t) => {
  t.diagnostic(`${keys.size} texts`);
  assert.deepEqual(
    [...keys].filter((k) => !(k in TRANSLATION)),
    [],
  );
  const values = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
  assert.deepEqual(
    Object.entries(TRANSLATION).filter(([en, fr]) => values(en) != values(fr) || !fr),
    [],
  );
  assert.deepEqual(
    Object.keys(TRANSLATION).filter((k) => !keys.has(k)),
    [],
    'unused translations',
  );
});
for (const [frPage, enPage] of [
  ['index.html', 'en.html'],
  ['retours.html', 'feedback.html'],
])
  test(`${frPage} and ${enPage} have the same controls and the same structure`, () => {
    const fr = read(frPage);
    const en = read(enPage);
    const ids = (s) => [...s.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    const tags = (s) =>
      s
        .replace(/<script src="js\/fr\.js[^"]*"><\/script>\n/, '')
        .match(/<\/?[a-z0-9]+/g)
        .join(' ');
    assert.deepEqual(ids(en), ids(fr));
    assert.equal(new Set(ids(fr)).size, ids(fr).length, 'duplicate id');
    assert.equal(tags(en), tags(fr));
    for (const a of ['min', 'max', 'step', 'data-l', ...(frPage == 'index.html' ? ['value'] : ['name'])]) {
      const x = (s) => [...s.matchAll(new RegExp(`\\s${a}="([^"]*)"`, 'g'))].map((m) => m[1]);
      assert.deepEqual(x(en), x(fr), a);
    }
  });
test('all files of a page are called with the same version number, and exist', () => {
  for (const [page, count] of [
    ['index.html', 25],
    ['en.html', 24],
    ['retours.html', 2],
    ['feedback.html', 2],
  ]) {
    const L = [...read(page).matchAll(/(?:src|href)="((?:js|data)\/[^"]+|style\.css[^"]*)"/g)].map(
      (m) => m[1],
    );
    assert.equal(L.length, count, page);
    assert.equal(new Set(L.map((f) => f.split('?v=')[1])).size, 1, page + ' ' + L.join(', '));
    L.forEach((f) => read(f.split('?')[0]));
  }
});
