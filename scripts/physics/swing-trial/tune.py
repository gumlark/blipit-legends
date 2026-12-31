"""Settles a learned swing with real fingers on the bat: what they give way is aimed off, a little at a time.

python tune.py <learned.json> <out.json> [newtons a hand, 550] [cores]
"""

import json
import sys
from multiprocessing import Pool
from pathlib import Path

import learn as T
import numpy as np
import swing as S

if __name__ == "__main__":
    o = json.loads(Path(sys.argv[1]).read_text())
    squeeze = float(sys.argv[3]) if len(sys.argv) > 3 else 550
    plan = np.array(o["plan"])

    def lesson(real):
        ref, s = S.prepare(o, squeeze=squeeze if real else 0, release=o.get("release"))
        ball, bat = T.ball_at(ref, s.h.scale)
        follow = o.get("shift", (0, 0, 0))
        if o.get("posed"):
            bat, follow = np.array(o["posed"]["bat"]), (0, 0, 0)
        return T.Lesson(
            s,
            ball + np.array(o.get("shift", (0, 0, 0))),
            bat,
            mph=o["mph"],
            release=o.get("release"),
            weights=o.get("weights"),
            follow=follow,
        )

    # How the hit follows from the plan, with hands joined to the bat: near enough to steer by.
    T.L = lesson(False)
    size = len(plan)
    keep, seen = T.snapshots(plan)
    base = T.L.misses(seen, plan)
    goal = o["report"]["mph"] / 2.23694
    cores = int(sys.argv[4]) if len(sys.argv) > 4 else None
    with Pool(cores, initializer=T.start_worker, initargs=(T.L,)) as pool:
        J = np.array(
            pool.map(
                T.column, [(i, plan, keep, seen, base, 3e-3) for i in range(size)], 8
            )
        ).T
    A = np.linalg.inv(J.T @ J + 0.3 * np.eye(size))
    G = J[:5]
    back = A @ G.T @ np.linalg.inv(G @ A @ G.T + 0.02 * np.eye(5))
    real = lesson(True)
    real.fast = goal
    best = (1e9,)
    for r in range(9):
        _, seen = real.s.run(plan)
        e = real.misses(seen, plan)[:5]
        off = e @ e
        print(r, round(float(off), 1), T.report(real, seen), flush=True)
        if off < best[0]:
            best = (off, plan.copy(), T.report(real, seen), e)
        elif off > 4 * best[0]:
            plan, e = best[1].copy(), best[3] * 0.4
        plan = plan - np.clip(back @ e * 0.7, -0.15, 0.15)
    with Path(sys.argv[2]).open("w") as stream:
        json.dump(
            {
                **o,
                "plan": best[1].tolist(),
                "report": best[2],
                "squeeze": squeeze,
                "off": best[0],
            },
            stream,
        )
