"""Writes a learned swing as poses of the game's own player, one every 1/240 s, for filming beside today's.

    python export.py <learned.json> <out.json>
"""

import json
import sys

import mujoco
import numpy as np

import swing as S
from body import Hitter

EVERY = 1 / 240


def turns(R):
    """Yaw, pitch and roll of a turn, in the order poses use."""
    return [float(np.arctan2(R[0, 2], R[2, 2])), float(-np.arcsin(np.clip(R[1, 2], -1, 1))), float(np.arctan2(R[1, 0], R[1, 1]))]


def pose(m, d, scale):
    at = lambda n: d.site(n).xpos.copy() / scale  # noqa: E731
    mat = lambda n: d.body(n).xmat.reshape(3, 3)  # noqa: E731
    row = lambda v: [round(float(x), 5) for x in v]  # noqa: E731
    P, C, H = mat("pelvis"), mat("chest"), mat("head")
    out = {
        "pelvis": row(at("pelvis")), "pelvisRot": row(turns(P)), "chestRot": row(turns(P.T @ C)),
        "headRot": row(turns(C.T @ H)), "gripL": 1, "gripR": 1, "batDir": row(mat("bat")[:, 1]),
    }  # fmt: skip
    # Each shoulder blade as it is turned on the chest, x y z w.
    out["blades"] = []
    for s in ("_l", "_r"):
        quat = np.zeros(4)
        mujoco.mju_mat2Quat(quat, (C.T @ mat(f"blade{s}")).ravel())
        out["blades"].append(row(quat[[1, 2, 3, 0]]))
    for s, x in (("_l", "L"), ("_r", "R")):
        hand, foot = mat(f"hand{s}"), mat(f"foot{s}")
        out["hand" + x] = row(at(f"wrist{s}"))
        out["handDir" + x] = row(hand[:, 1])
        out["palm" + x] = row(-hand[:, 2])
        for name, a, b, c in (("elbow", "shoulder", "elbow", "wrist"), ("knee", "hip", "knee", "ankle")):
            A, B, G = at(a + s), at(b + s), at(c + s)
            line = (G - A) / np.linalg.norm(G - A)
            v = B - A - line * ((B - A) @ line)
            out[name + x] = row(v / (np.linalg.norm(v) + 1e-9))
        out["foot" + x] = row(at(f"ankle{s}"))
        out.setdefault("rolls", []).append(round(turns(foot)[2], 5))
        out["footRot" + x] = row([np.arctan2(foot[0, 2], foot[2, 2]), -np.arcsin(np.clip(foot[1, 2], -1, 1))])
    return out


def play(o, squeeze=0, release=None):
    """Runs a learned swing and keeps the whole body at every tick."""
    real = squeeze > 0
    h = Hitter(o["cm"], o["kg"], o["strong"], fingers=real, step=0.0005 if real else 0.001)
    _, path = S.load(o["pitch"], h)
    s = S.Swing(h, path)
    if release is not None:
        s.let_go(release)
    if real:
        s.grasp(S.holding(squeeze, release))
    states = []
    s.run(np.array(o["plan"]), watch=lambda i, d, _: states.append(d.qpos.copy()))
    return s, states


if __name__ == "__main__":
    o = json.load(open(sys.argv[1]))
    s, states = play(o, o.get("squeeze") or 0, o.get("release"))
    d, rows = mujoco.MjData(s.m), []
    n = int((S.END - S.START - S.TICK) / EVERY)
    for k in range(n):
        x = k * EVERY / S.TICK
        i = int(x)
        q = states[i] + (states[min(i + 1, len(states) - 1)] - states[i]) * (x - i)
        d.qpos[:] = q
        mujoco.mj_kinematics(s.m, d)
        rows.append(pose(s.m, d, s.h.scale))
    json.dump({"from": S.START, "every": EVERY, "rows": rows, "hold": o.get("release")}, open(sys.argv[2], "w"))
    print(len(rows), "poses")
