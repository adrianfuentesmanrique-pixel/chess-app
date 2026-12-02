// The Spanish names of the best-known openings (v275, Adrian: the library
// showed them in English in Spanish too). Display only: the library, its search
// index and the PGN headers keep the English names they are stored under.
// Rare openings with no settled Spanish name keep their international one.
const ES = {
  'Alekhine Defense': 'Defensa Alekhine',
  'Benko Gambit': 'Gambito Benko',
  'Benko Gambit Accepted': 'Gambito Benko aceptado',
  'Benko Gambit Declined': 'Gambito Benko rehusado',
  'Benoni Defense': 'Defensa Benoni',
  'Bird Opening': 'Apertura Bird',
  "Bishop's Opening": 'Apertura de alfil',
  'Blackmar-Diemer Gambit': 'Gambito Blackmar-Diemer',
  'Blackmar-Diemer Gambit Accepted': 'Gambito Blackmar-Diemer aceptado',
  'Blackmar-Diemer Gambit Declined': 'Gambito Blackmar-Diemer rehusado',
  'Bogo-Indian Defense': 'Defensa Bogo-India',
  'Caro-Kann Defense': 'Defensa Caro-Kann',
  'Catalan Opening': 'Apertura Catalana',
  'Center Game': 'Partida del centro',
  'Colle System': 'Sistema Colle',
  'Danish Gambit': 'Gambito danés',
  'Danish Gambit Accepted': 'Gambito danés aceptado',
  'Danish Gambit Declined': 'Gambito danés rehusado',
  'Dutch Defense': 'Defensa Holandesa',
  'Elephant Gambit': 'Gambito del elefante',
  'English Defense': 'Defensa Inglesa',
  'English Opening': 'Apertura Inglesa',
  'Englund Gambit': 'Gambito Englund',
  'Four Knights Game': 'Partida de los cuatro caballos',
  'French Defense': 'Defensa Francesa',
  'Grob Opening': 'Apertura Grob',
  'Grünfeld Defense': 'Defensa Grünfeld',
  'Hippopotamus Defense': 'Defensa Hipopótamo',
  'Hungarian Opening': 'Apertura Húngara',
  'Indian Defense': 'Defensa India',
  'Italian Game': 'Apertura Italiana',
  "King's Gambit": 'Gambito de rey',
  "King's Gambit Accepted": 'Gambito de rey aceptado',
  "King's Gambit Declined": 'Gambito de rey rehusado',
  "King's Indian Attack": 'Ataque Indio de Rey',
  "King's Indian Defense": 'Defensa India de Rey',
  "King's Knight Opening": 'Apertura del caballo de rey',
  "King's Pawn Game": 'Apertura de peón de rey',
  "King's Pawn Opening": 'Apertura de peón de rey',
  'Latvian Gambit': 'Gambito letón',
  'Latvian Gambit Accepted': 'Gambito letón aceptado',
  'London System': 'Sistema Londres',
  'Modern Defense': 'Defensa Moderna',
  'Neo-Grünfeld Defense': 'Defensa Neo-Grünfeld',
  'Nimzo-Indian Defense': 'Defensa Nimzo-India',
  'Nimzo-Larsen Attack': 'Ataque Nimzo-Larsen',
  'Nimzowitsch Defense': 'Defensa Nimzowitsch',
  'Old Indian Defense': 'Defensa India Antigua',
  'Open Game': 'Partida abierta',
  'Owen Defense': 'Defensa Owen',
  "Petrov's Defense": 'Defensa Petrov',
  'Philidor Defense': 'Defensa Philidor',
  'Pirc Defense': 'Defensa Pirc',
  'Polish Defense': 'Defensa Polaca',
  'Polish Opening': 'Apertura Polaca',
  'Ponziani Opening': 'Apertura Ponziani',
  "Queen's Gambit": 'Gambito de dama',
  "Queen's Gambit Accepted": 'Gambito de dama aceptado',
  "Queen's Gambit Declined": 'Gambito de dama rehusado',
  "Queen's Indian Defense": 'Defensa India de Dama',
  "Queen's Pawn Game": 'Apertura de peón de dama',
  'Ruy Lopez': 'Apertura Española',
  'Réti Opening': 'Apertura Réti',
  'Scandinavian Defense': 'Defensa Escandinava',
  'Scotch Game': 'Apertura Escocesa',
  'Semi-Slav Defense': 'Defensa Semieslava',
  'Semi-Slav Defense Accepted': 'Defensa Semieslava aceptada',
  'Sicilian Defense': 'Defensa Siciliana',
  'Slav Defense': 'Defensa Eslava',
  'Tarrasch Defense': 'Defensa Tarrasch',
  'Three Knights Opening': 'Apertura de los tres caballos',
  'Torre Attack': 'Ataque Torre',
  'Trompowsky Attack': 'Ataque Trompowsky',
  'Vienna Game': 'Partida Vienesa',
  'Zukertort Opening': 'Apertura Zukertort',
};

// The words after the name ("Classical", "Exchange Variation", "with Bd3"),
// v292: the report and the tree showed "Gambito de dama rehusado, Classical".
// Only the usual words; a player's or a place's name stays as it is.
const TAIL = {
  'Classical': 'clásica', 'Closed': 'cerrada', 'Open': 'abierta', 'Exchange': 'del cambio',
  'Modern': 'moderna', 'Normal': 'normal', 'Advance': 'del avance', 'Main': 'principal',
  'Old': 'antigua', 'Accelerated': 'acelerada', 'Fianchetto': 'del fianchetto', 'Symmetrical': 'simétrica',
  'Countergambit': 'contragambito', 'Accepted': 'aceptado', 'Declined': 'rehusado', 'Refused': 'rehusado',
};
const KIND = { Variation: 'variante', Attack: 'ataque', Gambit: 'gambito', Defense: 'defensa', System: 'sistema', Line: 'línea', Countergambit: 'contragambito' };
const PIECE = { N: 'C', B: 'A', R: 'T', Q: 'D', K: 'R' };
function tailEs(part) {
  const p = part.trim();
  if (!p) return part;
  if (TAIL[p]) return part.replace(p, `variante ${TAIL[p]}`.replace('variante aceptado', 'aceptado').replace('variante rehusado', 'rehusado').replace('variante contragambito', 'contragambito'));
  if (p === 'Main Line') return part.replace(p, 'línea principal');
  let out = p.replace(/^with /, 'con ').replace(/\b([NBRQK])([a-h]?[1-8]?x?[a-h][1-8])/g, (_, a, b) => PIECE[a] + b);
  const m = /^(.+?) (Variation|Attack|Gambit|Defense|System|Line|Countergambit)$/.exec(out);
  if (m) { const w = m[1].split(' ').map(x => TAIL[x] || x).join(' '); out = `${KIND[m[2]]} ${w}`; }
  return part.replace(p, out);
}

// "Sicilian Defense" → "Defensa Siciliana"; "London System, with Bd3" and
// "French Defense: Winawer" keep their tail after the translated name, its
// usual words in Spanish too ("Queen's Gambit Declined, Classical" →
// "Gambito de dama rehusado, variante clásica").
export function openingNameEs(name) {
  if (typeof name !== 'string') return name;
  const m = /^([^:,]+)([:,].*)?$/.exec(name);
  if (!m) return name;
  const es = ES[m[1].trim()];
  if (!es) return name;
  const tail = (m[2] || '').replace(/([:,])([^:,]*)/g, (_, sep, part) => sep + tailEs(part));
  return es + tail;
}
