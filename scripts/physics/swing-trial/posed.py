"""Can the body put the barrel there at all? One still pose at contact, solved inside joint limits.

    python posed.py <pitch> <out.json> <x> <y> <z>

x, y, z are learn.py's --shift. The file holds how the pose differs from the one solved for a middle
pitch, for learn.py's --posed.
"""

import json
import sys

import learn
import mujoco
import numpy as np
import swing as S
from body import Hitter
from scipy.optimize import least_squares
from swing_rotation import turn_from

h = Hitter(186, 95, 1, fingers=False, step=0.001)
ref, path = S.load(sys.argv[1], h)
s = S.Swing(h, path)
m, d = s.m, mujoco.MjData(s.m)
ball0, bat0 = learn.ball_at(ref, h.scale)
root0, q0 = s.root(0.0), s.path(0.0)
d.qpos[:7] = root0
d.qpos[s.q] = q0
s.place_bat(d)
mujoco.mj_kinematics(m, d)
feet = [m.body("foot_r").id, m.body("foot_l").id]
stand = [d.xpos[f].copy() for f in feet]
head = (
    m.body("head").id
    if mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, "head") >= 0
    else None
)
turn_r, at_r = S.GRIP["_r"]


def pose(x):
    d.qpos[:3] = root0[:3] + x[:3]
    rot = np.zeros(4)
    quat = root0[3:7] / np.linalg.norm(root0[3:7])
    mujoco.mju_axisAngle2Quat(
        rot, x[3:6] / (np.linalg.norm(x[3:6]) + 1e-12), np.linalg.norm(x[3:6])
    )
    out = np.zeros(4)
    mujoco.mju_mulQuat(out, rot, quat)
    d.qpos[3:7] = out
    d.qpos[s.q] = x[6:]
    s.place_bat(d)
    mujoco.mj_kinematics(m, d)


def parts(x):
    sweet = d.site_xpos[s.sweet]
    origin = d.qpos[s.bq : s.bq + 3]
    axis = (sweet - origin) / np.linalg.norm(sweet - origin)
    R = d.xmat[s.hands[1]].reshape(3, 3)
    Rb = R @ turn_r.T
    Ra = d.xmat[s.hands[0]].reshape(3, 3) @ S.GRIP["_l"][0].T
    gap = d.xpos[s.hands[1]] - Rb @ at_r - origin
    return sweet, axis, Rb, Ra, gap


pose(np.concatenate([np.zeros(6), q0]))
_, axis0, *_ = parts(None)


def solve(ball, free_bat=True, stride=0.02, label=""):
    def res(x):
        pose(x)
        sweet, axis, Rb, Ra, gap = parts(x)
        r = list((sweet - ball) * 150)
        # bat angle may follow the pitch: its tilt below level 0 to 50 degrees, its spray 30 either way
        tilt = np.degrees(np.arcsin(np.clip(-axis[1], -1, 1)))
        yaw = np.degrees(np.arctan2(axis[0], axis[2]) - np.arctan2(axis0[0], axis0[2]))
        r += [
            max(-5 - tilt, 0) * 0.3 + max(tilt - 50, 0) * 0.3,
            max(abs(yaw) - 25, 0) * 0.3,
        ]
        r += list(gap * 100) + list((Rb - Ra).ravel() * 4)
        # both feet stay where they are; both on the ground
        for k, f in enumerate(feet):
            off = d.xpos[f] - stand[k]
            r += [off[1] * 60, max(np.hypot(off[0], off[2]) - stride, 0) * 60]
        r += list((x[6:] - q0) * 0.6) + list(x[:3] * 3) + list(x[3:6] * 1.0)
        return np.array(r)

    lo = np.concatenate([[-0.35, -0.3, -0.35], [-1.2] * 3, s.lo])
    hi = np.concatenate([[0.35, 0.15, 0.35], [1.2] * 3, s.hi])
    x0 = np.clip(np.concatenate([np.zeros(6), q0]), lo, hi)
    best = None
    rng = np.random.default_rng(1)
    for k in range(5):
        start = x0 if k == 0 else np.clip(x0 + rng.normal(0, 0.15, len(x0)), lo, hi)
        o = least_squares(res, start, bounds=(lo, hi), max_nfev=150)
        if best is None or o.cost < best.cost:
            best = o
    pose(best.x)
    sweet, axis, _, _, gap = parts(best.x)
    q = best.x[6:]
    at = [
        n
        for i, n in enumerate(s.names)
        if (q[i] - s.lo[i] < 0.03 or s.hi[i] - q[i] < 0.03) and not n.startswith("toe")
    ]
    print(
        label,
        "miss cm",
        np.round((sweet - ball) * 100, 1),
        "hand gap cm",
        round(np.linalg.norm(gap) * 100, 1),
        "bat tilt",
        round(float(np.degrees(np.arcsin(-axis[1])))),
        "root moved cm",
        np.round(best.x[:3] * 100),
        "turn deg",
        np.round(np.degrees(best.x[3:6])),
    )
    print("   at their limit:", at)
    print(
        "   changed most:",
        {
            s.names[i]: int(np.degrees(q[i] - q0[i]))
            for i in np.argsort(-abs(q - q0))[:8]
        },
    )
    return best.x


MIDDLE = (-0.09, 0.01, 0.03)
at = [float(v) for v in sys.argv[3:6]]
mid = solve(ball0 + np.array(MIDDLE), label="middle")
x = solve(ball0 + np.array(at), label="asked")
pose(x)
_, axis, *_ = parts(x)
with open(sys.argv[2], "w") as f:
    json.dump(
        {
            "joints": (x[6:] - mid[6:]).tolist(),
            "move": (x[:3] - mid[:3]).tolist(),
            "turn": turn_from(mid[3:6], x[3:6]).tolist(),
            "bat": axis.tolist(),
        },
        f,
    )
