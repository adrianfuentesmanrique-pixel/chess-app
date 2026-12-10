// v350 (Adrian, 2026-12-10): the long endgame categories split into named
// groups, so 121 rook endgames are not one endless list. Each group lists its
// study ids in the order they are played; every study of a grouped category
// is in exactly one group (tests/unit/endgame-groups.test.js). Groups by
// material (rook, queen, bishop, knight) or by theme (pawn). Minor pieces (10)
// stay one list.

export const ENDGAME_GROUPS = {
  rook: [
    { id: 'rp', title: { es: 'Torre y peón contra torre: Philidor, Lucena y Vancura', en: 'Rook and pawn vs rook: Philidor, Lucena, Vancura' },
      ids: ['r13', 'r14', 'r15', 'r16', 'r17', 'r18', 'r19', 'r20', 'r22', 'r23', 'r24', 'r25', 'r26', 'r27', 'r28', 'r29', 'r30', 'r31'] },
    { id: 'rp2', title: { es: 'Torre y peón contra torre: el peón aún lejos', en: 'Rook and pawn vs rook: the pawn still far back' },
      ids: ['r61', 'r62', 'r63', 'r64', 'r65', 'r66', 'r67', 'r68', 'r69', 'r70', 'r71', 'r72', 'r73', 'r74', 'r75', 'r76', 'r77', 'r78', 'r80', 'r100', 'r102'] },
    { id: 'vsP', title: { es: 'Torre contra peones', en: 'Rook vs pawns' },
      ids: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'r50', 'r51', 'r52', 'r54', 'r55', 'r56', 'r57', 'r58', 'r59', 'r60'] },
    { id: 'r2p', title: { es: 'Torre y dos peones contra torre', en: 'Rook and two pawns vs rook' },
      ids: ['r32', 'r34', 'r35', 'r36', 'r37', 'r38', 'r39', 'r40', 'r79', 'r81', 'r82', 'r83', 'r84', 'r85', 'r86', 'r87'] },
    { id: 'both', title: { es: 'Peones en los dos bandos', en: 'Pawns on both sides' },
      ids: ['r53', 'r88', 'r89', 'r90', 'r91', 'r92', 'r93', 'r94', 'r95', 'r96', 'r97', 'r98', 'r99', 'r101', 'r120', 'r121'] },
    { id: 'minor', title: { es: 'Torre contra pieza menor', en: 'Rook vs minor piece' },
      ids: ['r21', 'r33', 'r41', 'r48', 'r49', 'r103', 'r104', 'r105', 'r106', 'r107', 'r108', 'r109', 'r110', 'r111', 'r112', 'r113', 'r114', 'r115', 'r116'] },
    { id: 'nop', title: { es: 'Sin peones: torre y pieza contra torre', en: 'No pawns: rook and piece vs rook' },
      ids: ['r42', 'r43', 'r44', 'r45', 'r46', 'r47', 'r117', 'r118', 'r119'] },
  ],
  pawn: [
    { id: 'basics', title: { es: 'El cuadrado, las casillas clave y la oposición', en: 'The square, key squares and the opposition' },
      ids: ['p1', 'p2', 'p3', 'p4', 'p21', 'p22', 'p23', 'p24', 'p25', 'p28', 'p31'] },
    { id: 'king', title: { es: 'Maniobras del rey: Réti, triangulación, codeo', en: 'King maneuvers: Réti, triangulation, shouldering' },
      ids: ['p10', 'p14', 'p26', 'p27', 'p29', 'p30', 'p36', 'p37', 'p38', 'p39', 'p53', 'p54'] },
    { id: 'passed', title: { es: 'Peones pasados y rupturas', en: 'Passed pawns and breakthroughs' },
      ids: ['p11', 'p12', 'p13', 'p16', 'p17', 'p18', 'p20', 'p32', 'p33', 'p34', 'p35', 'p45', 'p46', 'p47'] },
    { id: 'struct', title: { es: 'Varios peones: doblados, bloqueados, en los flancos', en: 'Several pawns: doubled, blocked, on the wings' },
      ids: ['p5', 'p6', 'p7', 'p8', 'p9', 'p15', 'p19', 'p40', 'p41', 'p42', 'p43', 'p44', 'p48', 'p49', 'p50', 'p51', 'p52'] },
  ],
  queen: [
    { id: 'vsP', title: { es: 'Dama contra peón', en: 'Queen vs pawn' },
      ids: ['q2', 'q3', 'q4', 'q5', 'q6', 'q9', 'q10', 'q11'] },
    { id: 'vsR', title: { es: 'Dama contra torre', en: 'Queen vs rook' },
      ids: ['q1', 'q8', 'q16', 'q17', 'q18', 'q19', 'q20', 'q21', 'q22', 'q23', 'q24', 'q25', 'q26', 'q29'] },
    { id: 'qq', title: { es: 'Dama contra dama', en: 'Queen vs queen' },
      ids: ['q7', 'q12', 'q13', 'q14', 'q15'] },
    { id: 'minor', title: { es: 'Dama contra dos piezas menores', en: 'Queen vs two minor pieces' },
      ids: ['q27', 'q28'] },
  ],
  bishop: [
    { id: 'one', title: { es: 'Alfil y peón contra alfil', en: 'Bishop and pawn vs bishop' },
      ids: ['b1', 'b2', 'b3', 'b4', 'b25', 'b26', 'b27', 'b30'] },
    { id: 'two', title: { es: 'Alfil y dos peones contra alfil', en: 'Bishop and two pawns vs bishop' },
      ids: ['b5', 'b6', 'b7', 'b8', 'b9', 'b10', 'b11', 'b12', 'b13', 'b14', 'b15', 'b21', 'b22', 'b23', 'b24', 'b28', 'b29'] },
    { id: 'pawns', title: { es: 'Alfil contra peones y el peón de torre', en: 'Bishop vs pawns, and the rook pawn' },
      ids: ['b16', 'b17', 'b18', 'b19', 'b20', 'b31'] },
  ],
  knight: [
    { id: 'vsP', title: { es: 'Caballo contra peones', en: 'Knight vs pawns' },
      ids: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n11', 'n12', 'n18'] },
    { id: 'withP', title: { es: 'Caballo y peón', en: 'Knight and pawn' },
      ids: ['n9', 'n10', 'n13', 'n14', 'n15', 'n16', 'n17', 'n19', 'n20'] },
  ],
};

// A category's studies in the order they are listed: group by group.
export function orderedIds(cat, all) {
  const gs = ENDGAME_GROUPS[cat];
  return gs ? gs.flatMap(g => g.ids) : all.filter(e => e.category === cat).map(e => e.id);
}
