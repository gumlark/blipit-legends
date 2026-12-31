"""A swing by forces: muscles aim along a path of joint angles and give at most what they have.

Between the first moment and the last nothing is placed: body, bat, ground and hands only feel
torques, weight and contact. Learning moves the path the muscles aim along (`plan`), never the body.
"""

import json
import pickle
from copy import copy
from functools import partial
from os import environ
from pathlib import Path

import mujoco
import numpy as np
from aim import Fit, grips, wants
from body import FIRM, RANGE, Hitter
from scipy.interpolate import (
    BSpline,
    CubicHermiteSpline,
    CubicSpline,
    PchipInterpolator,
)
from scipy.ndimage import gaussian_filter1d

GRIP = grips(apart=-2.9, leans=(0.55, 0.55))
START, END = -0.32, 0.28
TICK = 0.002
# Every how many ticks the load on joined hands is read.
LOADS = 4
# Where the middle of each hand is, metres from the knob: `grips` in aim.py.
HELD_AT = (0.074, 0.162)
# The learned part is a sum of bumps 0.16 s wide, one every 0.04 s.
BUMP = 0.04
BUMPS = round((END - START) / BUMP) + 2
# A muscle that is being stretched gives more than one that holds (Hill; measured 1.1 to 1.5).
STRETCHED = 1.2
# Seconds a muscle needs to follow what the nerves ask (10 to 15 ms on, slower off).
RISE = 0.012
# What his legs brace for, in body weights: his own weight goes from the rear foot to the front one as he
# strides (time, rear, front). Only muscles act on it, with the strength they have.
BRACE = np.array(
    [
        [-0.32, 1, 0],
        [-0.2, 1.05, 0],
        [-0.13, 0.75, 0.3],
        [-0.06, 0.25, 1.05],
        [0.02, 0.1, 1.2],
        [0.1, 0.3, 0.8],
        [0.28, 0.4, 0.6],
    ]
)


def soft(kind):
    for k, v in FIRM.items():
        if kind == k or kind.startswith(k + "_"):
            return v
    raise KeyError(kind)


def drawn_path(ref, hitter, chain, every=0.008):
    """The drawn swing with one constant grip, fine enough for the muscles to aim along."""
    f = Fit(hitter, GRIP)
    T, Q = chain
    T = np.array(T) / 1000
    joints = PchipInterpolator(T, np.array([q[f.q] for q in Q]))
    rows = {round(r["t"] * 1000): r for r in ref["rows"]}
    out = []
    ts = np.arange(round((END - START) / every) + 1) * every + START
    for t in ts:
        w = wants(rows[round(t * 1000)], ref["physique"]["height"], hitter.scale)
        w["points"] = [(n, p, 1.2 if "elbow" in n else x) for n, p, x in w["points"]]
        k = np.argmin(abs(T - t))
        f.d.qpos[:7] = Q[k][:7]
        q = joints(t)
        f.d.qpos[f.q] = q
        w["steady"] = 1.0
        f.solve(w, q, 40)
        out.append(f.d.qpos.copy())
    out = np.array(out)
    for i in range(1, len(out)):
        if out[i][3:7] @ out[i - 1][3:7] < 0:
            out[i][3:7] *= -1
    out = gaussian_filter1d(out, 1.5, axis=0, mode="nearest")
    out = np.array(
        [on_the_ground(hitter.model, f.d, q, t > -0.2) for t, q in zip(ts, out)]
    )
    return ts, out[:, :7], out[:, f.q]


