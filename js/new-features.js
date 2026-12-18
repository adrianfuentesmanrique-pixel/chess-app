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
  // The running season (only while it runs; its banner is the picture and the
  // text counts the days left). v307: the only place Home shows the season,
  // since its separate card went (Adrian's Home option "B").
  { id: 'season_invierno', season: 'invierno', img: 'banners/invierno.webp', tag: 'news_tag_season', hue: 'blue' },
  // v394: the new trophies and banners (v391-v392) and the Endgame Rush review.
  { id: 'rewards', tag: 'news_tag_new', hue: 'gold' },
  // v385: Scan, the gold camera top-left (a board, a diagram or a screenshot).
  { id: 'scan', tag: 'news_tag_new', hue: 'gold' },
  // v382: Mini-games in the Play tab (star hunt, memory, 960...).
  { id: 'minigames', tag: 'news_tag_new', hue: 'gold' },
  // v375: Endgame Rush, our endgames against the clock.
  { id: 'egrush', tag: 'news_tag_new', hue: 'gold' },
  // 2026-12-08: Torneos is live (the Worker answers).
  { id: 'torneos', tag: 'news_tag_new', hue: 'blue' },
  { id: 'challenges', tag: 'news_tag_new', hue: 'gold' },
  // v290: guess the move in classic games.
  { id: 'guess', tag: 'news_tag_puzzles', hue: 'blue' },
  // v289: the weekly training plan.
  { id: 'plan', tag: 'news_tag_training', hue: 'green' },
  // v288: My tree in Openings.
  { id: 'tree', tag: 'news_tag_openings', hue: 'gold' },
  // v287: the games report, also for a tournament in a base.
  { id: 'report', tag: 'news_tag_profile', hue: 'gold' },
  // v373 (Adrian, 2026-12-16): the 4 oldest (explain, spaced, silence,
  // myproblems) taken out too, same way.
  // v293 (Adrian, 2026-12-02): only this month's 7 cards; the older ones
  // (survival, activity, restore, wall, teachers) were taken out. Their
  // pictures stay in icons/news/ and Home.openNew still knows them, so one
  // can come back with a single line here (and its webp in sw.js ASSETS).
];

// Pure: the cards this player sees, in order.
// `season` is the season running today (or null): a season's card shows only then.
export function pickNews(news, { teacher = false, season = null } = {}) {
  return news.filter(n => (!n.teacherOnly || teacher) && (!n.season || n.season === season));
}
