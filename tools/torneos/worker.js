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
// GET /events          the top (tier 5) events: live, upcoming, finished
// GET /event/<id>      one event: info and rounds
// GET /round/<id>      one round's games, as PGN
// GET /players/<id>    the event's standings
const LICHESS = 'https://lichess.org';
const ID = /^[A-Za-z0-9]{8}$/;
const UA = 'ChessTrainingCenter-Torneos/1 (+https://chesstrainingcenter.app)';
const TOP_TIER = 5;      // Lichess's own "best" tier: world-class events only

const KEEP = { events: 120, event: 60, round: 15, players: 60 };   // seconds at the edge

function answer(body, type, keep, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'content-type': type,
      'cache-control': `public, max-age=${keep}`,
      'access-control-allow-origin': '*',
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

async function events() {
  const d = await (await upstream('/api/broadcast/top?page=1', 'application/json')).json();
  const top = list => (list || []).filter(b => (b.tour?.tier ?? 0) >= TOP_TIER)
    .map(b => ({ tour: slimTour(b.tour), round: slimRound(b.round) }));
  return { active: top(d.active), upcoming: top(d.upcoming), past: top(d.past?.currentPageResults).slice(0, 10) };
}

async function event(id) {
  const d = await (await upstream(`/api/broadcast/${id}`, 'application/json')).json();
  return { tour: slimTour(d.tour), rounds: (d.rounds || []).map(slimRound) };
}

async function players(id) {
  const list = await (await upstream(`/broadcast/${id}/players`, 'application/json')).json();
  return (Array.isArray(list) ? list : []).map(p => ({
    name: p.name, title: p.title || null, rating: p.rating ?? null, fed: p.fed || null,
    played: p.played ?? 0, score: p.score ?? null, rank: p.rank ?? null,
  }));
}

export async function handle(request, cache = null) {
  if (request.method === 'OPTIONS') return answer('', 'text/plain', 86400, 204);
  if (request.method !== 'GET') return fail(405, 'GET only');
  const url = new URL(request.url);
  const [, kind, id] = url.pathname.split('/');
  if (!KEEP[kind] || (kind !== 'events' && !ID.test(id || '')) || (kind === 'events' && id)) return fail(404, 'unknown');
  const key = new Request(`${url.origin}/${kind}${id ? '/' + id : ''}`);
  const hit = cache && await cache.match(key);
  if (hit) return hit;
  let res;
  try {
    if (kind === 'round') res = answer(await (await upstream(`/api/broadcast/round/${id}.pgn`, 'application/x-chess-pgn')).text(), 'application/x-chess-pgn; charset=utf-8', KEEP.round);
    else {
      const body = kind === 'events' ? await events() : kind === 'event' ? await event(id) : await players(id);
      res = answer(JSON.stringify(body), 'application/json; charset=utf-8', KEEP[kind]);
    }
  } catch (e) {
    return fail(e.status || 502, 'source unavailable');
  }
  if (cache) await cache.put(key, res.clone());
  return res;
}

export default {
  fetch: (request, env, ctx) => handle(request, typeof caches !== 'undefined' ? caches.default : null),
};
