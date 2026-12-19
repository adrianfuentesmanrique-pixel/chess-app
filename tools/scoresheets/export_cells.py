"""Pack the move reader for the app: python export_cells.py <cells.pt> <out.bin>
(SHEET_NET=small for the phone-sized one). Each conv's BatchNorm is folded into
its weights, so js/sheet-net.js only does conv + bias + relu. Order: the six 2-D
convs (w, b), then s1, s2, s3, o (w, b). float32 little-endian."""
import sys, numpy as np, torch
from train_cells import Net, WID
net = Net(); net.load_state_dict(torch.load(sys.argv[1], map_location='cpu')); net.eval()
parts = []
for blk in [m for m in net.f if isinstance(m, torch.nn.Sequential)]:
    conv, bn = blk[0], blk[1]
    s = (bn.weight / torch.sqrt(bn.running_var + bn.eps)).detach()
    parts += [(conv.weight.detach() * s[:, None, None, None]), (bn.bias - bn.running_mean * s).detach()]
for c in (net.s1, net.s2, net.s3, net.o): parts += [c.weight.detach(), c.bias.detach()]
a = np.concatenate([p.numpy().astype('<f4').ravel() for p in parts])
a.tofile(sys.argv[2]); print(WID, a.size, 'weights')
