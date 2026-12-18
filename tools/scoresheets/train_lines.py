"""Train the table-line network on gen_sheet.py's practice sheets (dev only).

  python train_lines.py <out_dir> <data.npz> [...] [--epochs N]

A small U-Net (3x3 convolutions, max-pool, nearest upsampling, about 60k
weights) so js can run it without a library. Input: the photo in grey at
704 x 384, scaled by its own mean / spread. Output: 2 maps (horizontal and
vertical printed table rules). Writes <out_dir>/sheet-lines.bin (float32, in
the order js reads them) and sheet-lines.json (shapes).
"""
import sys, os, json, time, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
torch.manual_seed(0); np.random.seed(0)
dev = 'cuda' if torch.cuda.is_available() else 'cpu'
CH = [8, 16, 24, 32]


def cb(i, o): return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.ReLU(), nn.Conv2d(o, o, 3, padding=1), nn.ReLU())


class Net(nn.Module):
    def __init__(s):
        super().__init__()
        a, b, c, d = CH
        s.e1, s.e2, s.e3, s.e4 = cb(1, a), cb(a, b), cb(b, c), cb(c, d)
        s.d3, s.d2, s.d1 = cb(d + c, c), cb(c + b, b), cb(b + a, a)
        s.head = nn.Conv2d(a, 2, 1)

    def forward(s, x):
        e1 = s.e1(x); e2 = s.e2(F.max_pool2d(e1, 2)); e3 = s.e3(F.max_pool2d(e2, 2)); e4 = s.e4(F.max_pool2d(e3, 2))
        u = lambda t: F.interpolate(t, scale_factor=2, mode='nearest')
        d3 = s.d3(torch.cat([u(e4), e3], 1)); d2 = s.d2(torch.cat([u(d3), e2], 1)); d1 = s.d1(torch.cat([u(d2), e1], 1))
        return s.head(d1)


def norm(x):   # x: (n, h, w) float
    m = x.mean((1, 2), keepdims=True); sd = x.std((1, 2), keepdims=True) + 1e-3
    return (x - m) / sd


def export(net, out):
    ws = []; shapes = []
    for name, p in net.state_dict().items():
        ws.append(p.detach().cpu().numpy().astype(np.float32).ravel()); shapes.append([name, list(p.shape)])
    np.concatenate(ws).tofile(os.path.join(out, 'sheet-lines.bin'))
    json.dump({'channels': CH, 'params': shapes}, open(os.path.join(out, 'sheet-lines.json'), 'w'))


if __name__ == '__main__':
    out = sys.argv[1]; files = [a for a in sys.argv[2:] if a.endswith('.npz')]
    epochs = int(sys.argv[sys.argv.index('--epochs') + 1]) if '--epochs' in sys.argv else 30
    os.makedirs(out, exist_ok=True)
    Xs, Ys = [], []
    for f in files:
        d = np.load(f); Xs.append(d['X']); Ys.append(d['Y'])
    X = np.concatenate(Xs); Y = np.concatenate(Ys)
    n = len(X); nv = max(50, n // 20)
    idx = np.random.permutation(n); va, tr = idx[:nv], idx[nv:]
    net = Net().to(dev)
    print('params', sum(p.numel() for p in net.parameters()), 'train', len(tr))
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=epochs * (len(tr) // 8 + 1))
    pw = torch.tensor([8.0, 8.0], device=dev).view(1, 2, 1, 1)

    def batch(ids, aug):
        x = X[ids].astype(np.float32); y = Y[ids].astype(np.float32)
        if aug:
            if np.random.random() < 0.5: x = x[:, :, ::-1]; y = y[:, :, :, ::-1]
            x = x * np.random.uniform(0.7, 1.3) + np.random.uniform(-30, 30)
        x = norm(x)
        return torch.from_numpy(np.ascontiguousarray(x[:, None])).to(dev), torch.from_numpy(np.ascontiguousarray(y)).to(dev)

    best = 1e9
    for ep in range(epochs):
        net.train(); t0 = time.time(); np.random.shuffle(tr); tl = 0
        for k in range(0, len(tr), 8):
            x, y = batch(tr[k:k + 8], True)
            o = net(x)
            loss = F.binary_cross_entropy_with_logits(o, y, pos_weight=pw)
            p = torch.sigmoid(o); dice = 1 - (2 * (p * y).sum((2, 3)) + 1) / (p.sum((2, 3)) + y.sum((2, 3)) + 1)
            loss = loss + dice.mean()
            opt.zero_grad(); loss.backward(); opt.step(); sched.step(); tl += loss.item()
        net.eval(); vl = 0; inter = uni = 0
        with torch.no_grad():
            for k in range(0, nv, 8):
                x, y = batch(va[k:k + 8], False); o = net(x)
                vl += F.binary_cross_entropy_with_logits(o, y, pos_weight=pw).item()
                pr = (o > 0).float(); inter += (pr * y).sum().item(); uni += ((pr + y) > 0).float().sum().item()
        iou = inter / max(1, uni)
        print(f'ep {ep} train {tl / (len(tr) / 8):.3f} val {vl / (nv / 8):.3f} IoU {iou:.3f} {time.time() - t0:.0f}s', flush=True)
        if vl < best:
            best = vl; torch.save(net.state_dict(), os.path.join(out, 'net.pt')); export(net, out)
