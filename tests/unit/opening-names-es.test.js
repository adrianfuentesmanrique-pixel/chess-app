import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingNameEs } from '../../js/opening-names-es.js';

test('the usual words after an opening name are Spanish too (v292)', () => {
  assert.equal(openingNameEs("Queen's Gambit Declined, Classical"), 'Gambito de dama rehusado, variante clásica');
  assert.equal(openingNameEs('Ruy Lopez, Closed'), openingNameEs('Ruy Lopez') + ', variante cerrada');
  assert.equal(openingNameEs('French Defense: Exchange Variation'), 'Defensa Francesa: variante del cambio');
  assert.equal(openingNameEs('French Defense: Winawer Variation'), 'Defensa Francesa: variante Winawer');
  assert.equal(openingNameEs('London System, with Bd3'), openingNameEs('London System') + ', con Ad3');
  assert.equal(openingNameEs('Sicilian Defense: Najdorf Variation, Main Line'), 'Defensa Siciliana: variante Najdorf, línea principal');
  assert.equal(openingNameEs('Sicilian Defense'), 'Defensa Siciliana');
  assert.equal(openingNameEs('Some Unknown Opening, Classical'), 'Some Unknown Opening, Classical');
});
