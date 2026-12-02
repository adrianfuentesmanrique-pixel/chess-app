// Spaced review (v284, Adrian's premium list item 1, after chessable/listudy):
// what you got wrong comes back after 1, 3, 7 and 21 days. A clean solve on
// the day moves an item one step on; a miss sends it back to the start; a
// clean solve at the last step means it is learned and it leaves the list.
//
// Pure: the lists live in kv (puzzleMistakes for puzzles, openingReview for
// opening lines, both this device only) and the callers save them.
// An item is any object with `step` (0-3) and `due` ('YYYY-MM-DD'); one
// without them (saved before v284) counts as due today, at step 0.

export const INTERVALS = [1, 3, 7, 21];

export function dayStr(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return dayStr(new Date(y, m - 1, d + n));
}

// Got it wrong (again): from the start, back tomorrow.
export function scheduleMiss(item, today) {
  return { ...item, step: 0, due: addDays(today, INTERVALS[0]) };
}

// Got it right. Only a review that was due moves the schedule — solving an
// item again the same afternoon does not jump it a week ahead. → the item
// with its next step, or null when it is learned.
export function scheduleSolve(item, today) {
  const step = Number.isInteger(item.step) ? item.step : 0;
  if (item.due && item.due > today) return item;
  if (step >= INTERVALS.length - 1) return null;
  return { ...item, step: step + 1, due: addDays(today, INTERVALS[step + 1]) };
}

export const isDue = (item, today) => !item.due || item.due <= today;

// Due today or earlier, the longest-waiting first.
export function dueItems(list, today) {
  return (list || []).filter(x => isDue(x, today)).sort((a, b) => (a.due || '').localeCompare(b.due || ''));
}

// The day the next review falls on, or null with nothing waiting.
export function nextDue(list) {
  const days = (list || []).map(x => x.due).filter(Boolean).sort();
  return days[0] || null;
}