def on_the_ground(m, d, pose, landed):
    """The drawn feet sink up to 5 cm into the ground; here the legs bend until the soles are on it."""
    d.qpos[:] = pose
    J = np.zeros((6, m.nv))
    for _ in range(8):
        mujoco.mj_kinematics(m, d)
        mujoco.mj_comPos(m, d)
        for side in ("_l", "_r"):
            low = min(
                d.geom_xpos[g][1] - m.geom_size[g][0]
                for g in range(m.ngeom)
                if m.geom_contype[g] == 1
                and m.body(m.geom_bodyid[g]).name.endswith(side)
            )
            if low < 0 or landed:
                at = [
                    m.joint(j + side)
                    for j in (
                        "hip_flex",
                        "hip_out",
                        "hip_turn",
                        "knee",
                        "ankle",
                        "ankle_roll",
                    )
                ]
                foot = m.body("foot" + side).id
                mujoco.mj_jac(m, d, J[:3], J[3:], d.xpos[foot], foot)
                A = (
                    J[:, [j.dofadr[0] for j in at]]
                    * np.array([1, 1, 1, 0.1, 0.1, 0.1])[:, None]
                )
                step = A.T @ np.linalg.solve(
                    A @ A.T + 1e-5 * np.eye(6), [0, -low, 0, 0, 0, 0]
                )
                for j, x in zip(at, step):
                    d.qpos[j.qposadr[0]] = np.clip(d.qpos[j.qposadr[0]] + x, *j.range)
    return d.qpos.copy()


def fade(x):
    part = np.clip(x, 0.0, 1.0)
    return part * part * (3 - 2 * part)


def earlier_pull(ticks, aim, velocity, advance):
    """Retiming the muscle targets has to change their velocities by the same clock rate."""
    if not advance:
        return aim, velocity
    weight = fade((ticks + 0.26) / 0.18) * fade((END - TICK - ticks) / 0.18)
    sample = ticks + advance * weight
    if np.any(np.diff(sample) <= 0) or sample[-1] > ticks[-1]:
        raise ValueError("The muscle clock must run forward inside the fitted interval")
    path = CubicHermiteSpline(ticks, aim, velocity, extrapolate=False)
    return path(sample), path(sample, 1) * np.gradient(sample, TICK)[:, None]


