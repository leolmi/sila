import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGUAGES } from '../resources/js/i18n.js';

const params = (s) => (s.match(/\{\w+\}/g) || []).sort();

test('italiano e inglese hanno le stesse chiavi e gli stessi parametri', () => {
  assert.deepEqual(Object.keys(LANGUAGES.it).sort(), Object.keys(LANGUAGES.en).sort());
  for (const key in LANGUAGES.it) assert.deepEqual(params(LANGUAGES.it[key]), params(LANGUAGES.en[key]), key);
});

test('le chiavi usate da pagina e codice esistono', () => {
  const read = (f) => readFileSync(new URL(`../resources/${f}`, import.meta.url), 'utf8');
  const used = [...read('index.html').matchAll(/data-i18n(?:-title)?="(\w+)"/g),
    ...['js/main.js', 'js/scanner.js', 'js/updater.js'].flatMap((f) => [...read(f).matchAll(/\b(?:t|setStatus)\('(\w+)'/g)])];
  for (const [, key] of used) assert.ok(LANGUAGES.it[key], key);
});
