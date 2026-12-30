// The Torneos Worker (tools/torneos/worker.js), v443: /games/<id> gives the
// whole event as one PGN, from Lichess's broadcast export, and refuses bad ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../../tools/torneos/worker.js';

test('/games/<id> asks Lichess for the whole event, once', async () => {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async url => { asked.push(String(url)); return new Response('[White "A"]\n[Black "B"]\n\n1. e4 *\n', { status: 200 }); };
  try {
    const r = await handle(new Request('https://x.test/games/6IfWO9Z4'));
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /chess-pgn/);
    assert.match(await r.text(), /\[White "A"\]/);
    assert.deepEqual(asked, ['https://lichess.org/api/broadcast/6IfWO9Z4.pgn']);
    assert.equal((await handle(new Request('https://x.test/games/bad'))).status, 404);
    assert.equal(asked.length, 1);
  } finally { globalThis.fetch = real; }
});

// v444: a player's every game in the event, the rounds named from the event's parts.
test('/player/<id>/<fide> lists the games of the other part too, with round names', async () => {
  const real = globalThis.fetch, asked = [];
  const R = { 'https://lichess.org/broadcast/AAAAAAAA/players/123': { name: 'P', rank: 9, score: 1, played: 2, games: [{ round: 'rA000001', id: 'g0000001', color: 'white', points: '1', opponent: { name: 'Q' } }, { round: 'rB000001', id: 'g0000002', color: 'black', opponent: { name: 'S' } }] },
    'https://lichess.org/api/broadcast/AAAAAAAA': { rounds: [{ id: 'rA000001', name: 'Round 1' }], group: { tours: [{ id: 'AAAAAAAA' }, { id: 'BBBBBBBB' }, { id: 'CCCCCCCC' }] } },
    'https://lichess.org/api/broadcast/BBBBBBBB': { rounds: [{ id: 'rB000001', name: 'Round 2' }] } };
  globalThis.fetch = async url => { asked.push(String(url)); return new Response(JSON.stringify(R[String(url)] || {}), { status: R[String(url)] ? 200 : 404 }); };
  try {
    const d = await (await handle(new Request('https://x.test/player/AAAAAAAA/123'))).json();
    assert.equal(d.rank, 9);
    assert.deepEqual(d.games.map(g => [g.tour, g.rname, g.points, g.opp.name]), [['AAAAAAAA', 'Round 1', '1', 'Q'], ['BBBBBBBB', 'Round 2', null, 'S']]);
    assert.ok(!asked.includes('https://lichess.org/api/broadcast/CCCCCCCC'), 'stops once every round is named');
    assert.equal((await handle(new Request('https://x.test/player/AAAAAAAA/'))).status, 404);
  } finally { globalThis.fetch = real; }
});

// v445: a finished round is kept a day at the edge; one still being played, 15 s.
test('/round/<id>: a finished round is cached a day, a live one 15 s', async () => {
  const real = globalThis.fetch;
  let body = '[Result "1-0"]\n\n1. e4 1-0\n\n[Result "1/2-1/2"]\n\n1. d4 1/2-1/2\n';
  globalThis.fetch = async () => new Response(body, { status: 200 });
  try {
    assert.match((await handle(new Request('https://x.test/round/AAAAAAAA'))).headers.get('cache-control'), /max-age=86400/);
    body = '[Result "1-0"]\n\n1. e4 1-0\n\n[Result "*"]\n\n1. d4 *\n';
    assert.match((await handle(new Request('https://x.test/round/AAAAAAAA'))).headers.get('cache-control'), /max-age=15\b/);
  } finally { globalThis.fetch = real; }
});

// v445: when Lichess turns the Worker away, the last good answer is served.
test('a refused request gets the last good answer (the stale copy)', async () => {
  const real = globalThis.fetch, store = new Map();
  const cache = { match: async r => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } };
  let up = 200;
  globalThis.fetch = async () => new Response(JSON.stringify({ tour: { id: 'AAAAAAAA', name: 'E' }, rounds: [] }), { status: up });
  try {
    assert.equal((await handle(new Request('https://x.test/event/AAAAAAAA'), cache)).status, 200);
    store.delete('https://x.test/event/AAAAAAAA');   // the short copy has expired
    up = 429;
    const r = await handle(new Request('https://x.test/event/AAAAAAAA'), cache);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).tour.name, 'E');
    up = 404;
    store.clear();
    assert.equal((await handle(new Request('https://x.test/event/AAAAAAAA'), cache)).status, 404);
  } finally { globalThis.fetch = real; }
});
