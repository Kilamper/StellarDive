import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { dictionaries, t } from '../client/src/i18n.js';
import { PLANETS, COMET } from '../client/src/planets_data.js';

test('ES y EN tienen exactamente las mismas claves', () => {
  const es = Object.keys(dictionaries.es).sort();
  const en = Object.keys(dictionaries.en).sort();
  assert.deepStrictEqual(en, es);
});

test('ningún texto está vacío y las variables coinciden entre idiomas', () => {
  const vars = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of Object.keys(dictionaries.es)) {
    assert.ok(dictionaries.es[k].length > 0 && dictionaries.en[k].length > 0, k);
    assert.strictEqual(vars(dictionaries.es[k]), vars(dictionaries.en[k]), `variables de ${k}`);
  }
});

test('cada cuerpo tiene nombre y curiosidad traducidos', () => {
  const ids = ['sun', ...PLANETS.map((p) => p.id), COMET.id];
  for (const id of ids) {
    assert.ok(dictionaries.es[`body.${id}`] && dictionaries.es[`fact.${id}`], id);
    assert.ok(dictionaries.en[`body.${id}`] && dictionaries.en[`fact.${id}`], id);
  }
  for (const m of PLANETS.flatMap((p) => p.moons ?? [])) {
    for (const l of ['es', 'en']) assert.ok(dictionaries[l][`body.${m.id}`] && dictionaries[l][`fact.${m.id}`], `${l}:${m.id}`);
  }
});

test('t() sustituye variables y devuelve la clave si no existe', () => {
  assert.match(t('inter.created', { n: 7 }), /7/);
  assert.strictEqual(t('no.existe'), 'no.existe');
});

test('todas las claves data-i18n del HTML existen', () => {
  const html = fs.readFileSync(new URL('../client/index.html', import.meta.url), 'utf8');
  for (const [, key] of html.matchAll(/data-i18n(?:-aria|-title)?="([^"]+)"/g)) assert.ok(dictionaries.es[key], key);
});
