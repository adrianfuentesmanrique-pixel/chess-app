// v432: the puzzle queue on this device (rules: js/puzzle-queue-rules.js).
// One queue for the Puzzles tab, Rush, Survival and Blindfold puzzles: a
// puzzle played in any of them goes to the back. Kept on the device only
// ('puzzleSeen', about 15 bytes a puzzle), never sent to the cloud.
import * as db from './db.js';
import { pickNear, pickQueued, markSeen } from './puzzle-queue-rules.js';

const KEY = 'puzzleSeen';
let seen = {};
let ready = null;
let timer = null;

export function loadQueue() {
  if (!ready) ready = db.kvGet(KEY, {}).then(v => {
    // Anything played before the load finished is kept on top of what was saved.
    const now = seen;
    seen = v && typeof v === 'object' ? v : {};
    for (const id of Object.keys(now).filter(k => k !== '#').sort((a, b) => now[a] - now[b])) markSeen(seen, id);
  }).catch(() => {});
  return ready;
}

// The puzzle to play near `target` (see pickNear for the options).
export function pickFromQueue(list, target, opts) {
  return pickNear(list, target, seen, opts);
}

// From a list already chosen for its level: never played first, else the oldest.
export function pickOldest(list) {
  return pickQueued(list, seen);
}

const save = () => { clearTimeout(timer); timer = null; db.kvSet(KEY, seen).catch(() => {}); };
// Closing the app right after a puzzle must not lose it.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden && timer) save(); });

// A puzzle was put on the board: to the back of the queue.
export function playedPuzzle(id) {
  if (!id) return;
  markSeen(seen, id);
  clearTimeout(timer);
  timer = setTimeout(save, 1500);
}
