// "Plan de entrenamiento semanal" (v289, Adrian's premium list item 5): a plan
// of my own, unlike the daily missions (the same for everyone). I choose a
// goal, the days and the minutes; the week is shared out by my weak points —
// the lowest of my four ratings, the puzzle theme I do worst, the spaced
// review, the weak spots of "Mi árbol". Tasks tick themselves (note()). A new
// plan each Monday, a little lighter when last week's was left half done.
// Pure: the numbers in, the plan out. The screen: js/week-plan-ui.js.

export const GOALS = ['elo', 'tournament', 'tactics', 'endgames', 'repertoire'];
export const MINUTES = [10, 20, 30, 45, 60];
// Minutes each task takes, and how much it asks for.
export const TASK = {
  review: { min: 5, n: 5 },
  puzzles: { min: 10, n: 10 },
  endgame: { min: 10, n: 3 },
  blind: { min: 5, n: 5 },
  opening: { min: 10, n: 1 },
  tree: { min: 5, n: 1 },
  play: { min: 15, n: 1 },
};
const MIX = {
  elo: { puzzles: 3, endgame: 2, opening: 2, blind: 1, play: 1, tree: 1 },
  tournament: { play: 3, tree: 3, puzzles: 2, opening: 1, endgame: 1 },
  tactics: { puzzles: 5, blind: 2, play: 1, endgame: 1 },
  endgames: { endgame: 5, puzzles: 2, play: 1 },
  repertoire: { tree: 4, opening: 4, puzzles: 1 },
};
// Rating domain → the task that trains it. ('endgame' is a storage key: never renamed.)
const DOMAIN_TASK = { puzzle: 'puzzles', opening: 'opening', endgame: 'endgame', blindfold: 'blind' };

const pad = n => String(n).padStart(2, '0');
const dayStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
// The Monday of the week of `day` ('YYYY-MM-DD').
export function weekStart(day) {
  const d = parse(day);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayStr(d);
}
// 0 = Monday … 6 = Sunday.
export const dayIndex = day => (parse(day).getDay() + 6) % 7;

// The lowest of the ratings given: {domain, elo} or null.
export function lowestDomain(elos) {
  const list = Object.entries(elos || {}).filter(([, v]) => Number.isFinite(v));
  if (!list.length) return null;
  const [domain, elo] = list.sort((a, b) => a[1] - b[1])[0];
  return { domain, elo: Math.round(elo) };
}

// settings {goal, days:[0..6], minutes}; facts {elos, weakTheme, reviewDue,
// treeWeak:{san,l,n}|null, lastRatio (0–1, last week's share done) | null}.
export function buildPlan(settings, facts, monday) {
  const { goal = 'elo', days = [], minutes = 20 } = settings;
  const low = lowestDomain(facts.elos);
  const weights = { ...MIX[goal] || MIX.elo };
  if (goal === 'elo' && low) weights[DOMAIN_TASK[low.domain]] = (weights[DOMAIN_TASK[low.domain]] || 0) + 3;
  // Lighter after a week left half done.
  const budget = facts.lastRatio != null && facts.lastRatio < 0.5 ? Math.max(10, Math.round(minutes * 0.75)) : minutes;
  const why = kind => {
    if (kind === 'puzzles' && facts.weakTheme && goal !== 'endgames') return { k: 'weak_theme' };
    if (low && DOMAIN_TASK[low.domain] === kind) return { k: 'lowest', domain: low.domain, elo: low.elo };
    if (kind === 'tree' && facts.treeWeak) return { k: 'tree_weak', ...facts.treeWeak };
    return { k: 'goal', goal };
  };
  // Each day takes the kinds that fit in the minutes, the one with the most
  // weight left first: weight ÷ (1 + times already given this week). So a
  // kind of weight 5 comes about five times as often as one of weight 1.
  const tasks = {};
  const given = {};
  const sorted = [...days].sort();
  for (const d of sorted) {
    const list = [];
    let used = 0;
    // With ten minutes the review comes every other day, or it would leave
    // room only for the shortest tasks.
    if (facts.reviewDue > 0 && (budget > 10 || sorted.indexOf(d) % 2 === 0)) { list.push({ kind: 'review', n: Math.min(TASK.review.n, facts.reviewDue), min: TASK.review.min, why: { k: 'review' } }); used += TASK.review.min; }
    while (list.length < 4 && used < budget) {
      const fits = Object.keys(weights).filter(k => weights[k] > 0 && !list.some(x => x.kind === k) && used + TASK[k].min <= budget);
      if (!fits.length) break;
      const kind = fits.sort((x, y) => weights[y] / (1 + (given[y] || 0)) - weights[x] / (1 + (given[x] || 0)))[0];
      given[kind] = (given[kind] || 0) + 1;
      const task = { kind, n: TASK[kind].n, min: TASK[kind].min, why: why(kind) };
      if (kind === 'puzzles' && facts.weakTheme && goal !== 'endgames') task.theme = facts.weakTheme;
      list.push(task);
      used += task.min;
    }
    tasks[d] = list.map((x, i) => ({ id: `${d}-${i}`, done: 0, ...x }));
  }
  return { week: monday, goal, days: [...days].sort(), minutes, tasks };
}

