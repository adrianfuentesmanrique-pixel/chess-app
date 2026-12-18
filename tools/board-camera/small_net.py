"""Can a network small enough for plain JavaScript read real-board photos?
(dev only). Same test as train_render.py's B — pretrain on the Blender
renders, fine-tune on the other positions' photos, score the held-out
position — but with a ~100k-weight net on grey-and-colour 96x48 cuts
instead of MobileNetV3 (2.5M weights, too slow without a library).

  BOARD_PHOTOS=...\\all python small_net.py [--epochs N]
"""
import sys, time, json, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.argv += []   # train_render reads --epochs / --picked itself
import train_render as T    # loads the photos (X, Y, G, P) and the renders (RX, RY)
from common import out

class Small(nn.Module):
    def __init__(s):
        super().__init__()
        ch = [3, 24, 32, 48, 64, 96]
        s.convs = nn.ModuleList([nn.Conv2d(ch[i], ch[i + 1], 3, padding=1) for i in range(5)])
        s.bns = nn.ModuleList([nn.BatchNorm2d(ch[i + 1]) for i in range(5)])
        s.fc = nn.Linear(96, 13)
    def forward(s, x):
        for i, (c, b) in enumerate(zip(s.convs, s.bns)):
            x = F.relu(b(c(x)))
            if i < 4: x = F.max_pool2d(x, 2)      # 96x48 -> 6x3
        return s.fc(x.mean((2, 3)))

def norm(x): return (F.interpolate(x, size=(96, 48), mode='bilinear', align_corners=False) - T.MEAN) / T.STD
T.norm = norm
T.net = lambda: Small()

if __name__ == '__main__':
    dev = T.dev; torch.manual_seed(0); np.random.seed(0)
    t0 = time.time()
    base = T.train(Small().to(dev), [(T.RX, T.RY, 128, True)], 3 * len(T.RY) // 128, 2e-3)
    torch.save(base.state_dict(), out('small_render.pt'))
    print(f'renders done {time.time() - t0:.0f}s', flush=True)
    allp, ally, allg = [], [], []
    for pos in sorted(set(T.P)):
        tr = T.P != pos
        m = Small().to(dev); m.load_state_dict(torch.load(out('small_render.pt')))
        m = T.train(m, [(T.X[tr], T.Y[tr], 64, False), (T.RX, T.RY, 64, True)], 3000, 1e-3)
        te = T.P == pos
        allp.append(T.predict(m, T.X[te])); ally.append(T.Y[te]); allg.append(T.G[te])
        print('position', pos, flush=True)
    rows, acc, whole = T.score(np.concatenate(allp), np.concatenate(ally), np.concatenate(allg))
    print(f'small net: {100 * acc:.1f}% of squares, {whole}/{len(rows)} whole positions')
    print(' '.join(f'{p}:{r}' for p, r in rows))
