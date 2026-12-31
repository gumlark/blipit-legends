"""Finds how arms could follow the drawn swing with one constant grip, before `swing.py` smooths it.

An arm reaches the same bat in several ways. This tries many at 18 moments and picks the row of them
that costs least and jumps least.

    python branches.py <drawn swing.json> <out.pkl> [cores]
"""

import json
import pickle
import sys
from itertools import pairwise
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from aim import Fit, wants
from body import Hitter
from swing import GRIP

TIMES = list(range(-400, 281, 40))
ARMS = ("lead", "rear", "elbow", "forearm", "wrist", "blade")


def ways(job):
    path, ms = job
    ref = json.loads(Path(path).read_text())
    row = next(r for r in ref["rows"] if round(r["t"] * 1000) == ms)
    h = Hitter(fingers=False)
    f, names = Fit(h, GRIP), [n for n, _ in h.muscles]
    rng = np.random.default_rng(ms + 1000)
    arms = [i for i, n in enumerate(names) if n.startswith(ARMS)]
    want = wants(row, ref["physique"]["height"], h.scale)
    want["points"] = [(n, p, 1.2 if "elbow" in n else w) for n, p, w in want["points"]]
    found = []
    for _ in range(50):
        q = np.array(
            [0.7 if "knee" in n else 0.8 if "hip_flex" in n else 0 for n in names]
        )
        q[arms] = rng.uniform(f.lo[arms], f.hi[arms])
        f.d.qpos[:] = f.m.qpos0
        f.d.qpos[:3] = want["points"][0][1]
        f.d.qpos[f.q] = q
        cost, at = f.solve(want, None, 60), f.d.qpos.copy()
        if all(np.abs(at[f.q][arms] - o[f.q][arms]).max() > 0.25 for _, o in found):
            found.append((cost, at))
    found.sort(key=lambda o: o[0])
    return found[:12], f.q


if __name__ == "__main__":
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else None) as pool:
        got = pool.map(ways, [(sys.argv[1], ms) for ms in TIMES], 1)
    q = got[0][1]
    rows = [found for found, _ in got]
    best, back = [c for c, _ in rows[0]], []
    for a, b in pairwise(rows):
        M = np.array(
            [
                [best[i] + c + np.sum((y[q] - x[q]) ** 2) for i, (_, x) in enumerate(a)]
                for c, y in b
            ]
        )
        back.append(M.argmin(1))
        best = M.min(1)
    k = [int(np.argmin(best))]
    for b in back[::-1]:
        k.append(int(b[k[-1]]))
    with Path(sys.argv[2]).open("wb") as stream:
        pickle.dump((TIMES, [rows[i][n][1] for i, n in enumerate(k[::-1])]), stream)
    print("cost", round(float(min(best)), 2))
