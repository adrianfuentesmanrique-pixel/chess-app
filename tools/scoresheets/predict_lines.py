"""Run the table-line network on real photos and show the result (dev only).

  python predict_lines.py <model_dir> <out_dir> <photo> [...]
"""
import sys, os, numpy as np, cv2, torch
from train_lines import Net, norm
from gen_sheet import OW, OH

def predict(net, img_bgr):
    g = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    x = cv2.resize(g, (OW, OH), interpolation=cv2.INTER_AREA).astype(np.float32)[None]
    x = torch.from_numpy(norm(x)[:, None]).float()
    with torch.no_grad(): p = torch.sigmoid(net(x))[0].numpy()
    return cv2.resize(g, (OW, OH), interpolation=cv2.INTER_AREA), p

if __name__ == '__main__':
    md, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    net = Net(); net.load_state_dict(torch.load(os.path.join(md, 'net.pt'), map_location='cpu')); net.eval()
    tiles = []
    for f in sys.argv[3:]:
        g, p = predict(net, cv2.imread(f))
        vis = cv2.cvtColor(g, cv2.COLOR_GRAY2BGR) // 2 + 60
        vis[p[0] > 0.5] = (0, 0, 255); vis[p[1] > 0.5] = (255, 0, 0)
        np.save(os.path.join(out, os.path.basename(f)[:-4] + '.npy'), (p * 255).astype(np.uint8))
        t = cv2.resize(vis, (192, 352)); cv2.putText(t, os.path.basename(f)[6:8], (4, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 160, 0), 2)
        tiles.append(t)
    while len(tiles) % 10: tiles.append(np.full_like(tiles[0], 255))
    cv2.imwrite(os.path.join(out, 'pred.jpg'), np.vstack([np.hstack(tiles[k:k + 10]) for k in range(0, len(tiles), 10)]))
