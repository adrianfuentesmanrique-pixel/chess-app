// "Adivina la jugada" (v290): famous games of the past, long in the public
// domain (a game's moves are historical fact). Each: who, where, when, the
// side you play (the winner's; a name can be {es, en}), the ply where guessing starts (the opening is
// played for you), a line of story in each language, and the moves.
// Every game is checked move by move in tests/unit/guess-move.test.js.
export const CLASSIC_GAMES = [
  {
    id: 'opera', white: 'Paul Morphy', black: { es: 'Duque de Brunswick y Conde Isouard', en: 'Duke of Brunswick and Count Isouard' }, event: { es: 'La partida de la Ópera, París', en: 'The Opera Game, Paris' }, year: 1858,
    side: 'w', from: 6, result: '1-0',
    story: { es: 'Morphy jugó en un palco de la Ópera contra dos aristócratas. Desarrollo rápido, sacrificios y un mate de libro.', en: 'Morphy played in a box at the Opera against two noblemen. Quick development, sacrifices and a textbook mate.' },
    moves: '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#',
  },
  {
    id: 'immortal', white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', event: { es: 'La Inmortal, Londres', en: 'The Immortal Game, London' }, year: 1851,
    side: 'w', from: 6, result: '1-0',
    story: { es: 'Anderssen entrega dos torres, un alfil y la dama, y da mate con las piezas menores.', en: 'Anderssen gives up both rooks, a bishop and the queen, and mates with his minor pieces.' },
    moves: '1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7#',
  },
  {
    id: 'evergreen', white: 'Adolf Anderssen', black: 'Jean Dufresne', event: { es: 'La Siempreviva, Berlín', en: 'The Evergreen Game, Berlin' }, year: 1852,
    side: 'w', from: 8, result: '1-0',
    story: { es: 'Un Gambito Evans con un final brillante: sacrificio de dama y mate con los alfiles.', en: 'An Evans Gambit with a brilliant finish: a queen sacrifice and mate with the bishops.' },
    moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3 20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7#',
  },
  {
    id: 'legal', white: 'Legall de Kermeur', black: 'Saint Brie', event: { es: 'El mate de Legal, París', en: "Légal's mate, Paris" }, year: 1750,
    side: 'w', from: 4, result: '1-0',
    story: { es: 'Una trampa clásica: Legal deja su dama y gana con un mate de piezas menores.', en: 'A classic trap: Légal leaves his queen and wins with a mate by the minor pieces.' },
    moves: '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#',
  },
  {
    id: 'reti', white: 'Richard Réti', black: 'Savielly Tartakower', event: { es: 'Viena', en: 'Vienna' }, year: 1910,
    side: 'w', from: 8, result: '1-0',
    story: { es: 'Un enroque largo, un sacrificio de dama y un mate con los alfiles en solo 11 jugadas.', en: 'Castling queenside, a queen sacrifice and a bishop mate in just 11 moves.' },
    moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Qd3 e5 6. dxe5 Qa5+ 7. Bd2 Qxe5 8. O-O-O Nxe4 9. Qd8+ Kxd8 10. Bg5+ Kc7 11. Bd8#',
  },
  {
    id: 'lasker-thomas', white: 'Edward Lasker', black: 'George Thomas', event: { es: 'Londres', en: 'London' }, year: 1912,
    side: 'w', from: 10, result: '1-0',
    story: { es: 'La caza del rey más famosa: tras un sacrificio de dama, el rey negro camina hasta la primera fila.', en: 'The most famous king hunt: after a queen sacrifice the black king walks all the way to the first rank.' },
    moves: '1. d4 e6 2. Nf3 f5 3. Nc3 Nf6 4. Bg5 Be7 5. Bxf6 Bxf6 6. e4 fxe4 7. Nxe4 b6 8. Ne5 O-O 9. Bd3 Bb7 10. Qh5 Qe7 11. Qxh7+ Kxh7 12. Nxf6+ Kh6 13. Neg4+ Kg5 14. h4+ Kf4 15. g3+ Kf3 16. Be2+ Kg2 17. Rh2+ Kg1 18. Kd2#',
  },
  {
    id: 'gold-coins', white: 'Stepan Levitsky', black: 'Frank Marshall', event: { es: 'Breslavia', en: 'Breslau' }, year: 1912,
    side: 'b', from: 12, result: '0-1',
    story: { es: 'Cuenta la leyenda que el público lanzó monedas de oro al tablero tras la última jugada de Marshall.', en: 'Legend says the spectators showered the board with gold coins after Marshall\'s last move.' },
    moves: '1. d4 e6 2. e4 d5 3. Nc3 c5 4. Nf3 Nc6 5. exd5 exd5 6. Be2 Nf6 7. O-O Be7 8. Bg5 O-O 9. dxc5 Be6 10. Nd4 Bxc5 11. Nxe6 fxe6 12. Bg4 Qd6 13. Bh3 Rae8 14. Qd2 Bb4 15. Bxf6 Rxf6 16. Rad1 Qc5 17. Qe2 Bxc3 18. bxc3 Qxc3 19. Rxd5 Nd4 20. Qh5 Ref8 21. Re5 Rh6 22. Qg5 Rxh3 23. Rc5 Qg3',
  },
  {
    id: 'torre-lasker', white: 'Carlos Torre', black: 'Emanuel Lasker', event: { es: 'El molino, Moscú', en: 'The windmill, Moscow' }, year: 1925,
    side: 'w', from: 14, result: '1-0',
    story: { es: 'Torre entrega la dama y su torre gira como un molino dando jaques a la descubierta.', en: 'Torre gives up his queen and his rook turns like a windmill, giving discovered checks.' },
    moves: '1. d4 Nf6 2. Nf3 e6 3. Bg5 c5 4. e3 cxd4 5. exd4 Be7 6. Nbd2 d6 7. c3 Nbd7 8. Bd3 b6 9. Nc4 Bb7 10. Qe2 Qc7 11. O-O O-O 12. Rfe1 Rfe8 13. Rad1 Nf8 14. Bc1 Nd5 15. Ng5 b5 16. Na3 b4 17. cxb4 Nxb4 18. Qh5 Bxg5 19. Bxg5 Nxd3 20. Rxd3 Qa5 21. b4 Qf5 22. Rg3 h6 23. Nc4 Qd5 24. Ne3 Qb5 25. Bf6 Qxh5 26. Rxg7+ Kh8 27. Rxf7+ Kg8 28. Rg7+ Kh8 29. Rxb7+ Kg8 30. Rg7+ Kh8 31. Rg5+ Kh7 32. Rxh5 Kg6 33. Rh3 Kxf6 34. Rxh6+ Kg5 35. Rh3 Reb8 36. Rg3+ Kf6 37. Rf3+ Kg6 38. a3 a5 39. bxa5 Rxa5 40. Nc4 Rd5 41. Rf4 Nd7 42. Rxe6+ Kg5 43. g3',
  },
];
