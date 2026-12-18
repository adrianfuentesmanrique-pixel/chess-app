"""The real-board reader the app ships (dev only).

MobileNetV3-small taught on the Blender renders (out/render_model.pt, made by
train_render.py), then fine-tuned on EVERY photo, then written out for
js/board-photo.js as a list of layers (models/board-net.json) and their
weights in float16 (models/board-net.bin), batch-norm folded into the convs.

Also writes the test fixture tests/fixtures/scan/board-*: one photo at half
size, its corners, a few of Python's own crops and their probabilities.

  BOARD_PHOTOS=...\\all python export_mnv3.py [--steps 1500]
"""
import sys, json, os, numpy as np, torch, torch.nn as nn, torch.nn.functional as F, cv2
import train_render as T
from common import out, path, grid, position, CLS
from crops import square_crops

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
STEPS = int(sys.argv[sys.argv.index('--steps') + 1]) if '--steps' in sys.argv else 1500


def fold(conv, bn):
    w = conv.weight.detach().double()
    b = conv.bias.detach().double() if conv.bias is not None else torch.zeros(w.shape[0], dtype=torch.float64)
    if bn is not None:
        k = bn.weight.detach().double() / torch.sqrt(bn.running_var.double() + bn.eps)
        w = w * k.view(-1, 1, 1, 1); b = (b - bn.running_mean.double()) * k + bn.bias.detach().double()
    return w.float().numpy(), b.float().numpy()


def describe(m):
    """[ops], [arrays] — the network as js/board-photo.js runs it."""
    from torchvision.ops.misc import Conv2dNormActivation, SqueezeExcitation
    from torchvision.models.mobilenetv3 import InvertedResidual
    ops, arrs = [], []

    def put(a):
        arrs.append(np.ascontiguousarray(a, np.float32).ravel()); return len(arrs) - 1

    def act_of(mod):
        if isinstance(mod, nn.ReLU): return 'relu'
        if isinstance(mod, nn.Hardswish): return 'hs'
        raise ValueError(mod)

    def cna(c):
        conv, bn = c[0], c[1]
        act = act_of(c[2]) if len(c) > 2 else None
        w, b = fold(conv, bn)
        ops.append({'t': 'conv', 'ci': conv.in_channels, 'co': conv.out_channels, 'k': conv.kernel_size[0],
                    's': conv.stride[0], 'p': conv.padding[0], 'g': conv.groups, 'act': act, 'w': put(w), 'b': put(b)})

    def se(s):
        ops.append({'t': 'se', 'c': s.fc1.in_channels, 'r': s.fc1.out_channels,
                    'w1': put(s.fc1.weight.detach().numpy()), 'b1': put(s.fc1.bias.detach().numpy()),
                    'w2': put(s.fc2.weight.detach().numpy()), 'b2': put(s.fc2.bias.detach().numpy())})

    for f in m.features:
        if isinstance(f, Conv2dNormActivation): cna(f)
        elif isinstance(f, InvertedResidual):
            if f.use_res_connect: ops.append({'t': 'save'})
            for part in f.block:
                if isinstance(part, Conv2dNormActivation): cna(part)
                elif isinstance(part, SqueezeExcitation): se(part)
                else: raise ValueError(part)
            if f.use_res_connect: ops.append({'t': 'add'})
        else: raise ValueError(f)
    ops.append({'t': 'gap'})
    l1, l2 = m.classifier[0], m.classifier[3]
    ops.append({'t': 'fc', 'i': l1.in_features, 'o': l1.out_features, 'act': 'hs', 'w': put(l1.weight.detach().numpy()), 'b': put(l1.bias.detach().numpy())})
    ops.append({'t': 'fc', 'i': l2.in_features, 'o': l2.out_features, 'act': None, 'w': put(l2.weight.detach().numpy()), 'b': put(l2.bias.detach().numpy())})
    return ops, arrs


if __name__ == '__main__':
    torch.manual_seed(0); np.random.seed(0)
    m = T.net().to(T.dev); m.load_state_dict(torch.load(out('render_model.pt')))
    m = T.train(m, [(T.X, T.Y, 64, False), (T.RX, T.RY, 64, True)], STEPS, 3e-4)
    torch.save(m.state_dict(), out('board_mnv3.pt'))
    m = m.eval()
    run = lambda x: F.softmax(m(T.norm(torch.tensor(x[..., ::-1].copy(), dtype=torch.float32, device=T.dev).permute(0, 3, 1, 2) / 255)), 1).cpu().numpy()
    ops, arrs = describe(m.cpu()); m.to(T.dev)
    offs, o = [], 0
    for a in arrs: offs.append(o); o += a.size
    for op in ops:
        for k in ('w', 'b', 'w1', 'b1', 'w2', 'b2'):
            if k in op: op[k] = [offs[op[k]], arrs[op[k]].size]
    np.concatenate(arrs).astype('<f2').tofile(os.path.join(ROOT, 'models', 'board-net.bin'))
    json.dump({'input': [128, 64], 'mean': [0.485, 0.456, 0.406], 'std': [0.229, 0.224, 0.225], 'ops': ops},
              open(os.path.join(ROOT, 'models', 'board-net.json'), 'w'), separators=(',', ':'))
    print('weights', o, 'ops', len(ops))

    # fixture: one clear photo at half size
    F_ = 'p10-2'
    boards = json.load(open(out('boards.json')))
    im = cv2.imread(path(F_)); im = cv2.resize(im, (im.shape[1] // 2, im.shape[0] // 2), interpolation=cv2.INTER_AREA)
    S = np.diag([0.5, 0.5, 1.0]); H = S @ np.array(boards[F_])
    corners = cv2.perspectiveTransform(np.float32([[[0, 0], [8, 0], [8, 8], [0, 8]]]), H)[0].tolist()
    crops, _ = square_crops(im, H)                              # [file][rank] 96x48 BGR uint8
    FX = os.path.join(ROOT, 'tests', 'fixtures', 'scan')
    cv2.cvtColor(im, cv2.COLOR_BGR2RGB).tofile(os.path.join(FX, 'board.rgb'))
    pick = [(0, 0), (4, 0), (3, 1), (6, 7), (2, 5), (7, 3)]     # a few squares, pieces and empties
    sel = np.stack([crops[i, j] for i, j in pick])
    sel[..., ::-1].copy().tofile(os.path.join(FX, 'board.crops'))   # RGB uint8, 6 x 96 x 48 x 3
    with torch.no_grad(): pr = run(sel)
    # the whole photo, read by Python the way the app reads it (once, not mirrored)
    allc = crops.reshape(64, 96, 48, 3)
    with torch.no_grad(): P = run(allc)
    g = grid(position(F_)); truth = [g[i][j] for i in range(8) for j in range(8)]
    wrong = int(sum(CLS[k] != t for k, t in zip(P.argmax(1), truth)))
    rows = []
    for r in range(7, -1, -1):
        row, e = '', 0
        for f in range(8):
            ch = g[f][r]
            if ch == '.': e += 1
            else:
                if e: row += str(e); e = 0
                row += ch
        rows.append(row + (str(e) if e else ''))
    json.dump({'w': im.shape[1], 'h': im.shape[0], 'corners': corners, 'pick': pick, 'probs': np.round(pr, 5).tolist(),
               'fen': '/'.join(rows), 'wrong': wrong + 2},
              open(os.path.join(FX, 'board-expected.json'), 'w'))
    print('fixture', F_, 'python wrong', wrong)
