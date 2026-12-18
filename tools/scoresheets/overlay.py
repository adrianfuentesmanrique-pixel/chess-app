import sys, os, json, cv2, numpy as np, grid
out = sys.argv[1]; res = {}
tiles = []
for i in range(1, 40):
    f = f'samples/sheet-{i:02d}.jpg'
    img = cv2.imread(f); r = grid.run(f)
    qs = []
    for t in r:
        Hh = t['flat'].shape[0]
        Mi = np.linalg.inv(t['M'])
        q = cv2.perspectiveTransform(np.float32([[[0, 0], [grid.W, 0], [grid.W, Hh], [0, Hh]]]), Mi)[0]
        qs.append(q.tolist())
        cv2.polylines(img, [q.astype(np.int32)], True, (0, 0, 255), 4)
        for rr in t['rows'][::6]:
            a = cv2.perspectiveTransform(np.float32([[[0, rr], [grid.W, rr]]]), Mi)[0].astype(int)
            cv2.line(img, tuple(a[0]), tuple(a[1]), (255, 0, 0), 2)
    res[i] = qs
    t = cv2.resize(img, (240, int(img.shape[0] * 240 / img.shape[1])))[:420]
    t = cv2.copyMakeBorder(t, 0, 420 - t.shape[0], 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255))
    cv2.putText(t, str(i), (5, 30), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 160, 0), 2)
    tiles.append(t)
rows = [np.hstack(tiles[k:k + 10] + [np.full((420, 240, 3), 255, np.uint8)] * (10 - len(tiles[k:k + 10]))) for k in range(0, 40, 10)]
cv2.imwrite(os.path.join(out, 'overlay.jpg'), np.vstack(rows))
json.dump(res, open(os.path.join(out, 'auto_quads.json'), 'w'))
