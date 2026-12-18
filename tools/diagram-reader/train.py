"""Train the general diagram reader on gen.py's squares (dev only).

A small network (three 3x3 convolution blocks and one dense layer, about
25k weights) so the app can run it in plain JavaScript, without any library:
js/diagram-net.js does the same arithmetic. Input: one 32x32 grey square,
scaled by its own board's brightness (see norm()), output: one of 13 classes
('.PNBRQKpnbrqk').

  python train.py <out_dir> <data.npz> [<data.npz> ...] [--epochs N]

Writes <out_dir>/diagram-net.bin (float32 weights, the order js reads them)
and <out_dir>/diagram-net.json (shapes).
"""
import sys, os, json, time, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
torch.manual_seed(0); np.random.seed(0)
dev = 'cuda' if torch.cuda.is_available() else 'cpu'

class Net(nn.Module):
    def __init__(s):
        super().__init__()
        s.c1 = nn.Conv2d(1, 16, 3, padding=1); s.c2 = nn.Conv2d(16, 32, 3, padding=1)
        s.c3 = nn.Conv2d(32, 48, 3, padding=1); s.c4 = nn.Conv2d(48, 64, 3, padding=1)
        s.fc = nn.Linear(64, 13)
    def forward(s, x):
        x = F.max_pool2d(F.relu(s.c1(x)), 2)      # 16x16
        x = F.max_pool2d(F.relu(s.c2(x)), 2)      # 8x8
        x = F.max_pool2d(F.relu(s.c3(x)), 2)      # 4x4
        x = F.relu(s.c4(x))                       # 4x4
        x = x.mean((2, 3))                        # global average
        return s.fc(x)

def norm(X):
    """Per board: brightness to mean 0, spread 1 (the app does the same per board)."""
    X = X.astype(np.float32).reshape(-1, 64, 32, 32)
    m = X.mean((1, 2, 3), keepdims=True); sd = X.std((1, 2, 3), keepdims=True) + 1e-3
    return ((X - m) / sd).reshape(-1, 1, 32, 32)

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    EPOCHS = int(sys.argv[sys.argv.index('--epochs') + 1]) if '--epochs' in sys.argv else 6
    out, files = args[0], [a for a in args[1:] if a.endswith('.npz')]
    os.makedirs(out, exist_ok=True)
    X = np.concatenate([np.load(f)['X'] for f in files]); Y = np.concatenate([np.load(f)['Y'] for f in files]).astype(np.int64)
    print('squares', len(Y), np.bincount(Y, minlength=13), flush=True)
    # kept as bytes; each batch is scaled by its own board's brightness on the fly (= norm())
    Xb = torch.tensor(X).view(-1, 1, 32, 32); Yt = torch.tensor(Y)
    bf = X.reshape(-1, 64 * 32 * 32)
    BM = torch.tensor(np.array([b.mean() for b in bf], np.float32)); BS = torch.tensor(np.array([b.std() for b in bf], np.float32) + 1e-3)
    def batch(idx):
        x = Xb[idx].float(); bi = idx // 64
        return ((x - BM[bi].view(-1, 1, 1, 1)) / BS[bi].view(-1, 1, 1, 1))
    nval = 64 * 200; ntr = len(Yt) - nval
    Xv, Yv = batch(torch.arange(ntr, len(Yt))).to(dev), Yt[ntr:].to(dev)
    m = Net().to(dev); print('weights', sum(p.numel() for p in m.parameters()))
    opt = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=1e-4)
    steps = EPOCHS * ((ntr + 255) // 256)
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=steps)
    for ep in range(EPOCHS):
        t0 = time.time(); m.train(); perm = torch.randperm(ntr)
        for k in range(0, ntr, 256):
            b = perm[k:k + 256]; x = batch(b).to(dev); y = Yt[b].to(dev)
            if True:   # small shifts: a finder is never exact
                dx, dy = np.random.randint(-2, 3, 2); x = torch.roll(x, (int(dy), int(dx)), (2, 3))
            loss = F.cross_entropy(m(x), y, label_smoothing=.02)
            opt.zero_grad(); loss.backward(); opt.step(); sch.step()
        m.eval()
        with torch.no_grad(): pv = torch.cat([m(Xv[i:i + 4096]).argmax(1) for i in range(0, len(Xv), 4096)])
        acc = (pv == Yv).float().mean().item(); boards = (pv == Yv).view(-1, 64).all(1).float().mean().item()
        print(f'epoch {ep + 1}: loss {loss.item():.3f}  practice squares {acc * 100:.2f}%  whole boards {boards * 100:.1f}%  ({time.time() - t0:.0f}s)', flush=True)
    torch.save(m.state_dict(), os.path.join(out, 'diagram-net.pt'))
    # weights for js: conv as [out][in][ky][kx], dense as [out][in], each followed by its bias
    parts, shapes = [], []
    for name in ['c1', 'c2', 'c3', 'c4', 'fc']:
        l = getattr(m, name); parts += [l.weight.detach().cpu().numpy().ravel(), l.bias.detach().cpu().numpy().ravel()]
        shapes.append([name, list(l.weight.shape)])
    np.concatenate(parts).astype('<f4').tofile(os.path.join(out, 'diagram-net.bin'))
    json.dump({'classes': '.PNBRQKpnbrqk', 'cell': 32, 'layers': shapes}, open(os.path.join(out, 'diagram-net.json'), 'w'))
    print('saved', os.path.getsize(os.path.join(out, 'diagram-net.bin')), 'bytes')
