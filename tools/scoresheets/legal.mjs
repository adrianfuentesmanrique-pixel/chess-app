import fs from 'fs'; import { Chess } from '../../vendor/chess.js';
const txt = fs.readFileSync(process.argv[2], 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean);
const g = new Chess(); for (const m of txt) g.move(m);
console.log(g.moves().join(' '));