// Something was done today (day index `d`): the first open task of that kind
// moves on. A puzzle task with a theme counts only puzzles of that theme.
// → the task that was finished by it, or null. Changes `plan`.
export function note(plan, d, kind, { themes = [] } = {}) {
  const list = plan?.tasks?.[d];
  if (!list) return null;
  // A block of "Mi horario" counts time, not tries (addMinutes).
  const task = list.find(x => !x.custom && x.kind === kind && x.done < x.n && (!x.theme || themes.includes(x.theme)));
  if (!task) return null;
  task.done++;
  return task.done >= task.n ? task : null;
}

export const isDone = task => task.done >= task.n;
export function progress(plan) {
  const all = Object.values(plan?.tasks || {}).flat();
  return { done: all.filter(isDone).length, total: all.length };
}

// ── "Mi horario" (v295, Adrian): the player's own week ──────────────────────
// settings.mode 'custom': settings.schedule {0..6: [block]}, the same every
// week until changed. A block {id, kind, min, start 'HH:MM'|null, theme?,
// book? {id, title}, line? {o, l, name}, note?}. In the week's plan a block is
// a task with custom: true, n = its minutes and done = the minutes studied:
// the app counts the time spent on the block's kind (addMinutes), or the
// player ticks it by hand (done = n). isDone/progress work unchanged.
export const TOPICS = [
  { kind: 'puzzles', ic: '🧩', c: '#4a7dff' }, { kind: 'endgame', ic: '♔', c: '#1fa774' },
  { kind: 'opening', ic: '📖', c: '#d9a43b' }, { kind: 'tree', ic: '🌳', c: '#c08a1c' },
  { kind: 'book', ic: '📚', c: '#8b5cf6' }, { kind: 'review', ic: '🔁', c: '#f07b2a' },
  { kind: 'blind', ic: '🙈', c: '#64748b' }, { kind: 'calc', ic: '✉️', c: '#0ea5e9' },
  { kind: 'play', ic: '♟️', c: '#0ea5a4' }, { kind: 'games', ic: '📊', c: '#e04848' },
  { kind: 'classic', ic: '🎯', c: '#db2777' }, { kind: 'other', ic: '✏️', c: '#94a3b8' },
];
export const topicOf = kind => TOPICS.find(x => x.kind === kind) || TOPICS[TOPICS.length - 1];
export const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];