class Swing:
    def __init__(self, hitter, path):
        self.h, self.m = hitter, hitter.model
        m = self.m
        self.names = [n for n, _ in hitter.muscles]
        self.q = np.array([m.jnt_qposadr[m.joint(n).id] for n in self.names])
        self.v = np.array([m.jnt_dofadr[m.joint(n).id] for n in self.names])
        self.u = np.array([m.actuator(n).id for n in self.names])
        lim = np.array([hitter.torque(k) for _, k in hitter.muscles])
        self.plus, self.minus, self.fades = lim.T
        self.kp, self.kd = np.array([soft(k) for _, k in hitter.muscles]).T
        self.lo = np.radians([RANGE[k][0] for _, k in hitter.muscles])
        self.hi = np.radians([RANGE[k][1] for _, k in hitter.muscles])
        ts, root, q = path
        self.path = CubicSpline(ts, q)
        self.root = CubicSpline(ts, root)
        self.ticks = np.arange(START, END - 1e-9, TICK)
        self.aim = self.path(self.ticks)
        self.aim_v = self.path(self.ticks, 1)
        self.fingers, self.hold, self.ready = None, None, None
        # Seconds after the hit at which the rear hand lets go; None keeps both on.
        self.release = None
        self.advance = 0.0
        self.sub = round(TICK / m.opt.timestep)
        self.sweet, self.front, self.back = (
            m.site("sweet").id,
            m.site("ball_l").id,
            m.site("ball_r").id,
        )
        self.learn = np.array(
            [i for i, n in enumerate(self.names) if not n.startswith("toe")]
        )
        self.bq = m.jnt_qposadr[m.joint("bat").id]
        self.bv = m.jnt_dofadr[m.joint("bat").id]
        self.hands = [m.body("hand_l").id, m.body("hand_r").id]
        self.batb = m.body("bat").id
        self.rear = [int(m.body(i).name.endswith("_r")) for i in range(m.nbody)]
        self.weight = 9.81 * m.body_subtreemass[1]
        self.feet = [m.body("foot_r").id, m.body("foot_l").id]
        self.presses = np.array(
            [np.interp(self.ticks, BRACE[:, 0], BRACE[:, k]) for k in (1, 2)]
        ).T
        if not hitter.fingers:
            for i, s in enumerate(("_l", "_r")):
                turn, at = GRIP[s]
                quat = np.zeros(4)
                mujoco.mju_mat2Quat(quat, turn.T.ravel())
                m.eq_data[i, :3] = 0
                m.eq_data[i, 3:6] = -turn.T @ at
                m.eq_data[i, 6:10] = quat
                m.eq_data[i, 10] = 0.3
        knots = START + BUMP * np.arange(-2, BUMPS + 2)
        parts = [
            BSpline.basis_element(knots[i : i + 5], extrapolate=False)
            for i in range(BUMPS)
        ]
        self.basis = np.nan_to_num(np.array([p(self.ticks) for p in parts])).T
        self.basis_v = np.nan_to_num(
            np.array([p.derivative()(self.ticks) for p in parts])
        ).T
        self.since = [
            max(0, int(np.flatnonzero(self.basis[:, i] > 0)[0]) - 1)
            for i in range(BUMPS)
        ]

    def let_go(self, release):
        """From then on the rear arm swings on by itself, down to his side."""
        self.release = release
        side = {
            "rear_plane": 15,
            "rear_lift": 35,
            "rear_turn": 0,
            "elbow_r": 55,
            "forearm_r": 85,
            "wrist_r": 0,
            "wrist_side_r": 0,
        }
        ts = np.arange(START, END + 0.02, 0.008)
        q = self.path(ts)
        k = np.clip((ts - release) / 0.22, 0, 1)
        k = k * k * (3 - 2 * k)
        for name, to in side.items():
            i = self.names.index(name)
            q[:, i] += (np.radians(to) - q[:, i]) * k
        self.path = CubicSpline(ts, q)
        self.aim, self.aim_v = self.path(self.ticks), self.path(self.ticks, 1)

    def lean(self, posed):
        """Bends the path toward a pose that reaches another ball (posed.py): fully there at contact."""
        ts = np.arange(START, END + 0.02, 0.008)
        w = np.interp(ts, [START, -0.26, -0.05, 0.03, END], [0, 0, 1, 1, 0.4])
        w = gaussian_filter1d(w, 2, mode="nearest")
        q, root = self.path(ts), self.root(ts)
        q = np.clip(q + w[:, None] * np.array(posed["joints"]), self.lo, self.hi)
        root[:, :3] += w[:, None] * np.array(posed["move"])
        turn = np.array(posed["turn"])
        for i, k in enumerate(w):
            by, out = np.zeros(4), np.zeros(4)
            mujoco.mju_axisAngle2Quat(
                by, turn / (np.linalg.norm(turn) + 1e-12), k * np.linalg.norm(turn)
            )
            mujoco.mju_mulQuat(out, by, root[i, 3:7])
            root[i, 3:7] = out
        q = self.planted(ts, root, q)
        self.path, self.root = CubicSpline(ts, q), CubicSpline(ts, root)
        self.aim, self.aim_v = self.path(self.ticks), self.path(self.ticks, 1)

    def planted(self, ts, root, q):
        """The legs bent so that each foot stays where the path had it: the body moves over its feet."""
        m, was, d = self.m, mujoco.MjData(self.m), mujoco.MjData(self.m)
        J = np.zeros((6, m.nv))
        legs = {}
        for side in ("_l", "_r"):
            joints = [
                m.joint(j + side)
                for j in (
                    "hip_flex",
                    "hip_out",
                    "hip_turn",
                    "knee",
                    "ankle",
                    "ankle_roll",
                )
            ]
            legs[side] = (m.body("foot" + side).id, joints)
        out = q.copy()
        for k, t in enumerate(ts):
            was.qpos[:7], was.qpos[self.q] = self.root(t), self.path(t)
            d.qpos[:7], d.qpos[self.q] = root[k], q[k]
            mujoco.mj_kinematics(m, was)
            for foot, joints in legs.values():
                for _ in range(20):
                    mujoco.mj_kinematics(m, d)
                    mujoco.mj_comPos(m, d)
                    mujoco.mj_jac(m, d, J[:3], J[3:], d.xpos[foot], foot)
                    turn = np.zeros(3)
                    mujoco.mju_subQuat(turn, was.xquat[foot], d.xquat[foot])
                    turn = d.xmat[foot].reshape(3, 3) @ turn
                    off = np.concatenate([was.xpos[foot] - d.xpos[foot], 0.1 * turn])
                    A = (
                        J[:, [j.dofadr[0] for j in joints]]
                        * np.array([1, 1, 1, 0.1, 0.1, 0.1])[:, None]
                    )
                    step = A.T @ np.linalg.solve(A @ A.T + 1e-4 * np.eye(6), off)
                    for j, x in zip(joints, step):
                        d.qpos[j.qposadr[0]] = np.clip(
                            d.qpos[j.qposadr[0]] + x, *j.range
                        )
            out[k] = d.qpos[self.q]
        return out

    def set_up(self, hips, advance):
        """Load over the same feet and begin pulling sooner, without changing the ball or clock."""
        move = np.asarray(hips, dtype=float)
        if move.shape != (3,) or not np.isfinite(move).all():
            raise ValueError("Expected three finite hip offsets in metres")
        if not np.isfinite(advance) or advance < 0:
            raise ValueError("Expected a nonnegative pull advance in seconds")
        # Only the initial state is posed. Keep the feet where they were and the bat in the fists.
        d = self.start()
        feet = [self.front, self.back]
        before = d.site_xpos[feet].copy()
        start = self.root(START)
        start[:3] += move
        legs = self.planted([START], [start], self.aim[:1])[0]
        d.qpos[self.q] = legs
        d.qpos[:3] += move
        d.qpos[self.bq : self.bq + 3] += move
        mujoco.mj_forward(self.m, d)
        if np.linalg.norm(d.site_xpos[feet] - before, axis=1).max() > 0.002:
            raise ValueError("The initial stance moved a foot by more than 2 mm")
        self.ready = d
        # Ease the legs back into their usual aim. No external force moves the pelvis.
        offset = legs - self.aim[0]
        weight = fade((0.02 - self.ticks) / 0.24)[:, None]
        self.aim += weight * offset
        self.aim_v += np.gradient(weight, TICK, axis=0) * offset
        self.advance = advance
        # A spline bump may now affect the muscles before its old restart point.
        earlier = int(np.ceil(advance / TICK)) + 1
        self.since = [max(0, tick - earlier) for tick in self.since]

    def shape(self, plan):
        off = np.zeros((len(self.ticks), len(self.names)))
        off_v = off.copy()
        P = plan.reshape(BUMPS, len(self.learn))
        off[:, self.learn] = self.basis @ P
        off_v[:, self.learn] = self.basis_v @ P
        return earlier_pull(
            self.ticks, self.aim + off, self.aim_v + off_v, self.advance
        )

    def balance(self, ts):
        """Where the middle of the weight and the front foot are on the path."""
        d, out = mujoco.MjData(self.m), []
        for t in ts:
            d.qpos[:7] = self.root(t)
            d.qpos[self.q] = self.path(t)
            self.place_bat(d)
            mujoco.mj_comPos(self.m, d)
            out.append(
                np.concatenate(
                    [d.subtree_com[1], d.site_xpos[self.front], d.site_xpos[self.back]]
                )
            )
        return np.array(out)

    def begin(self):
        """In the stance, moving as the path moves, the bat in the hands."""
        m, d = self.m, mujoco.MjData(self.m)
        d.qpos[:7] = self.root(START)
        d.qpos[3:7] /= np.linalg.norm(d.qpos[3:7])
        d.qpos[self.q] = self.aim[0]
        self.place_bat(d)
        # Stand on the ground, not in it.
        mujoco.mj_forward(m, d)
        low = min(
            d.geom_xpos[g][1] - m.geom_size[g][0]
            for g in range(m.ngeom)
            if m.geom_contype[g] == 1
        )
        d.qpos[1] -= low - 0.0005
        d.qpos[self.bq + 1] -= low - 0.0005
        if not self.h.fingers:
            d.eq_active[:] = 1
        mujoco.mj_forward(m, d)
        return d

    def place_bat(self, d):
        mujoco.mj_kinematics(self.m, d)
        R = d.xmat[self.hands[0]].reshape(3, 3)
        turn, at = GRIP["_l"]
        Rb = R @ turn.T
        d.qpos[self.bq : self.bq + 3] = d.xpos[self.hands[0]] - Rb @ at
        quat = np.zeros(4)
        mujoco.mju_mat2Quat(quat, Rb.ravel())
        d.qpos[self.bq + 3 : self.bq + 7] = quat

    def brace(self, d, i):
        """What it takes in his joints to press on the ground that hard with each foot."""
        out, J = np.zeros(self.m.nv), np.zeros((3, self.m.nv))
        for foot, load in zip(self.feet, self.presses[i]):
            if load > 0:
                mujoco.mj_jac(
                    self.m,
                    d,
                    J,
                    None,
                    d.xpos[foot] + d.xmat[foot].reshape(3, 3) @ [0, -0.07, 0.06],
                    foot,
                )
                out -= J[1] * load * self.weight
        return out[self.v]

    def torque(self, d, aim, aim_v, now, i):
        q, v = d.qpos[self.q], d.qvel[self.v]
        want = (
            self.kp * (aim - q)
            + self.kd * (aim_v - v)
            + d.qfrc_bias[self.v]
            + self.brace(d, i)
        )
        x = v / self.fades
        fade = lambda s: np.where(
            s > 0, np.clip((1 - s) / (1 + s), 0, 1), np.clip(1 - 2 * s, 1, STRETCHED)
        )
        want = np.clip(want, -self.minus * STRETCHED, self.plus * STRETCHED)
        now += (want - now) * (TICK / RISE)
        return np.clip(now, -self.minus * fade(-x), self.plus * fade(x))

    def run(self, plan, d=None, first=0, last=None, watch=None, pull=None):
        m = self.m
        aim, aim_v = self.shape(plan)
        if d is None:
            d = self.start()
        if pull is None:
            pull = self.calm(d)
        pull = pull.copy()
        n = last or len(self.ticks)
        keep = []
        for i in range(first, n):
            if watch:
                watch(i, d, pull)
            if self.release is not None and not self.fingers:
                d.eq_active[1] = self.ticks[i] < self.release
            if self.fingers:
                self.fingers.squeeze(d, self.hold(self.ticks[i]))
            d.ctrl[self.u] = self.torque(d, aim[i], aim_v[i], pull, i)
            mujoco.mj_step(m, d, self.sub)
            # The step advances qpos and qvel last. Refresh the markers and muscle
            # inputs at that same instant, just as when resuming a saved state.
            mujoco.mj_kinematics(m, d)
            mujoco.mj_comPos(m, d)
            mujoco.mj_comVel(m, d)
            mujoco.mj_rne(m, d, 0, d.qfrc_bias)
            keep.append(self.look(d, i))
        return d, np.array(keep)

    def grasp(self, hold):
        """From now on only fingers hold the bat, `hold(t)` newtons for each hand."""
        from grip import Grip

        self.fingers, self.hold = Grip(self), hold
        d = self.begin()
        self.fingers.close(d, hold(START))
        self.ready = d
        self.held = {side: self.fingers.place(d, side) for side in ("_l", "_r")}

    def start(self):
        if self.ready is None:
            return self.begin()
        return copy(self.ready)

    def calm(self, d):
        """What the muscles already do in the stance."""
        return np.clip(d.qfrc_bias[self.v] + self.brace(d, 0), -self.minus, self.plus)

    def slipped(self, d):
        """How far each hand has moved on the wood since the stance: metres along, radians round and over."""
        if self.fingers is None:
            return np.zeros(8)
        out = []
        for side in ("_l", "_r"):
            at, R = self.fingers.place(d, side)
            at0, R0 = self.held[side]
            D = R @ R0.T
            turn = (
                np.array([D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1]]) / 2
            )
            angle = np.arccos(np.clip((np.trace(D) - 1) / 2, -1, 1))
            turn *= angle / max(np.linalg.norm(turn), 1e-9) if angle > 1e-6 else 1
            out += [np.clip((at - at0)[1], -0.2, 0.2), *turn]
        return np.array(out)

    def loads(self, d):
        """What each joined hand does to the bat: newtons along it, newton metres round it and across it."""
        R = d.xmat[self.batb].reshape(3, 3)
        J = d.efc_J.reshape(-1, self.m.nv)
        out = np.zeros(8)
        for k in (0, 1):
            rows = (d.efc_type == 0) & (d.efc_id == k)
            push = J[rows][:, self.bv : self.bv + 6].T @ d.efc_force[rows]
            force = R.T @ push[:3]
            # About the middle of that hand, not about the knob.
            bend = push[3:] - np.cross([0, HELD_AT[k], 0], force)
            out[4 * k : 4 * k + 3] = force[1], push[4], np.hypot(bend[0], bend[2])
        return out

    def look(self, d, i):
        hands = (
            self.slipped(d)
            if self.fingers
            else self.loads(d)
            if i % LOADS == LOADS - 1
            else np.zeros(8)
        )
        s = d.site_xpos[self.sweet]
        w, v = d.qvel[self.bv + 3 : self.bv + 6], d.qvel[self.bv : self.bv + 3]
        R = d.xmat[self.batb].reshape(3, 3)
        vel = v + np.cross(R @ w, s - d.xpos[self.batb])
        return np.concatenate(
            [
                d.qpos[:7],
                d.qpos[self.q],
                s,
                vel,
                R[:, 1],
                d.subtree_com[1],
                hands,
                d.site_xpos[self.front],
                self.stands(d),
                d.site_xpos[self.back],
            ]
        )

    def stands(self, d):
        """How hard the front and the rear foot press on the ground, in body weights."""
        m, out, f = self.m, np.zeros(2), np.zeros(6)
        for c in range(d.ncon):
            k = d.contact[c]
            body = max(m.geom_bodyid[k.geom1], m.geom_bodyid[k.geom2])
            if (
                min(m.geom_bodyid[k.geom1], m.geom_bodyid[k.geom2]) == 0
                and body != self.batb
            ):
                mujoco.mj_contactForce(m, d, c, f)
                out[self.rear[body]] += f[0]
        return out / self.weight


