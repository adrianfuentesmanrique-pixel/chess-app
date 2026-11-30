"""The photos carry no lens data (stripped when sent; some are crops), so the
focal length the square cuts assume can be wrong — on a top-down shot the cuts
then miss the pieces. Here: for each photo, try a range of focal lengths and
keep the one the recogniser (out/render_model.pt, trained on renders only) is
most sure about. No labels are used to choose; they only score the result.

Usage: python focal_pick.py
"""
import cv2, numpy as np, json
import torch, torch.nn as nn, torch.nn.functional as F, torchvision
from common import photos, path, out, grid, position, CLS
from crops import square_crops

dev = 'cuda'
m = torchvision.models.mobilenet_v3_small()
m.classifier[3] = nn.Linear(m.classifier[3].in_features, 13)
m.load_state_dict(torch.load(out('render_model.pt'))); m.to(dev).eval()
MEAN = torch.tensor([0.485, 0.456, 0.406], device=dev).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225], device=dev).view(1, 3, 1, 1)

def probs(c):
    x = torch.tensor(c.reshape(-1, *c.shape[2:])[..., ::-1].copy(), dtype=torch.float32, device=dev).permute(0, 3, 1, 2) / 255
    x = (F.interpolate(x, size=(128, 64), mode='bilinear', align_corners=False) - MEAN) / STD
    with torch.no_grad():
        return (F.softmax(m(x), 1) + F.softmax(m(x.flip(3)), 1)).cpu().numpy() / 2

boards = json.load(open(out('boards.json')))
FS = [0.4, 0.5, 0.6, 0.75, 0.9, 1.1, 1.4]
tot0 = tot1 = 0; picks = {}
for p in photos():
    if boards.get(p) is None: continue
    img = cv2.imread(path(p)); H = np.array(boards[p]); mx = max(img.shape[:2])
    y = np.array([CLS.index(grid(position(p))[i][j]) for i in range(8) for j in range(8)])
    rows = []
    for k in FS:
        c, _ = square_crops(img, H, k * mx)
        pr = probs(c)
        rows.append((k, pr.max(1).mean(), int((pr.argmax(1) == y).sum())))
    best = max(rows, key=lambda r: r[1])
    base = rows[0]
    tot0 += base[2]; tot1 += best[2]; picks[p] = best[0]
    print(p, ' '.join(f'{k}:{r}({c:.2f})' for k, c, r in rows), '-> picks', best[0], best[2], flush=True)
n = 64 * len(picks)
print(f'fixed 0.4: {100 * tot0 / n:.1f}%   picked per photo: {100 * tot1 / n:.1f}%')
json.dump(picks, open(out('focal_picks.json'), 'w'))
