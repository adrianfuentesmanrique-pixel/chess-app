// The "¡Nuevo!" carousel on Home (v263, redesigned v264): our news — new
// features and updates — one card each, turning by themselves on a timer, with
// a dot per card and an arrow on each side (Home.drawNew in js/app.js).
//
// A card stays until WE take it out of NEWS (Adrian, 2026-11-29): trying the
// feature does not remove it.
//
// To add one: an entry in NEWS (newest first), its picture at
// icons/news/<id>.webp (1200x600, drawn as a scene in tools/news-art/art.html
// from the app's own pieces and icons, no words — v269; also in sw.js ASSETS),
// its i18n keys news_<id>_title / _text / _btn, and how it opens in
// Home.openNew. `tag`: the label's i18n key (an update uses news_tag_update
// with hue 'purple'). `hue`: the label's colour. `teacherOnly`: shown only to
// a teacher. `sample`: the picture uses example names, and says so.
// The "Un ELO más justo" update card (v262) was taken out in v265 (Adrian).
// v291: the cards of the premium list (v284–v290) added, newest first.
export const SLIDE_MS = 6000;   // how long each card stays before the next

export const NEWS = [
  // v290: guess the move in classic games.
  { id: 'guess', tag: 'news_tag_puzzles', hue: 'blue' },
  // v289: the weekly training plan.
  { id: 'plan', tag: 'news_tag_training', hue: 'green' },
  // v288: My tree in Openings.
  { id: 'tree', tag: 'news_tag_openings', hue: 'gold' },
  // v287: the games report, also for a tournament in a base.
  { id: 'report', tag: 'news_tag_profile', hue: 'gold' },
  // v286: Kael explains a move in Analysis.
  { id: 'explain', tag: 'news_tag_analysis', hue: 'blue' },
  // v284: spaced review (the v248 "learn from your mistakes" card, upgraded).
  { id: 'spaced', tag: 'news_tag_update', hue: 'purple' },
  // v285: silence mode.
  { id: 'silence', tag: 'news_tag_update', hue: 'purple' },
  // v273: teachers' own problems as homework.
  { id: 'myproblems', tag: 'news_tag_teachers', hue: 'green', teacherOnly: true },
  // v259: Survival.
  { id: 'survival', tag: 'news_tag_puzzles', hue: 'blue' },
  // v259/v260: the activity history in Profile.
  { id: 'activity', tag: 'news_tag_profile', hue: 'gold' },
  // v258: two streak restores a month.
  { id: 'restore', tag: 'news_tag_streak', hue: 'orange' },
  // v253-v256: the Wall of Flames and the icons won with the streak and the missions.
  { id: 'wall', tag: 'news_tag_streak', hue: 'orange' },
  // v248's "learn from your mistakes" card became 'spaced' in v291.
  // v243-v245: class groups for teachers.
  { id: 'teachers', tag: 'news_tag_teachers', hue: 'green', teacherOnly: true },
];

// Pure: the cards this player sees, in order.
export function pickNews(news, { teacher = false } = {}) {
  return news.filter(n => !n.teacherOnly || teacher);
}
