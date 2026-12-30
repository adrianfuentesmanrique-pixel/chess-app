// Torneos (v303, Adrian 2026-12-05): the Cloudflare Worker behind the Torneos
// tab. The app asks ONLY this address (torneos.chesstrainingcenter.app); this
// Worker asks Lichess's public broadcast feed, so no player's phone ever
// contacts Lichess (Adrian's yes: the one exception to "no outside services",
// made on the server). Each answer is kept at Cloudflare's edge for a few
// seconds, so many phones watching the same round cost one Lichess request.
//
// THIS FILE IS THE SOURCE, live since 2026-12-08 as the Worker ctc-torneos.
// Editing it here changes nothing until it is deployed again:
//   cd tools/torneos; CLOUDFLARE_API_TOKEN=<token> npx wrangler deploy
// (wrangler.toml beside it; the token is an account "Edit Cloudflare Workers"
// token Adrian creates and deletes each time). tools/torneos/serve-local.mjs runs it on this computer
// for the browser tests.
//
// GET /events          the top (tier 4 and 5) events: live, upcoming, and those
//                      finished in the last 30 days
// GET /archive         the finished top events of the last 2 months, newest first
//                      (kept in the KV namespace ARCHIVE; older ones are dropped)
// GET /search?q=<text> v429: Lichess's broadcast search, every tier and year, best first
// GET /event/<id>      one event: info and rounds
// GET /round/<id>      one round's games, as PGN
// GET /players/<id>    the event's standings
// GET /player/<id>/<p> v444: one player of the event (<p> = FIDE id, else the name):
//                      the standings line and EVERY game, also those of the event's
//                      other parts ("Boards 31+"), each with its round's name and event
// GET /games/<id>      v443: every game of the event, all rounds, as one PGN
//                      (a player's page in the app: one request, not one a round)
const LICHESS = 'https://lichess.org';
const ID = /^[A-Za-z0-9]{8}$/;
const UA = 'ChessTrainingCenter-Torneos/1 (+https://chesstrainingcenter.app)';
// v427 (Adrian, 2026-12-22): tier 4 too. Lichess put the FIDE World Rapid &
// Blitz 2026 at 4 ("high"); 5 ("best") alone left the list empty.
const TOP_TIER = 4;
const PAST_DAYS = 30;    // a finished event stays in the main list this long
const ARCHIVE_DAYS = 60; // and in the archive this long (Adrian: 2 months is enough to go back)
const PAST_PAGES = 5;    // Lichess serves 5 pages of its finished list (~3 days each); page 6 is a 400
const SEED_PAGES = 10;   // the archive's first fill: pages of Lichess's search per year (tier-sorted). Cloudflare allows 50 upstream calls a request: 1 + parts + 5 + 2x10 stays under
const GROUP_MAX = 8;     // parts of one event (Rapid, Blitz, Women…) listed at most

const DAY = 86400;
const KEEP = { events: 120, event: 60, round: 15, players: 60, games: 60, player: 60, past: 3600, archive: 3600, search: 600 };   // seconds at the edge

function answer(body, type, keep, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'content-type': type,
      'cache-control': `public, max-age=${keep}`,
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
      'strict-transport-security': 'max-age=31536000',
      'referrer-policy': 'no-referrer',
    },
  });
}
const fail = (status, msg) => answer(JSON.stringify({ error: msg }), 'application/json', 5, status);

async function upstream(path, accept) {
  const r = await fetch(LICHESS + path, { headers: { 'user-agent': UA, accept } });
  if (!r.ok) throw Object.assign(new Error('upstream ' + r.status), { status: r.status === 404 ? 404 : 502 });
  return r;
}

// Only what the app draws, so a change in the feed's extra fields breaks nothing.
const slimTour = t => ({ id: t.id, name: t.name, info: t.info || {}, dates: t.dates || null, tier: t.tier ?? null });
const slimRound = r => r ? ({ id: r.id, name: r.name, ongoing: !!r.ongoing, finished: !!r.finished, startsAt: r.startsAt ?? null }) : null;

