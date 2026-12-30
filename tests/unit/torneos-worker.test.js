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
