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
  const task = list.find(x => x.kind === kind && x.done < x.n && (!x.theme || themes.includes(x.theme)));
  if (!task) return null;
  task.done++;
  return task.done >= task.n ? task : null;
}

export const isDone = task => task.done >= task.n;
export function progress(plan) {
  const all = Object.values(plan?.tasks || {}).flat();
  return { done: all.filter(isDone).length, total: all.length };
}