const top = list => (list || []).filter(b => (b.tour?.tier ?? 0) >= TOP_TIER);
// v427: `group` names the event a part belongs to ("FIDE World Rapid & Blitz
// Championships 2026"), so the app shows one card per event with its parts.
// Lichess sends it on most lists; otherwise it is the name before the first " | ".
const groupOf = (b, g) => g || b.group || (String(b.tour?.name || '').includes(' | ') ? String(b.tour.name).split(' | ')[0] : null);
const slim = (b, g) => ({ tour: slimTour(b.tour), round: slimRound(b.round), group: groupOf(b, g) });
const ends = b => { const d = b.tour?.dates || []; return d.length ? d[d.length - 1] : (b.tour?.createdAt || 0); };

// The round a part shows on its card: the one being played, else the next to
// start, else the last.
function roundOf(rounds) {
  return rounds.find(r => r.ongoing) || rounds.find(r => !r.finished) || rounds[rounds.length - 1] || null;
}

// Lichess lists one part of an event made of several (the World Rapid & Blitz:
// Rapid Open, Rapid Women, Blitz…). Each part still running gets its own card,
// in the event's order. "Boards 31+" is the same section's lower boards: left out.
async function withParts(list) {
  const out = [], seen = new Set();
  for (const b of list) {
    if (seen.has(b.tour.id)) continue;
    seen.add(b.tour.id);
    if (!b.group) { out.push(slim(b)); continue; }
    let d = null;
    try { d = await (await upstream(`/api/broadcast/${b.tour.id}`, 'application/json')).json(); } catch { d = null; }
    const parts = (d?.group?.tours || []).filter(x => x.active && !/boards\s*\d+\s*\+/i.test(x.name)).slice(0, GROUP_MAX);
    if (!parts.length) { out.push(slim(b, d?.group?.name)); continue; }
    for (const part of parts) {
      seen.add(part.id);
      if (part.id === b.tour.id) { out.push(slim(b, d.group.name)); continue; }
      try {
        const e = await (await upstream(`/api/broadcast/${part.id}`, 'application/json')).json();
        out.push({ tour: slimTour(e.tour), round: slimRound(roundOf(e.rounds || [])), group: d.group.name });
      } catch { /* a part that will not answer is simply not listed */ }
    }
  }
  return out;
}

// One event made of many parts lists its lower boards and later match blocks
// as parts of their own: in the archive only the main part stays.
const minorPart = name => /\|\s*(boards\s*\d+\s*\+|matches\s*(?!1\s*-)\d+\s*-\s*\d+)/i.test(name || '');
const finished = b => { const e = ends(b); return e && e < Date.now() - 6 * 3600e3; };

// What Lichess still lists as finished: its 5 pages, the top tiers only.
async function recentPast() {
  const out = [];
  for (let page = 1; page <= PAST_PAGES; page++) {
    let d;
    try { d = await (await upstream(`/api/broadcast/top?page=${page}`, 'application/json')).json(); } catch { break; }
    const items = d.past?.currentPageResults || [];
    out.push(...top(items));
    if (!items.length || !d.past?.nextPage) break;
  }
  return out;
}

// The archive's first fill: Lichess's search for this year and the last,
// which answers the top tiers first.
async function seed() {
  const out = [], y = new Date().getUTCFullYear();
  for (const year of [y, y - 1]) {
    for (let page = 1; page <= SEED_PAGES; page++) {
      let d;
      try { d = await (await upstream(`/api/broadcast/search?q=${year}&page=${page}`, 'application/json')).json(); } catch { break; }
      const items = d.currentPageResults || [], keep = top(items);
      out.push(...keep);
      if (!items.length || !d.nextPage || keep.length < items.length / 2) break;
    }
  }
  return out;
}

