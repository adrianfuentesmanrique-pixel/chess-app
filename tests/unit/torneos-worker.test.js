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
