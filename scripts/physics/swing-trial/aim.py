"""Turns the drawn swing into joint angles that a body could have: what the muscles aim along.

The drawn hands turn round the handle as they please. Here both keep one grip on it, joints stay in
their ranges, and the rest comes as near to the drawing as that allows.
"""

import json

import mujoco
import numpy as np
from body import Hitter

UNIT = lambda v: v / (np.linalg.norm(v) + 1e-12)


def frame(y, z):
    """Axes of a hand or a bat from two of its directions, as columns."""
    y = UNIT(y)
    z = UNIT(z - y * (z @ y))
    return np.column_stack([np.cross(y, z), y, z])


def grip_in_bat(side, spin, lean, along, out=0.022, far=0.088):
    """A hand's place on the bat: `spin` round the handle, `lean` of the fingers toward the barrel."""
    # Fingers across the handle, thumb toward the barrel, the handle in front of the palm.
    palm = np.array([np.cos(spin), 0, np.sin(spin)])
    flat = np.cross(palm, [0, 1, 0]) * (-1 if side == "_l" else 1)
    fingers = np.cos(lean) * flat + np.sin(lean) * np.array([0, 1.0, 0])
    turn = frame(fingers, -palm)
    at = np.array([0, along, 0]) - far * fingers - out * palm
    return turn, at


def grips(spin=0.0, apart=-2.2, leans=(0.32, 0.24), along=(0.074, 0.162)):
    return {
        "_l": grip_in_bat("_l", spin, leans[0], along[0]),
        "_r": grip_in_bat("_r", spin + apart, leans[1], along[1]),
    }


