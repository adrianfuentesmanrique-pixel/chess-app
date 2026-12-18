"""Chess common sense over the network's 64 answers (mirror of js/scan.js).

Each side has exactly one king; pawns never stand on the first or last rank.
When the best answers break that, the cheapest fix (in probability) wins.
"""
import numpy as np
CLS = '.PNBRQKpnbrqk'

def fix(probs):
    """probs: (64, 13). Returns the 64 class indices after the rules."""
    p = np.array(probs, np.float64); pick = p.argmax(1).copy()
    for i in list(range(8)) + list(range(56, 64)):            # ranks 8 and 1
        for pc in (CLS.index('P'), CLS.index('p')):
            p[i, pc] = 0
        pick[i] = p[i].argmax()
    for K in (CLS.index('K'), CLS.index('k')):
        kings = [i for i in range(64) if pick[i] == K]
        if len(kings) > 1:                                    # keep the surest, the rest take their next answer
            keep = max(kings, key=lambda i: p[i, K])
            for i in kings:
                if i != keep: q = p[i].copy(); q[K] = 0; pick[i] = q.argmax()
        elif not kings:                                       # the square most like a king becomes one
            i = int(np.argmax(p[:, K]))
            if p[i, K] > .02: pick[i] = K
    return pick
