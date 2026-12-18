"""Big page of move boxes for reading by eye: python readpage.py <boxes.npz> <out.jpg> <from> <to>"""
import sys, numpy as np, cv2
B = np.load(sys.argv[1])['boxes']   # tables x 35 x 2 x 56 x 160
a, b = int(sys.argv[3]), int(sys.argv[4])
rows = []
for m in range(a, b + 1):
    t, k = (m - 1) // 35, (m - 1) % 35
    if t >= len(B): break
    lab = np.full((56, 50), 255, np.uint8); cv2.putText(lab, str(m), (2, 36), cv2.FONT_HERSHEY_SIMPLEX, 0.8, 0, 2)
    rows.append(np.hstack([lab, B[t, k, 0], np.full((56, 6), 0, np.uint8), B[t, k, 1]]))
img = np.vstack([np.vstack([r, np.full((3, r.shape[1]), 120, np.uint8)]) for r in rows])
cv2.imwrite(sys.argv[2], cv2.resize(img, None, fx=1.3, fy=1.3))
