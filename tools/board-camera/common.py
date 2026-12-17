"""Shared bits of the board-camera feasibility test (dev only, nothing ships).

Photos live OUTSIDE the repo, in C:\\Users\\Adrian\\BoardPhotos, named
p<position>-<shot>.jpg (shot 1 overhead, 2 White's side, 3 from the side,
4 dim light, 5 flash). Everything the scripts write goes to BoardPhotos\\out —
never into the repo: square cut-outs are pieces of photos of a home.
"""
import os, glob

PHOTOS = os.environ.get('BOARD_PHOTOS', r'C:\Users\Adrian\BoardPhotos')
OUT = os.path.join(PHOTOS, 'out')
os.makedirs(OUT, exist_ok=True)

# What is ON THE BOARD in each photo set. p2 is as set on the real board
# (Black's d-pawn on d5, e-pawn still on e7), not the 1.e4 e5 of the brief.
FEN = {
    1: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
    2: 'r1bqkbnr/1pp1pppp/p1n5/1B1p4/4P3/5N2/PPPP1PPP/RNBQK2R',
    3: 'r2qr1k1/bpp2pp1/p1n1bn1p/3pp3/4P3/1BPP1NNP/PP3PP1/R1BQR1K1',
    4: 'r3k2r/pp6/8/8/8/8/5PPP/R3K3',
    # p4 as set again at night for p4-4 (lights off) and p4-5 (flash): the
    # white pawns stood on f3, g3, h3.
    5: 'r3k2r/pp6/8/8/8/5PPP/8/R3K3',
    # Round 2 (asked 2026-11-30, diagrams in positions.html). Photos are the
    # phone's original files in BoardPhotos/new, normal 1x lens, named
    # p<N>-<shot>: 1 and 2 from White's side at ~45 degrees, 3 from Black's
    # side, 4 low from a side, 5 with a lamp at night.
    6: 'r1bqkb1r/pp2pppp/2np1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R',
    7: 'r1bq1rk1/pp1nbppp/2p1pn2/3p2B1/2PP4/2NBPN2/PP3PPP/R2QK2R',
    8: 'r1bq1rk1/pppnn1bp/3p2p1/3Ppp2/2P1P3/2N2P2/PP2BBPP/R2QNRK1',
    9: 'r2q1rk1/1b2bppp/p2ppn2/1p6/3NP3/1BN1B3/PPP2PPP/R2Q1RK1',
    10: '8/5pk1/6p1/1R5p/r6P/6P1/5PK1/8',
    11: '8/2k5/1p1b2p1/p1p2p2/P1P2P2/1P2B1P1/4K3/8',
    12: '8/pp3k2/2n1p1p1/3pPp2/3P1P2/2PB4/PP3K2/8',
    13: '2kr3r/ppp1qpp1/2n1b2p/4p3/4P1n1/2NP1N2/PPPQBPPP/2KR3R',
    14: '1r6/1P3k2/8/3K4/8/8/5p2/5R2',
    15: 'r3k2r/1bq1bppp/p1nppn2/1p6/3NP3/1BN1BP2/PPPQ2PP/2KR3R',
}
CLS = '.PNBRQKpnbrqk'

# Photos whose board shows another position than their name says.
SHOWS = {'p2-5': 3, 'p3-5': 2, 'p4-4': 5, 'p4-5': 5}   # these two look swapped at naming

def position(name):
    """Which FEN a photo shows."""
    return SHOWS.get(name, int(name[1:name.index('-')]))

# The videos: Morphy's "Opera game" played on the board, filmed (a slow circle
# around it) at each of these points. Training data only — the photos above
# stay the test.
VIDEO_FEN = {
    'v01': 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
    'v02': 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R',
    'v03': 'rn1qkbnr/ppp2ppp/3p4/4P3/4P3/5b2/PPP2PPP/RNBQKB1R',
    'v04': 'rn1qkb1r/ppp2ppp/5n2/4p3/2B1P3/5Q2/PPP2PPP/RNB1K2R',
    'v05': 'rn2kb1r/pp2qppp/2p2n2/4p3/2B1P3/1QN5/PPP2PPP/R1B1K2R',
    'v06': 'rn2kb1r/p3qppp/5n2/1p2p1B1/2B1P3/1Q6/PPP2PPP/R3K2R',
    'v07': '3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R',
    'v08': '4kb1r/p2r1ppp/4qn2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR4',
    'v09': '1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4',
    'v10': '1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5',
}

def grid(pos):
    """grid[file][rank] -> '.', 'P', 'p', ... (file 0 = a, rank 0 = rank 1)."""
    return grid_fen(FEN[pos])

def grid_fen(fen):
    g = [['.'] * 8 for _ in range(8)]
    for r, row in enumerate(fen.split('/')):
        f = 0
        for ch in row:
            if ch.isdigit(): f += int(ch)
            else: g[f][7 - r] = ch; f += 1
    return g

def photos():
    """Photo names (no extension) found in PHOTOS, sorted."""
    return sorted(os.path.splitext(os.path.basename(p))[0] for p in glob.glob(os.path.join(PHOTOS, 'p[0-9]*-[0-9].jpg')))

def path(name): return os.path.join(PHOTOS, name + '.jpg')
def out(name): return os.path.join(OUT, name)