const slimPast = b => ({ tour: slimTour(b.tour), round: null, group: groupOf(b) });
function merge(old, add) {
  const cut = Date.now() - ARCHIVE_DAYS * 864e5;
  const keep = (old || []).filter(x => ends(x) >= cut);
  const by = new Map(keep.map(x => [x.tour.id, x]));
  let changed = keep.length !== (old || []).length;
  for (const b of add) {
    if (!b?.tour?.id || by.has(b.tour.id) || minorPart(b.tour.name) || !finished(b) || ends(b) < cut) continue;
    by.set(b.tour.id, slimPast(b)); changed = true;
  }
  const list = [...by.values()].sort((x, y) => ends(y) - ends(x));
  // A part named "<event> Blitz | Stage 1" has the prefix "<event> Blitz":
  // it joins the event whose name it starts with.
  const groups = [...new Set(list.map(x => x.group).filter(Boolean))].sort((a, b) => a.length - b.length);
  for (const x of list) {
    const g = x.group && groups.find(n => n !== x.group && x.group.startsWith(n + ' '));
    if (g) { x.group = g; changed = true; }
  }
  return { list, changed };
}

// The finished top events of the last ARCHIVE_DAYS, kept in KV. Without KV (the local tests) it is
// just what Lichess still lists.
async function archive(env, recent) {
  const kv = env?.ARCHIVE;
  if (!kv) return merge([], recent).list;
  let old = await kv.get('past', 'json');
  const fresh = old ? recent : [...recent, ...(await seed())];
  const { list, changed } = merge(old || [], fresh);
  if (changed || !old) await kv.put('past', JSON.stringify(list));
  return list;
}

async function events(cache = null, origin = '', env = null) {
  const d = await (await upstream('/api/broadcast/top?page=1', 'application/json')).json();
  // The finished list changes slowly: worked out at most once an hour, on its own key.
  let past = null;
  const key = origin && new Request(`${origin}/_past`);
  const hit = cache && key && await cache.match(key);
  if (hit) past = await hit.json();
  else {
    try {
      const since = Date.now() - PAST_DAYS * 864e5;
      past = (await archive(env, await recentPast())).filter(b => ends(b) >= since);
    } catch { past = top(d.past?.currentPageResults).map(slim); }
    if (cache && key) await cache.put(key, answer(JSON.stringify(past), 'application/json', KEEP.past));
  }
  return { active: await withParts(top(d.active)), upcoming: await withParts(top(d.upcoming)), past };
}

// Two pages of Lichess's search (it answers the top tiers first), finished or not.
async function search(q) {
  const out = [];
  for (let page = 1; page <= 2; page++) {
    const d = await (await upstream(`/api/broadcast/search?q=${encodeURIComponent(q)}&page=${page}`, 'application/json')).json();
    out.push(...(d.currentPageResults || []).filter(b => b?.tour?.id && !minorPart(b.tour.name)));
    if (!d.nextPage) break;
  }
  return out.map(b => slim(b));
}

async function fullArchive(env) {
  return archive(env, await recentPast());
}

async function event(id) {
  const d = await (await upstream(`/api/broadcast/${id}`, 'application/json')).json();
  return { tour: slimTour(d.tour), rounds: (d.rounds || []).map(slimRound) };
}

async function players(id) {
  const list = await (await upstream(`/broadcast/${id}/players`, 'application/json')).json();
  return (Array.isArray(list) ? list : []).map(p => ({
    name: p.name, title: p.title || null, rating: p.rating ?? null, fed: p.fed || null,
    played: p.played ?? 0, score: p.score ?? null, rank: p.rank ?? null, fideId: p.fideId ?? null,
  }));
}

