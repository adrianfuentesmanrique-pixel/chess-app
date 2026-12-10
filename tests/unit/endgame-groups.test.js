// v350: every study of a grouped category sits in exactly one of its groups,
// and no group names a study that is not there (js/endgame-groups.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDGAMES } from '../../js/endgames-data.js';
import { ENDGAME_GROUPS, orderedIds } from '../../js/endgame-groups.js';

test('each grouped category is covered once, with no strangers', () => {
  for (const [cat, groups] of Object.entries(ENDGAME_GROUPS)) {
    const want = ENDGAMES.filter(e => e.category === cat).map(e => e.id).sort();
    const got = groups.flatMap(g => g.ids);
    assert.equal(new Set(got).size, got.length, `${cat}: a study is in two groups`);
    assert.deepEqual([...got].sort(), want, `${cat}: groups do not match the category`);
    for (const g of groups) {
      assert.ok(g.title.es && g.title.en, `${cat}/${g.id}: both titles`);
      assert.ok(g.ids.length > 0, `${cat}/${g.id}: empty`);
    }
  }
});

test('orderedIds follows the groups, and the data order where there are none', () => {
  assert.deepEqual(orderedIds('rook', ENDGAMES).slice(0, 2), ['r13', 'r14']);
  assert.deepEqual(orderedIds('minor', ENDGAMES), ENDGAMES.filter(e => e.category === 'minor').map(e => e.id));
});
