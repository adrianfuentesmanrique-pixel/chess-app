// Runs tools/torneos/worker.js on this computer (no edge cache), for the
// browser tests and for trying the Torneos tab before the Worker is live:
//   node tools/torneos/serve-local.mjs 8787
// then in the app's console: localStorage.setItem('torneosApi', 'http://127.0.0.1:8787')
import http from 'node:http';
import { handle } from './worker.js';

const port = +(process.argv[2] || 8787);
// KV=1: an in-memory stand-in for the ARCHIVE namespace, to try the archive here.
const mem = new Map();
const env = process.env.KV ? { ARCHIVE: { get: async (k, type) => (mem.has(k) ? (type === 'json' ? JSON.parse(mem.get(k)) : mem.get(k)) : null), put: async (k, v) => { mem.set(k, v); } } } : null;
http.createServer(async (req, res) => {
  const r = await handle(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method }), null, env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`torneos local on ${port}`));
