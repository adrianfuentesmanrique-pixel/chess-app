"""Top-k of the right move among legal moves, with the true game so far: python topk.py <cells.pt>"""
import sys, numpy as np, torch
from train_cells import Net, norm, real_set, variants, ctc_scores
net = Net(); net.load_state_dict(torch.load(sys.argv[1], map_location='cpu')); net.eval()
X, P = real_set('C:/Users/Adrian/SheetTrain')
with torch.no_grad(): lp = net(norm(torch.from_numpy(X)[:, None]))
per = {}
for j, (nm, p) in enumerate(P):
    vs = [sorted(variants(m)) for m in p['legal']]; flat = [v for vv in vs for v in vv]
    sc = ctc_scores(lp[j].T, flat); k = 0; best = []
    for vv in vs: best.append(sc[k:k + len(vv)].max().item()); k += len(vv)
    rank = sorted(range(len(best)), key=lambda i: -best[i]).index(p['legal'].index(p['san']))
    per.setdefault(nm, []).append(rank)
allr = [r for v in per.values() for r in v]
for nm, v in list(per.items()) + [('ALL', allr)]:
    v = np.array(v); print(f'{nm:9s} top1 {np.mean(v<1):.2f} top3 {np.mean(v<3):.2f} top5 {np.mean(v<5):.2f}  n={len(v)}')
