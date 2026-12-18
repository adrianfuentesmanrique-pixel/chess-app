"""Train the square recogniser on the Blender renders, then score it on the
real photos (the photos are never trained on in test A).

  A. renders only            -> every photo
  B. renders, then fine-tuned on the photos of the OTHER positions
     (leave-one-position-out, as evaluate.py) -> the held-out position

Needs out/render_squares.npz (renders.py) and out/boards.json (find_boards.py).
Usage: python train_render.py [--epochs N] [--picked]
  --picked: cut each photo with the focal length focal_pick.py chose for it
            (label-free), and reuse out/render_model.pt instead of retraining A.
"""
import cv2, numpy as np, json, sys, time
import torch, torch.nn as nn, torch.nn.functional as F, torchvision
import torchvision.transforms.functional as TF
from common import photos, path, out, grid, position, CLS
from crops import square_crops

torch.manual_seed(0); np.random.seed(0)
dev = 'cuda'
PICKED = json.load(open(out('focal_picks.json'))) if '--picked' in sys.argv else {}
EPOCHS = int(sys.argv[sys.argv.index('--epochs') + 1]) if '--epochs' in sys.argv else 4

# ── data ──
R = np.load(out('render_squares.npz')); RX, RY = R['X'], R['Y'].astype(int)
print('render squares', len(RY), flush=True)
boards = json.load(open(out('boards.json')))
X, Y, G = [], [], []
for f in photos():
    if boards.get(f) is None: continue
    im = cv2.imread(path(f))
    c, _ = square_crops(im, np.array(boards[f]), PICKED[f] * max(im.shape[:2]) if f in PICKED else None)
    g = grid(position(f))
    for i in range(8):
        for j in range(8): X.append(c[i, j]); Y.append(CLS.index(g[i][j])); G.append(f)
X, Y, G = np.array(X), np.array(Y), np.array(G)
P = np.array([4 if position(g) == 5 else position(g) for g in G])

MEAN = torch.tensor([0.485, 0.456, 0.406], device=dev).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225], device=dev).view(1, 3, 1, 1)
def tens(x): return torch.tensor(x[..., ::-1].copy(), dtype=torch.float32, device=dev).permute(0, 3, 1, 2) / 255
def norm(x): return (F.interpolate(x, size=(128, 64), mode='bilinear', align_corners=False) - MEAN) / STD

def augment(x, strong):
    n = x.shape[0]
    x = x * (0.6 + 0.8 * torch.rand(n, 1, 1, 1, device=dev)) * (0.85 + 0.3 * torch.rand(n, 3, 1, 1, device=dev))
    x = x + 0.15 * (torch.rand(n, 1, 1, 1, device=dev) - 0.5)
    if strong:   # a render is too clean: phone blur, noise, contrast, saturation
        m = x.mean((1, 2, 3), keepdim=True)
        x = m + (x - m) * (0.6 + 0.8 * torch.rand(n, 1, 1, 1, device=dev))
        g = x.mean(1, keepdim=True); x = g + (x - g) * (0.5 + 0.9 * torch.rand(n, 1, 1, 1, device=dev))
        x = TF.gaussian_blur(x, 5, float(np.random.uniform(0.1, 1.6)))
        x = x + torch.randn_like(x) * 0.04 * torch.rand(n, 1, 1, 1, device=dev)
    flip = torch.rand(n, device=dev) < 0.5
    x[flip] = x[flip].flip(3)
    th = torch.zeros(n, 2, 3, device=dev)
    s = 0.9 + 0.2 * torch.rand(n, device=dev)
    th[:, 0, 0] = s; th[:, 1, 1] = s
    th[:, :, 2] = 0.12 * (torch.rand(n, 2, device=dev) - 0.5)
    return F.grid_sample(x.clamp(0, 1), F.affine_grid(th, x.shape, align_corners=False), padding_mode='border', align_corners=False)

def net():
    m = torchvision.models.mobilenet_v3_small(weights='DEFAULT')
    m.classifier[3] = nn.Linear(m.classifier[3].in_features, 13)
    return m

def train(m, sets, steps, lr):
    """sets: [(X uint8 on CPU, Y, share of each batch, strong augment)]"""
    opt = torch.optim.AdamW(m.parameters(), lr, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps)
    m.train()
    for _ in range(steps):
        xs, ys = [], []
        for x, y, k, strong in sets:
            b = np.random.randint(0, len(y), k)
            xs.append(augment(tens(x[b]), strong)); ys.append(torch.tensor(y[b], device=dev))
        loss = F.cross_entropy(m(norm(torch.cat(xs))), torch.cat(ys), label_smoothing=0.05)
        opt.zero_grad(); loss.backward(); opt.step(); sched.step()
    return m

def predict(m, x):
    m.eval(); out_ = []
    with torch.no_grad():
        for k in range(0, len(x), 256):
            xt = tens(x[k:k + 256])
            out_.append((F.softmax(m(norm(xt)), 1) + F.softmax(m(norm(xt.flip(3))), 1)).argmax(1).cpu().numpy())
    return np.concatenate(out_)

def score(pr, yt, groups):
    rows = []
    for ph in sorted(set(groups)):
        k = groups == ph
        rows.append((ph, int((pr[k] == yt[k]).sum())))
    tot = sum(r for _, r in rows)
    return rows, tot / (64 * len(rows)), sum(r == 64 for _, r in rows)

if __name__ == '__main__':
    # ── A: renders only ──
    t0 = time.time()
    steps = EPOCHS * len(RY) // 128
    if PICKED:
        base = net().to(dev); base.load_state_dict(torch.load(out('render_model.pt')))
    else:
        base = train(net().to(dev), [(RX, RY, 128, True)], steps, 1e-3)
        torch.save(base.state_dict(), out('render_model.pt'))
    pr = predict(base, X)
    rowsA, accA, wholeA = score(pr, Y, G)
    print(f'A. renders only ({time.time() - t0:.0f}s): {100 * accA:.1f}% of squares, {wholeA}/{len(rowsA)} whole positions', flush=True)
    print('  ', ' '.join(f'{p}:{r}' for p, r in rowsA))
    # what it confuses most, on the photos
    conf = {}
    for p_, y_ in zip(pr, Y):
        if p_ != y_: conf[f'{CLS[y_]}->{CLS[p_]}'] = conf.get(f'{CLS[y_]}->{CLS[p_]}', 0) + 1
    print('   most confused:', sorted(conf.items(), key=lambda kv: -kv[1])[:10], flush=True)

    # ── B: fine-tuned on the other positions' photos ──
    allp, ally, allg = [], [], []
    for pos in sorted(set(P)):
        tr = P != pos
        m = net().to(dev); m.load_state_dict(torch.load(out('render_model.pt')))
        m = train(m, [(X[tr], Y[tr], 64, False), (RX, RY, 64, True)], 1500, 3e-4)
        te = P == pos
        allp.append(predict(m, X[te])); ally.append(Y[te]); allg.append(G[te])
    rowsB, accB, wholeB = score(np.concatenate(allp), np.concatenate(ally), np.concatenate(allg))
    print(f'B. renders + fine-tune on the other positions: {100 * accB:.1f}% of squares, {wholeB}/{len(rowsB)} whole positions')
    print('  ', ' '.join(f'{p}:{r}' for p, r in rowsB))
    json.dump({'A': rowsA, 'B': rowsB}, open(out('render_result_picked.json' if PICKED else 'render_result.json'), 'w'))