def holding(newton, release=None, open_in=0.03):
    """How hard each hand holds over time; the rear hand can let go after the hit."""

    return partial(_hold, newton, release, open_in)


def _hold(newton, release, open_in, t):
    rear = newton
    if release is not None and t > release:
        rear = newton * max(0.0, 1 - (t - release) / open_in)
        if t > release + open_in:
            rear = -15.0
    return {"_l": newton, "_r": rear}


def prepare(options, *, squeeze=0, release=None, dense=False):
    """Use the same stance, grip and posed path to learn, tune, measure and bake."""
    real = squeeze > 0
    hitter = Hitter(
        options["cm"],
        options["kg"],
        options["strong"],
        fingers=real,
        step=0.0005 if real else 0.001,
    )
    if dense:
        hitter.model.opt.jacobian = mujoco.mjtJacobian.mjJAC_DENSE
    ref, path = load(options["pitch"], hitter)
    swing = Swing(hitter, path)
    if release is not None:
        swing.let_go(release)
    if real:
        swing.grasp(holding(squeeze, release))
    if options.get("posed"):
        swing.lean(options["posed"])
    if options.get("setup"):
        swing.set_up(**options["setup"])
    return ref, swing


def load(name, hitter, folder=None):
    folder = folder or environ.get("SWING_TRIAL_DIR", "/tmp/sw")
    ref = json.loads((Path(folder) / "ref" / f"{name}.json").read_text())
    with (Path(folder) / "chain" / f"{name}.pkl").open("rb") as stream:
        chain = pickle.load(stream)
    bare = (
        hitter
        if not hitter.fingers
        else Hitter(hitter.cm, hitter.kg, hitter.strong, fingers=False)
    )
    return ref, drawn_path(ref, bare, chain)