class Fit:
    def __init__(self, hitter: Hitter, grip):
        self.h, self.m = hitter, hitter.model
        self.d = mujoco.MjData(self.m)
        self.grip = grip
        self.free = [self.m.jnt_dofadr[self.m.joint(n).id] for n, _ in hitter.muscles]
        self.dofs = np.array(list(range(6)) + self.free)
        self.site = {self.m.site(i).name: i for i in range(self.m.nsite)}
        self.hand = {s: self.m.body(f"hand{s}").id for s in ("_l", "_r")}
        q = [self.m.jnt_qposadr[self.m.joint(n).id] for n, _ in hitter.muscles]
        self.q = np.array(q)
        self.lo = np.array([self.m.joint(n).range[0] for n, _ in hitter.muscles])
        self.hi = np.array([self.m.joint(n).range[1] for n, _ in hitter.muscles])

    def bat_from(self, side):
        """Turn and knob of the bat, if this hand holds it as the grip says."""
        R = self.d.xmat[self.hand[side]].reshape(3, 3)
        turn, at = self.grip[side]
        Rb = R @ turn.T
        return Rb, self.d.xpos[self.hand[side]] - Rb @ at

    def residuals(self, want, before):
        m, d = self.m, self.d
        mujoco.mj_kinematics(m, d)
        mujoco.mj_comPos(m, d)
        rows, jac = [], []

        def point(got, target, w, body):
            J = np.zeros((3, m.nv))
            mujoco.mj_jac(m, d, J, None, got, body)
            rows.append(w * (target - got))
            jac.append(w * J)

        def way(vec, target, w, body):
            """Turns `vec`, fixed in the body, to `target`."""
            J = np.zeros((3, m.nv))
            mujoco.mj_jac(m, d, None, J, d.xpos[body], body)
            S = np.array(
                [[0, vec[2], -vec[1]], [-vec[2], 0, vec[0]], [vec[1], -vec[0], 0]]
            )
            rows.append(w * (target - vec))
            jac.append(w * S @ J)

        for name, target, w in want["points"]:
            i = self.site[name]
            point(d.site_xpos[i].copy(), target, w, m.site_bodyid[i])
        for body, axis, target, w in want["ways"]:
            b = m.body(body).id
            way(d.xmat[b].reshape(3, 3) @ axis, target, w, b)
        # The bat hangs on the front hand; the other hand has to be where the grip puts it.
        l, r = self.hand["_l"], self.hand["_r"]
        Rb, knob = self.bat_from("_l")
        way(Rb[:, 1], want["bat"], want.get("batw", 3.0), l)
        point(knob + Rb[:, 1] * 0.11, want["hold"], want.get("holdw", 8.0), l)
        turn, at = self.grip["_r"]
        Rr = d.xmat[r].reshape(3, 3)
        wish = Rb @ turn
        for k in range(3):
            Jl, Jr = np.zeros((3, m.nv)), np.zeros((3, m.nv))
            mujoco.mj_jac(m, d, None, Jl, d.xpos[l], l)
            mujoco.mj_jac(m, d, None, Jr, d.xpos[r], r)
            a, b = Rr[:, k], wish[:, k]
            S = lambda v: np.array(
                [[0, v[2], -v[1]], [-v[2], 0, v[0]], [v[1], -v[0], 0]]
            )
            rows.append(6 * (b - a))
            jac.append(6 * (S(a) @ Jr - S(b) @ Jl))
        spot = knob + Rb @ at
        Jl, Jr = np.zeros((3, m.nv)), np.zeros((3, m.nv))
        mujoco.mj_jac(m, d, Jl, None, spot, l)
        mujoco.mj_jac(m, d, Jr, None, d.xpos[r], r)
        rows.append(60 * (spot - d.xpos[r]))
        jac.append(60 * (Jr - Jl))
        # Stay in range, and near the moment before.
        now = d.qpos[self.q]
        span = self.hi - self.lo
        edge = 0.06 * span
        low, high = self.lo + edge, self.hi - edge
        over = np.where(now < low, low - now, np.where(now > high, high - now, 0))
        J = np.zeros((len(self.free), m.nv))
        J[np.arange(len(self.free)), self.free] = (over != 0) * 8.0
        rows.append(over * 8.0)
        jac.append(J)
        if before is not None:
            w = want.get("steady", 0.35)
            J = np.zeros((len(self.free), m.nv))
            J[np.arange(len(self.free)), self.free] = w
            rows.append(w * (before - now))
            jac.append(J)
        return np.concatenate(rows), np.vstack(jac)

    def solve(self, want, before, rounds=60):
        m, d = self.m, self.d
        damp = 0.05
        r, J = self.residuals(want, before)
        cost = r @ r
        for _ in range(rounds):
            A = J[:, self.dofs]
            step = np.linalg.solve(A.T @ A + damp * np.eye(len(self.dofs)), A.T @ r)
            step = np.clip(step, -0.3, 0.3)
            keep = d.qpos.copy()
            v = np.zeros(m.nv)
            v[self.dofs] = step
            mujoco.mj_integratePos(m, d.qpos, v, 1.0)
            r2, J2 = self.residuals(want, before)
            if r2 @ r2 < cost:
                gain = cost - r2 @ r2
                r, J, cost = r2, J2, r2 @ r2
                damp = max(damp * 0.5, 1e-4)
                if gain < 1e-7:
                    break
            else:
                d.qpos[:] = keep
                damp *= 4
                if damp > 1e4:
                    break
        self.residuals(want, before)
        return cost


def turned(angles):
    """A pose's yaw, pitch and roll as axes in columns."""
    yaw, pitch, roll = angles
    cy, sy, cp, sp, cr, sr = (
        np.cos(yaw),
        np.sin(yaw),
        np.cos(pitch),
        np.sin(pitch),
        np.cos(roll),
        np.sin(roll),
    )
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


