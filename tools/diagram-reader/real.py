"""Score the diagram reader on real book diagrams (dev only).

The diagrams are the board pictures inside two of Adrian's endgame books
(extracted to C:\\Users\\Adrian\\DiagramTrain\\real by page). There is no
hand-made answer sheet, so each reading is compared with the NEAREST position
among the book's own PGN (every [FEN] tag): distance 0 = read exactly. A
diagram of a position that is not a [FEN] tag (one from inside a game) can
only score > 0, so the share at 0 is a floor, not the true accuracy.

  python real.py <model_dir> [dv|he] [N]
"""
import sys, os, re, glob, json, numpy as np, cv2, torch
from train import Net, norm
from grid import find_grid, cut

R = r'C:\Users\Adrian\DiagramTrain\real'
PGN = {'dv': "1. Dvoretsky's Endgame Manual FastTrack Edition.pgn", 'he': '3. Mastering Endgame Strategy [Everyman 2013] - Hellsten Johan.pgn'}
CLS = '.PNBRQKpnbrqk'

def fen_grid(f):
    g = []
    for row in f.split('/'):
        r = ''
        for ch in row: r += '.' * int(ch) if ch.isdigit() else ch
        g.append(r)
    return ''.join(g)

def book_fens(tag):
    t = open(os.path.join(r'C:\Users\Adrian\ChessPuzzleImport', PGN[tag]), encoding='latin-1').read()
    return sorted({fen_grid(m.split()[0]) for m in re.findall(r'\[FEN "([^"]+)"\]', t)})

if __name__ == '__main__':
    mdir, tag = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'dv'
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 400
    m = Net(); m.load_state_dict(torch.load(os.path.join(mdir, 'diagram-net.pt'), map_location='cpu')); m.eval()
    F = book_fens(tag); FA = np.array([[c for c in f] for f in F])
    files = sorted(glob.glob(os.path.join(R, tag + '_*.png')))[:n]
    dist, nofind, ex = [], 0, []
    for f in files:
        im = cv2.imread(f)
        c = find_grid(im)
        if c is None: nofind += 1; continue
        cells = cut(im, c)
        with torch.no_grad(): p = m(torch.tensor(norm(cells.reshape(64, 32, 32)))).argmax(1).numpy()
        s = np.array([CLS[k] for k in p])
        d = (FA != s[None, :]).sum(1); k = d.argmin(); dist.append(int(d[k]))
        if len(ex) < 12 and d[k] > 0: ex.append((os.path.basename(f), int(d[k]), [f'{"abcdefgh"[i % 8]}{8 - i // 8} {F[k][i]}->{s[i]}' for i in range(64) if F[k][i] != s[i]][:6]))
    dist = np.array(dist)
    print(f'{tag}: {len(files)} diagrams, grid not found {nofind}; nearest book position at distance 0: {(dist == 0).mean() * 100:.1f}%, <=1: {(dist <= 1).mean() * 100:.1f}%, <=2: {(dist <= 2).mean() * 100:.1f}%')
    print('distances', np.bincount(dist)[:10])
    for e in ex: print(e)