const toMin = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const toHHMM = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
// '14:00', '16:00' → 120 (past midnight counts on: 23:00 → 01:00 is 120).
export const minutesBetween = (a, b) => { const d = toMin(b) - toMin(a); return d > 0 ? d : d + 1440; };
export const endOf = (start, min) => toHHMM(toMin(start) + min);
// 45 → "45 min", 60 → "1 h", 90 → "1 h 30", 600 → "10 h".
export function fmtDur(min) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${pad(r)}` : `${h} h`;
}
// A day's blocks: those with an hour first, by hour; then the others, as added.
export function sortBlocks(list) {
  return [...list].sort((a, b) => (a.start ? toMin(a.start) : 1e5) - (b.start ? toMin(b.start) : 1e5));
}
export const dayMinutes = list => (list || []).reduce((a, x) => a + x.min, 0);

export function buildCustomPlan(schedule, monday) {
  const tasks = {}, days = [];
  for (let d = 0; d < 7; d++) {
    const list = schedule?.[d];
    if (!list?.length) continue;
    days.push(d);
    tasks[d] = sortBlocks(list).map((b, i) => ({ ...b, id: `${d}-${i}-${b.id}`, block: b.id, custom: true, n: b.min, done: 0 }));
  }
  return { week: monday, mode: 'custom', days, tasks };
}

// Kael's plan → a schedule to change ("Personalizar"): each task a block of its minutes.
export function scheduleFromPlan(plan) {
  const out = {};
  for (const [d, list] of Object.entries(plan?.tasks || {})) {
    out[d] = list.map((x, i) => ({ id: `k${d}${i}`, kind: x.kind, min: x.min, start: null, ...(x.theme ? { theme: x.theme } : {}) }));
  }
  return out;
}

// Minutes studied today on `kind`: they fill today's open blocks of that kind,
// in order. → the block finished by them, or null. Changes `plan`.
export function addMinutes(plan, d, kind, min) {
  const list = plan?.tasks?.[d];
  if (!list) return null;
  let left = min, finished = null;
  for (const x of list) {
    if (!x.custom || x.kind !== kind || x.done >= x.n || left <= 0) continue;
    const take = Math.min(left, x.n - x.done);
    x.done += take; left -= take;
    if (x.done >= x.n) finished = x;
  }
  return finished;
}

// Hours of the week: {doneMin, totalMin} (a block's minutes studied, at most its own).
export function hours(plan) {
  const all = Object.values(plan?.tasks || {}).flat();
  return { doneMin: all.reduce((a, x) => a + Math.min(x.done, x.n) * (x.custom ? 1 : x.min / x.n), 0), totalMin: all.reduce((a, x) => a + x.min, 0) };
}

// The block on now (its hour has come and not gone), else the next one today.
export function nowOrNext(list, hhmm) {
  const t = toMin(hhmm);
  const open = sortBlocks(list || []).filter(x => !isDone(x));
  const now = open.find(x => x.start && toMin(x.start) <= t && t < toMin(x.start) + x.min);
  if (now) return { block: now, now: true };
  const next = open.find(x => x.start && toMin(x.start) > t) || open.find(x => !x.start);
  return next ? { block: next, now: false } : null;
}

// ── A teacher's schedule (v296) ─────────────────────────────────────────────
// schedules/{teacher}_{student} in Firestore (js/firebase.js). The rules only
// bound the days and the number of blocks, so every block read from there is
// cleaned here: unknown fields dropped, bad ones out. A book is a title only
// (the teacher's books are not on the student's phone).
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
export function cleanBlock(b) {
  if (!b || typeof b !== 'object' || !TOPICS.some(x => x.kind === b.kind)) return null;
  const min = Math.round(+b.min);
  if (!Number.isFinite(min) || min < 5 || min > 960) return null;
  const out = { id: /^[A-Za-z0-9]{1,20}$/.test(b.id) ? b.id : Math.random().toString(36).slice(2, 9), kind: b.kind, min, start: HHMM.test(b.start) ? b.start : null };
  const theme = str(b.theme, 40); if (theme && b.kind === 'puzzles') out.theme = theme;
  if (b.kind === 'opening' && b.line && Number.isInteger(b.line.o) && Number.isInteger(b.line.l) && str(b.line.name, 120)) out.line = { o: b.line.o, l: b.line.l, name: str(b.line.name, 120) };
  const book = str(b.book?.title, 80); if (book && b.kind === 'book') out.book = { title: book };
  const note = str(b.note, 60); if (note) out.note = note;
  return out;
}
export function cleanSchedule(blocks) {
  const out = {};
  for (let d = 0; d < 7; d++) {
    const list = Array.isArray(blocks?.[d]) ? blocks[d].slice(0, 12).map(cleanBlock).filter(Boolean) : [];
    if (list.length) out[d] = list;
  }
  return out;
}
// What the teacher sees of a week: minutes done and planned, per day and per
// block ('day|blockId' → minutes). Whole minutes.
export function weekEntry(plan) {
  const e = { done: 0, total: 0, days: [0, 0, 0, 0, 0, 0, 0], tot: [0, 0, 0, 0, 0, 0, 0], m: {} };
  for (const [d, list] of Object.entries(plan?.tasks || {})) {
    for (const x of list) {
      const got = Math.round(Math.min(x.done, x.n));
      e.days[d] += got; e.tot[d] += x.min;
      if (got > 0) e.m[`${d}|${x.block}`] = got;
    }
  }
  e.done = e.days.reduce((a, b) => a + b, 0); e.total = e.tot.reduce((a, b) => a + b, 0);
  return e;
}
// The progress map, this week's entry put in, the 6 newest weeks kept.
export function mergeProgress(progress, monday, entry) {
  const all = { ...(progress || {}), [monday]: entry };
  return Object.fromEntries(Object.keys(all).sort().slice(-6).map(k => [k, all[k]]));
}
const pctOf = e => (e?.total ? Math.round(e.done / e.total * 100) : 0);
export { pctOf };