def wants(row, drawn, scale):
    """What one moment of the drawing asks for, for a body `scale` times the reference athlete."""
    k = scale / drawn
    J = {n: np.array(v) * k for n, v in row["J"].items()}
    p = row["pose"]
    hips = turned(p["pelvisRot"])
    head = hips @ turned(p["chestRot"]) @ turned(p["headRot"])
    across = UNIT(J["clavicle_l"] - J["clavicle_r"])
    low = (
        np.array(p["handL"])
        + 0.088 * np.array(p["handDirL"])
        + 0.03 * np.array(p["palmL"])
    )
    bat = UNIT(np.array(p["batDir"]))
    want = {
        "points": [("pelvis", J["pelvis"], 12), ("neck", J["neck_01"], 9)],
        "ways": [("pelvis", np.eye(3)[i], hips[:, i], 2.0) for i in range(3)]
        + [("chest", np.array([1.0, 0, 0]), across, 2.0)]
        + [("head", np.eye(3)[i], head[:, i], 3.0) for i in range(3)],
        "bat": bat,
        "hold": low * scale + bat * 0.042,
    }
    for s in ("_l", "_r"):
        want["points"] += [
            (f"shoulder{s}", J[f"upperarm{s}"], 3), (f"elbow{s}", J[f"lowerarm{s}"], 2.5),
            (f"knee{s}", J[f"calf{s}"], 3), (f"ankle{s}", J[f"foot{s}"], 14), (f"ball{s}", J[f"ball{s}"], 14),
        ]  # fmt: skip
    return want


def fit(path, hitter, grip=None, start=-0.36, end=0.36, every=0.008, tweak=None):
    with open(path) as source:
        ref = json.load(source)
    f = Fit(hitter, grip or grips())
    d = f.d
    names = [n for n, _ in hitter.muscles]
    guess = {"knee_l": 40, "knee_r": 40, "hip_flex_l": 45, "hip_flex_r": 45, "lead_plane": 95, "lead_lift": 75,
             "elbow_l": 60, "elbow_r": 120, "rear_plane": 20, "rear_lift": 60, "rear_turn": -40, "forearm_l": 80, "forearm_r": 80}  # fmt: skip
    d.qpos[f.q] = [np.radians(guess.get(n, 5)) for n in names]
    out, before = [], None
    rows = {round(r["t"] * 1000): r for r in ref["rows"]}
    for i in range(round((end - start) / every) + 1):
        t = start + i * every
        row = rows[round(t * 1000)]
        want = wants(row, ref["physique"]["height"], hitter.scale)
        if tweak:
            tweak(t, want)
        if before is None:
            d.qpos[:3] = want["points"][0][1]
        cost = f.solve(want, before, 300 if before is None else 40)
        before = d.qpos[f.q].copy()
        Rb, knob = f.bat_from("_l")
        out.append(
            {
                "t": t,
                "root": d.qpos[:7].copy(),
                "q": before,
                "knob": knob,
                "Rb": Rb,
                "cost": cost,
            }
        )
    return f, out


if __name__ == "__main__":
    import sys

    h = Hitter()
    best = None
    for apart in (-1.6, -2.0, -2.4, -2.8):
        f, out = fit(sys.argv[1], h, grips(apart=apart))
        c = [o["cost"] for o in out if o["t"] < 0.15]
        print(
            "hands apart",
            apart,
            "mean cost",
            np.mean(c).round(3),
            "worst",
            np.max(c).round(2),
            out[int(np.argmax(c))]["t"],
        )
    f, out = fit(sys.argv[1], h, grips())
    names = [n for n, _ in h.muscles]
    for n in (
        "waist_turn",
        "elbow_l",
        "elbow_r",
        "lead_plane",
        "lead_lift",
        "lead_turn",
        "rear_plane",
        "rear_lift",
        "rear_turn",
        "forearm_l",
        "forearm_r",
        "wrist_l",
        "wrist_side_l",
        "wrist_r",
        "wrist_side_r",
        "hip_turn_l",
        "hip_turn_r",
    ):
        print(
            f"{n:13s}",
            " ".join(f"{np.degrees(o['q'][names.index(n)]):5.0f}" for o in out[::5]),
        )
