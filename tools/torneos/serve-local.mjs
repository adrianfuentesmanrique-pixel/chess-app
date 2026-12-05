// Runs tools/torneos/worker.js on this computer (no edge cache), for the
// browser tests and for trying the Torneos tab before the Worker is live:
//   node tools/torneos/serve-local.mjs 8787
// then in the app's console: localStorage.setItem('torneosApi', 'http://127.0.0.1:8787')
import http from 'node:http';
import { handle } from './worker.js';

const port = +(process.argv[2] || 8787);
http.createServer(async (req, res) => {
  const r = await handle(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`torneos local on ${port}`));