// v444 (Adrian, 2026-12-29): a player outside the top boards showed no games —
// Lichess puts the World Blitz's lower boards in a part of its own. Its player
// page lists every game of the player in the whole event; the rounds it names
// are looked up in this part, then in the event's other parts (a few at most).
async function player(id, pid) {
  const p = await (await upstream(`/broadcast/${id}/players/${encodeURIComponent(pid)}`, 'application/json')).json();
  const where = new Map();
  const learn = (tour, rounds) => { for (const r of rounds || []) where.set(r.id, { tour, name: r.name }); };
  const ev = await (await upstream(`/api/broadcast/${id}`, 'application/json')).json();
  learn(id, ev.rounds);
  const games = Array.isArray(p.games) ? p.games : [];
  for (const part of (ev.group?.tours || []).filter(x => x.id !== id).slice(0, 8)) {
    if (games.every(g => where.has(g.round))) break;
    try { learn(part.id, (await (await upstream(`/api/broadcast/${part.id}`, 'application/json')).json()).rounds); } catch { /* that part stays unnamed */ }
  }
  return {
    name: p.name, title: p.title || null, rating: p.rating ?? null, fed: p.fed || null,
    played: p.played ?? 0, score: p.score ?? null, rank: p.rank ?? null,
    games: games.map(g => ({ round: g.round, id: g.id, tour: where.get(g.round)?.tour || id, rname: where.get(g.round)?.name || '',
      color: g.color, points: g.points ?? null, opp: { name: g.opponent?.name || '?', title: g.opponent?.title || null, rating: g.opponent?.rating ?? null } })),
  };
}

export async function handle(request, cache = null, env = null) {
  if (request.method === 'OPTIONS') return answer('', 'text/plain', 86400, 204);
  if (request.method !== 'GET') return fail(405, 'GET only');
  const url = new URL(request.url);
  const [, kind, id, pidRaw] = url.pathname.split('/');
  let pid = '';
  if (kind === 'player') { try { pid = decodeURIComponent(pidRaw || '').trim(); } catch { pid = ''; } if (!pid || pid.length > 80) return fail(404, 'unknown'); }
  const listKind = kind === 'events' || kind === 'archive' || kind === 'search';
  const q = kind === 'search' ? (url.searchParams.get('q') || '').trim().slice(0, 60) : '';
  if (kind === 'search' && q.length < 2) return fail(400, 'q');
  if (!KEEP[kind] || kind === 'past' || (!listKind && !ID.test(id || '')) || (listKind && id)) return fail(404, 'unknown');
  const key = new Request(`${url.origin}/${kind}${id ? '/' + id : ''}${pid ? '/' + encodeURIComponent(pid) : ''}${q ? '?q=' + encodeURIComponent(q.toLowerCase()) : ''}`);
  const hit = cache && await cache.match(key);
  if (hit) return hit;
  const stale = new Request(key.url + (key.url.includes('?') ? '&' : '?') + 'stale=1');
  let res;
  try {
    if (kind === 'round') {
      // v445: a round with every game over never changes — kept a day, so a big
      // lower-boards round (Lichess takes ~9 s to make it) is slow only once.
      const pgn = await (await upstream(`/api/broadcast/round/${id}.pgn`, 'application/x-chess-pgn')).text();
      const over = /\[Result "/.test(pgn) && !/\[Result "\*"\]/.test(pgn);
      res = answer(pgn, 'application/x-chess-pgn; charset=utf-8', over ? DAY : KEEP.round);
    }
    else if (kind === 'games') res = answer(await (await upstream(`/api/broadcast/${id}.pgn`, 'application/x-chess-pgn')).text(), 'application/x-chess-pgn; charset=utf-8', KEEP.games);
    else {
      const body = kind === 'events' ? await events(cache, url.origin, env) : kind === 'archive' ? await fullArchive(env) : kind === 'search' ? await search(q) : kind === 'event' ? await event(id) : kind === 'player' ? await player(id, pid) : await players(id);
      res = answer(JSON.stringify(body), 'application/json; charset=utf-8', KEEP[kind]);
    }
  } catch (e) {
    // v445: Lichess turns the Worker away now and then (Adrian: a favourite
    // would not open). The last good answer, kept 2 days, is better than none.
    const old = e.status !== 404 && cache && await cache.match(stale);
    if (old) return old;
    return fail(e.status || 502, 'source unavailable');
  }
  if (cache) {
    await cache.put(key, res.clone());
    if (!listKind) { const copy = res.clone(); await cache.put(stale, new Response(copy.body, { status: 200, headers: { ...Object.fromEntries(copy.headers), 'cache-control': `public, max-age=${2 * DAY}` } })); }
  }
  return res;
}

export default {
  fetch: (request, env, ctx) => handle(request, typeof caches !== 'undefined' ? caches.default : null, env),
};
