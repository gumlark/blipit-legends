"""Writes learned swings as the small table the game draws from: one file, poses 60 times a second.

python bake.py <out.json> <name>=<learned.json> ...
"""

import json
import sys

import mujoco
import swing as S
from export import play, pose

EVERY = 1 / 60
# Where the learned part is left alone; the stance before and the finish after blend into today's swing.
FIELDS = (
    "pelvis", "pelvisRot", "chestRot", "headRot", "handL", "handR", "handDirL", "handDirR",
    "palmL", "palmR", "elbowL", "elbowR", "kneeL", "kneeR", "footL", "footR", "footRotL", "footRotR", "batDir",
)  # fmt: skip


def rows(o):
    s, states = play(o, o.get("squeeze") or 0, o.get("release"))
    d, out = mujoco.MjData(s.m), []
    for k in range(int((S.END - S.START - S.TICK) / EVERY) + 1):
        x = k * EVERY / S.TICK
        i = min(int(x), len(states) - 1)
        q = states[i] + (states[min(i + 1, len(states) - 1)] - states[i]) * (x - i)
        d.qpos[:] = q
        mujoco.mj_kinematics(s.m, d)
        p = pose(s.m, d, s.h.scale)
        flat = (
            [v for f in FIELDS for v in p[f]]
            + [v for b in p["blades"] for v in b]
            + p["rolls"]
        )
        out.append([round(float(v), 3) for v in flat])
    return out


if __name__ == "__main__":
    swings = {}
    for arg in sys.argv[2:]:
        name, path = arg.split("=")
        with open(path) as source:
            swings[name] = rows(json.load(source))
        print(name, len(swings[name]), "poses", flush=True)
    with open(sys.argv[1], "w") as f:
        json.dump(
            {"FROM": S.START, "EVERY": EVERY, "SWINGS": swings},
            f,
            separators=(",", ":"),
        )
        f.write("\n")
