"""Holding up: at some moment he decides against it and every muscle works to stop the bat.

python checked.py <learned.json>
"""

import json
import sys
from pathlib import Path

import numpy as np
import swing as S


def held_up(o, when, squeeze=None):
    """The same swing until `when` seconds before the hit, then as hard a stop as his muscles give."""
    if squeeze is None:
        squeeze = o.get("squeeze") or 0
    _, s = S.prepare(o, squeeze=squeeze, release=o.get("release"))
    plan = np.array(o["plan"])
    aim, aim_v = s.shape(plan)
    k = int(np.searchsorted(s.ticks, when))

    def watch(i, d, pull):
        if i == k:
            q, v = d.qpos[s.q].copy(), d.qvel[s.v].copy()
            # He aims for where he would come to rest in a tenth of a second.
            for j in range(i, len(s.ticks)):
                t = (j - i) * S.TICK
                u = min(t / 0.1, 1)
                aim[j] = np.clip(q + v * 0.1 * (u - u * u + u**3 / 3), s.lo, s.hi)
                aim_v[j] = v * (1 - u) ** 2

    s.shape = lambda _: (aim, aim_v)
    _, seen = s.run(plan, watch=watch)
    n = len(s.names)
    bat, vel = seen[:, 13 + n : 16 + n], seen[:, 10 + n : 13 + n]
    # Degrees the barrel still lacks to point at first base's line (0 = straight across the plate, minus = past it).
    way = np.degrees(np.arctan2(-bat[:, 0], bat[:, 2]))
    return way, np.linalg.norm(vel, axis=1) * 2.23694, seen


if __name__ == "__main__":
    o = json.loads(Path(sys.argv[1]).read_text())
    for ms in (200, 160, 140, 120, 100, 80, 60, 50, 40, 30):
        way, mph, seen = held_up(o, -ms / 1000)
        # Each row describes the end of the tick. Report the last one before the stop.
        k = round((-ms / 1000 - S.START) / S.TICK) - 1
        after = np.unwrap(np.radians(way))
        print(
            f"decides {ms:3d} ms before: bat then {mph[k]:4.0f} mph, fastest later {mph[k + 1 :].max():4.0f}, farthest round {np.degrees(after[k + 1 :].min()):5.0f}"
        )
