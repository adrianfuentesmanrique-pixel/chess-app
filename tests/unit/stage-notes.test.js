// v351: Kael's notes for "Your path" (js/stage-notes.js) point at real levels
// and real moves, in both languages, and never at a move past the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGE_SECTIONS } from '../../js/stages-data.js';
import { LEARNING_CATEGORIES } from '../../js/learning-data.js';
import { STAGE_NOTES, LESSON_NOTES } from '../../js/stage-notes.js';

const stages = new Map(STAGE_SECTIONS.flatMap(s => s.stages).map(s => [s.id, s]));
const lessons = new Map(LEARNING_CATEGORIES.flatMap(c => c.lessons).map(l => [l.id, l]));
const both = (n, where) => {
  assert.ok(Array.isArray(n) && n.length === 2, `${where}: [es, en]`);
  assert.ok(n[0].trim() && n[1].trim(), `${where}: a language is empty`);
};

test('stage notes sit on real levels and plies', () => {
  for (const [id, levels] of Object.entries(STAGE_NOTES)) {
    const st = stages.get(id);
    assert.ok(st, `no stage ${id}`);
    for (const [i, plies] of Object.entries(levels)) {
      const lv = st.levels[i];
      assert.ok(lv, `${id}/${i}: no such level`);
      // A line: notes for the first move and the reply (the last keeps `say`).
      // One move: a note only at ply 0, and only where there is no `say`.
      const max = lv.goal === 'line' ? lv.line.length - 1 : 1;
      assert.ok(plies.length <= max, `${id}/${i}: ${plies.length} notes for a line of ${max + 1}`);
      if (lv.goal !== 'line') assert.ok(!lv.say, `${id}/${i}: has a say already`);
      plies.forEach((n, p) => both(n, `${id}/${i}/${p}`));
    }
  }
});

test('every tactic line has a note for its first move and the reply', () => {
  for (const st of stages.values()) st.levels.forEach((lv, i) => {
    if (lv.goal !== 'line') return;
    assert.equal(STAGE_NOTES[st.id]?.[i]?.length, 2, `${st.id}/${i}`);
  });
});

test('lesson notes cover every player move of each walk-through', () => {
  for (const [id, notes] of Object.entries(LESSON_NOTES)) {
    const l = lessons.get(id);
    assert.ok(l?.demo, `no lesson with a demo: ${id}`);
    const want = l.demo.moves.map((_, i) => i).filter(i => i % 2 === 0).map(String);
    assert.deepEqual(Object.keys(notes), want, `${id}: one note per player move`);
    for (const [p, n] of Object.entries(notes)) both(n, `${id}/${p}`);
  }
  for (const l of lessons.values()) if (l.demo) assert.ok(LESSON_NOTES[l.id], `${l.id} has no notes`);
});
