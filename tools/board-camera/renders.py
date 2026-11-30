"""Cut the 64 squares out of every Blender render (render/scene.py) into
out/render_squares.npz, labelled from each render's FEN.

Every occupied square is kept, and one empty square in three: empties are most
of a board and the easiest class. Usage: python renders.py
"""
import cv2, numpy as np, json, glob, os, random
from common import out, grid_fen, CLS
from crops import square_crops

random.seed(0)
X, Y = [], []
files = sorted(glob.glob(out(os.path.join('render', 'r*.json'))))
for k, jf in enumerate(files):
    j = json.load(open(jf))
    img = cv2.imread(jf[:-5] + '.jpg')
    if img is None: continue
    H = cv2.getPerspectiveTransform(np.float32([[0, 0], [8, 0], [8, 8], [0, 8]]), np.float32(j['corners'])).astype(np.float64)
    c, _ = square_crops(img, H, j['f'])
    g = grid_fen(j['fen'])
    for i in range(8):
        for r in range(8):
            if g[i][r] == '.' and random.random() > 1 / 3: continue
            X.append(c[i, r]); Y.append(CLS.index(g[i][r]))
    if k % 500 == 0: print(k, len(Y), flush=True)
np.savez(out('render_squares.npz'), X=np.array(X, np.uint8), Y=np.array(Y, np.uint8))
print('renders', len(files), 'squares', len(Y), 'per class', np.bincount(Y, minlength=13).tolist())
