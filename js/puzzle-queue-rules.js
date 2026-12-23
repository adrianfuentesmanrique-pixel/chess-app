// v432 (Adrian, 2026-12-23: "every day I solve 2-3 puzzles that are the same
// as the day before"). Every puzzle served goes to the back of a queue: a
// puzzle never played comes first; once every puzzle near the player's level
// has been played, the one played longest ago comes next. Pure rules, no
// storage: js/puzzle-queue.js keeps `seen` (id -> order number) on the device.

// The one to play from `list`: a never-played one at random, or else the one
// played longest ago. `seen` maps id -> order number (higher = more recent).
export function pickQueued(list, seen, rnd = Math.random) {
  if (!list.length) return null;
  const fresh = list.filter(p => !seen[p.id]);
  if (fresh.length) return fresh[Math.floor(rnd() * fresh.length)];
  let best = list[0];
  for (const p of list) if (seen[p.id] < seen[best.id]) best = p;
  return best;
}

// Near `target`: the window starts at ±w0 and doubles up to ±wMax while it
// has no never-played puzzle in it. If none is found that far, the queue's
// oldest is taken from the narrowest window that has at least `min` puzzles,
// so the level stays right.
export function pickNear(list, target, seen, { w0 = 100, wMax = 400, min = 1, rnd = Math.random } = {}) {
  if (!list.length) return null;
  const near = w => list.filter(p => Math.abs(p.rating - target) <= w);
  for (let w = w0; w <= wMax; w *= 2) {
    const win = near(w);
    if (win.length >= min && win.some(p => !seen[p.id])) return pickQueued(win, seen, rnd);
  }
  for (let w = w0; w <= 3200; w *= 2) {
    const win = near(w);
    if (win.length >= min) return pickQueued(win, seen, rnd);
  }
  return pickQueued(list, seen, rnd);
}

// Records `id` as just played; past `cap` entries the oldest are forgotten
// (they then count as never played, which is right: played long ago).
export function markSeen(seen, id, cap = 30000) {
  let top = seen['#'] || 0;
  seen['#'] = ++top;
  seen[id] = top;
  const n = Object.keys(seen).length - 1;
  if (n > cap) {
    const ids = Object.keys(seen).filter(k => k !== '#').sort((a, b) => seen[a] - seen[b]);
    for (const k of ids.slice(0, n - cap)) delete seen[k];
  }
  return seen;
}
