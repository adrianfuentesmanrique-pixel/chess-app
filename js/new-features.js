// The "¡Nuevo!" carousel on Home (v263): one slide per new feature, each
// staying until the player has tried it. The slides turn by themselves on a
// timer, with a dot per slide and an arrow on each side (Home.drawNew in
// js/app.js).
//
// For the next feature: add an entry at the END of NEW_FEATURES (its i18n keys
// and icon), say how it opens in Home.openNew (js/app.js), and call
// markTried(id) where the feature is first really used — or set triedOnOpen
// when opening it is already trying it (something to look at).
//
// kv 'featuresTried' (synced): ids tried. `doneKey`: a feature used before the
// carousel existed counts as tried when that key holds something truthy.
import * as db from './db.js';

export const TRIED_KEY = 'featuresTried';
export const SLIDE_MS = 6000;   // how long each slide stays before the next

export const NEW_FEATURES = [
  // Survival (v259). Tried = a run started (Survival.start).
  { id: 'survival', icon: '🛡️', title: 'new_survival_title', text: 'new_survival_text', btn: 'new_survival_btn', doneKey: 'survivalBest' },
  // The activity history in Profile (v259/v260): looking at it is trying it.
  { id: 'activity', icon: '📈', title: 'new_activity_title', text: 'new_activity_text', btn: 'new_activity_btn', triedOnOpen: true },
];

// Pure: the features still to invite to, oldest first. `tried` is the list of
// ids, `done` maps a doneKey to its stored value.
export function pickNew(features, tried, done = {}) {
  return features.filter(f => !tried.includes(f.id) && !(f.doneKey && done[f.doneKey]));
}

export async function listNew() {
  const tried = await db.kvGet(TRIED_KEY, []);
  const done = {};
  for (const f of NEW_FEATURES) if (f.doneKey) done[f.doneKey] = await db.kvGet(f.doneKey, null);
  return pickNew(NEW_FEATURES, Array.isArray(tried) ? tried : [], done);
}

export async function markTried(id) {
  const tried = await db.kvGet(TRIED_KEY, []);
  const list = Array.isArray(tried) ? tried : [];
  if (list.includes(id)) return;
  await db.kvSet(TRIED_KEY, [...list, id]);
}
