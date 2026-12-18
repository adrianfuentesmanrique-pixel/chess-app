"""Per-ply log-probs for whole sheets: python dump_lp.py <cells.pt> <boxes_dir> <out_dir> [names...]"""
import sys, os, glob, json, numpy as np, torch
from train_cells import Net, norm
net = Net(); net.load_state_dict(torch.load(sys.argv[1], map_location='cpu')); net.eval()
bd, out = sys.argv[2], sys.argv[3]; os.makedirs(out, exist_ok=True)
names = sys.argv[4:] or [os.path.basename(f)[:-4] for f in glob.glob(os.path.join(bd, 'sheet-*.npz'))]
for nm in names:
    B = np.load(os.path.join(bd, nm + '.npz'))['boxes']          # t,35,2,56,160
    X = np.concatenate([B[t].reshape(70, 56, 160) for t in range(len(B))])   # ply order
    with torch.no_grad(): lp = net(norm(torch.from_numpy(X)[:, None])).permute(0, 2, 1).numpy()
    json.dump(np.round(lp, 3).tolist(), open(os.path.join(out, nm + '.json'), 'w'))
print(len(names), 'sheets')
