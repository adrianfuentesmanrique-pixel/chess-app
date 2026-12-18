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

import os
CH = [3, 32, 48, 64, 96, 128] if os.environ.get('WIDE') else [3, 24, 32, 48, 64, 96]
REP = int(os.environ.get('REP', 3))      # passes over the renders before fine-tuning
FT = int(os.environ.get('FT', 3000))     # fine-tune steps per held-out position

class Small(nn.Module):
    def __init__(s):
        super().__init__()
        ch = CH
        s.convs = nn.ModuleList([nn.Conv2d(ch[i], ch[i + 1], 3, padding=1) for i in range(5)])
        s.bns = nn.ModuleList([nn.BatchNorm2d(ch[i + 1]) for i in range(5)])
        s.fc = nn.Linear(ch[-1], 13)
    def forward(s, x):
        for i, (c, b) in enumerate(zip(s.convs, s.bns)):
            x = F.relu(b(c(x)))
            if i < 4: x = F.max_pool2d(x, 2)      # 96x48 -> 6x3
        return s.fc(x.mean((2, 3)))

SIZE = tuple(int(v) for v in os.environ.get('SIZE', '96x48').split('x'))   # what the net sees (h, w)
def norm(x): return (F.interpolate(x, size=SIZE, mode='bilinear', align_corners=False) - T.MEAN) / T.STD
T.norm = norm
if os.environ.get('NOTTA'):   # the app reads each square once, not also mirrored
    def predict(m, x):
        m.eval(); o = []
        with torch.no_grad():
            for k in range(0, len(x), 256): o.append(m(norm(T.tens(x[k:k + 256]))).argmax(1).cpu().numpy())
        return np.concatenate(o)
    T.predict = predict
T.net = lambda: Small()

def export(m, path):
    """Weights for js/board-photo.js: [n layers, input h, input w, channels..., then per conv
    w,b with batch-norm folded in, then fc w,b], float32 little-endian."""
    m = m.cpu().eval(); parts = [np.array([len(m.convs), SIZE[0], SIZE[1]] + CH, np.float32)]
    for c, b in zip(m.convs, m.bns):
        k = (b.weight / torch.sqrt(b.running_var + b.eps)).detach()
        parts.append((c.weight.detach() * k.view(-1, 1, 1, 1)).numpy().ravel())
        parts.append(((c.bias.detach() - b.running_mean) * k + b.bias.detach()).numpy().ravel())
    parts.append(m.fc.weight.detach().numpy().ravel()); parts.append(m.fc.bias.detach().numpy().ravel())
    np.concatenate(parts).astype('<f4').tofile(path)

if __name__ == '__main__' and '--export' in sys.argv:
    # the model the app ships: renders, then fine-tuned on EVERY photo
    dev = T.dev; torch.manual_seed(0); np.random.seed(0)
    m = T.train(Small().to(dev), [(T.RX, T.RY, 128, True)], REP * len(T.RY) // 128, 2e-3)
    m = T.train(m, [(T.X, T.Y, 64, False), (T.RX, T.RY, 64, True)], FT, 1e-3)
    torch.save(m.state_dict(), out('board_net.pt'))
    export(m, out('board-net.bin'))
    print('exported', out('board-net.bin'), sum(p.numel() for p in m.parameters()), 'weights')
elif __name__ == '__main__':
    dev = T.dev; torch.manual_seed(0); np.random.seed(0)
    t0 = time.time()
    base = T.train(Small().to(dev), [(T.RX, T.RY, 128, True)], REP * len(T.RY) // 128, 2e-3)
    torch.save(base.state_dict(), out('small_render.pt'))
    print(f'renders done {time.time() - t0:.0f}s', flush=True)
    allp, ally, allg = [], [], []
    for pos in sorted(set(T.P)):
        tr = T.P != pos
        m = Small().to(dev); m.load_state_dict(torch.load(out('small_render.pt')))
        m = T.train(m, [(T.X[tr], T.Y[tr], 64, False), (T.RX, T.RY, 64, True)], FT, 1e-3)
        te = T.P == pos
        allp.append(T.predict(m, T.X[te])); ally.append(T.Y[te]); allg.append(T.G[te])
        print('position', pos, flush=True)
    rows, acc, whole = T.score(np.concatenate(allp), np.concatenate(ally), np.concatenate(allg))
    print(f'net {CH} size {SIZE} tta {not os.environ.get("NOTTA")} rep {REP} ft {FT}: {sum(p.numel() for p in base.parameters())} weights: {100 * acc:.1f}% of squares, {whole}/{len(rows)} whole positions')
    print(' '.join(f'{p}:{r}' for p, r in rows))
