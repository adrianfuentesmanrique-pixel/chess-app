"""Teach the reader real handwriting: synthetic batches mixed with checked real boxes.
  python finetune.py <start.pt> <out.pt> [--hold sheet-18,...] [--epochs N]
Real labels are the move's spelling the current net finds likeliest (re-picked each epoch).
Prints top-1/top-3 (true game so far) on the held-out sheets.
"""
import sys, glob, numpy as np, torch, torch.nn as nn, cv2
from train_cells import Net, norm, real_set, variants, ctc_scores, enc

D = 'C:/Users/Adrian/SheetTrain'
dev = 'cuda'
start, out = sys.argv[1], sys.argv[2]
hold = sys.argv[sys.argv.index('--hold') + 1].split(',') if '--hold' in sys.argv else []
ep = int(sys.argv[sys.argv.index('--epochs') + 1]) if '--epochs' in sys.argv else 6
net = Net().to(dev); net.load_state_dict(torch.load(start)); 
RX, RP = real_set(D)
tr = [i for i, (n, _) in enumerate(RP) if n not in hold]; te = [i for i, (n, _) in enumerate(RP) if n in hold]
if '--split' in sys.argv:   # sheet:K  first K plies of that sheet are 'confirmed by the user' (train), the rest test
    sn, K = sys.argv[sys.argv.index('--split') + 1].split(':'); K = int(K)
    first = [i for i, (n, _) in enumerate(RP) if n == sn]
    tr = [i for i, (n, _) in enumerate(RP) if n not in hold and n != sn] + first[:K]; te = first[K:]
z = np.load(f'{D}/c1.npz'); z2 = np.load(f'{D}/c2.npz')
SX = np.concatenate([z['x'], z2['x']]); SY = list(z['y']) + list(z2['y'])


@torch.no_grad()
def ranks(idx):
    net.eval(); lp = net(norm(torch.from_numpy(RX[idx])[:, None]).to(dev)).cpu(); res = []; lab = []
    for j, i in enumerate(idx):
        p = RP[i][1]; vs = [sorted(variants(m)) for m in p['legal']]; flat = [v for vv in vs for v in vv]
        sc = ctc_scores(lp[j].T, flat); k = 0; best = []; bv = []
        for vv in vs:
            s = sc[k:k + len(vv)]; best.append(s.max().item()); bv.append(vv[int(s.argmax())]); k += len(vv)
        t = p['legal'].index(p['san'])
        res.append(sorted(range(len(best)), key=lambda q: -best[q]).index(t)); lab.append(bv[t])
    net.train()
    if '--last' in sys.argv:
        for m in net.modules():
            if isinstance(m, nn.BatchNorm2d): m.eval()
    return np.array(res), lab


def aug(img, r):
    h, w = img.shape
    M = cv2.getRotationMatrix2D((w / 2, h / 2), r.normal(0, 2), r.uniform(0.9, 1.1))
    M[:, 2] += r.normal(0, [4, 2])
    img = cv2.warpAffine(img, M, (w, h), borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    img = img * r.uniform(0.8, 1.2) + r.normal(0, 15)
    if r.random() < 0.3: img = cv2.GaussianBlur(img, (0, 0), r.uniform(0.5, 1.2))
    return np.clip(img, 0, 255).astype(np.uint8)


def report(tag):
    if not te: return
    rk, _ = ranks(te)
    print(f'{tag}: held-out top1 {np.mean(rk < 1):.2f} top3 {np.mean(rk < 3):.2f} top5 {np.mean(rk < 5):.2f} (n={len(rk)})', flush=True)


report('before')
params = net.o.parameters() if '--last' in sys.argv else net.parameters()
if '--last' in sys.argv:
    for m in net.modules():
        if isinstance(m, nn.BatchNorm2d): m.eval()
opt = torch.optim.AdamW(params, 3e-3 if '--last' in sys.argv else 3e-4, weight_decay=1e-4)
ctc = nn.CTCLoss(blank=0, zero_infinity=True)
r = np.random.default_rng(0)
for e in range(ep):
    _, lab = ranks(tr)                       # spelling per real box, re-picked
    for it in range(300):
        ri = r.choice(len(tr), 48); si = r.choice(len(SX), 0 if '--last' in sys.argv and '--own' in sys.argv else 80)
        xs = [aug(RX[tr[k]], r) for k in ri] + [SX[k] for k in si]
        ys = [lab[k] for k in ri] + [SY[k] for k in si]
        x = norm(torch.from_numpy(np.array(xs))[:, None].to(dev))
        lp = net(x).permute(2, 0, 1)
        tg = [torch.tensor(enc(s), dtype=torch.long) for s in ys]
        loss = ctc(lp, torch.cat(tg).to(dev), torch.full((len(ys),), lp.shape[0], dtype=torch.long), torch.tensor([len(t) for t in tg]))
        opt.zero_grad(); loss.backward(); opt.step()
    report(f'epoch {e + 1}')
torch.save(net.state_dict(), out)
