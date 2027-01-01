"""Teaches a swing: finds what the muscles have to aim along so that the barrel meets the pitch.

python learn.py <pitch> <out.json> [--mph 72] [--cm 186 --kg 95 --strong 1] [--start other.json] [--rounds 25]
"""

import argparse
import json
import time
from multiprocessing import Pool
from pathlib import Path

import mujoco
import numpy as np
import swing as S
from aim import UNIT
from body import SWEET
from posture import Posture
from scipy.ndimage import gaussian_filter1d
from swing_rotation import hip_turn_rate

STATE = mujoco.mjtState.mjSTATE_INTEGRATION


def ball_at(ref, scale):
    """Where the drawn sweet spot meets the ball, and how the bat lies there."""
    row = min(ref["rows"], key=lambda r: abs(r["t"]))
    p = row["pose"]
    low = (
        np.array(p["handL"])
        + 0.088 * np.array(p["handDirL"])
        + 0.03 * np.array(p["palmL"])
    )
    bat = UNIT(np.array(p["batDir"]))
    return low * ref["physique"]["height"] + bat * (0.042 + SWEET - 0.11), bat


class Lesson:
    def __init__(
        self,
        swing,
        ball,
        bat,
        mph=72.0,
        attack=10.0,
        release=None,
        weights=None,
        follow=(0, 0, 0),
        posture=None,
    ):
        self.release = release
        self.s, self.ball, self.bat = swing, ball, bat
        self.fast, self.attack = mph / 2.23694, np.radians(attack)
        self.n = len(swing.names)
        self.posture = None if posture is None else Posture(swing.names, **posture)
        self.hit = round(-S.START / S.TICK) - 1
        self.every = np.arange(9, len(swing.ticks), 10)
        self.w = {
            "miss": 150,
            "deep": 100,
            "speed": 3,
            "attack": 20,
            "spray": 8,
            "bat": 12,
            "path": 0.35,
            "root": 3,
            "com": 6,
            "foot": 5,
            "stand": 5,
            "bob": 4,
            "back": 700,
            "hips": 3,
            "knee": 25,
            "upright": 5,
            "limit": 25,
            "plan": 0.25,
            "jerk": 0.3,
            **(weights or {}),
        }
        self.t = swing.ticks[self.every] + S.TICK
        self.path, self.root = swing.path(self.t), swing.root(self.t)
        free = np.ones(self.n)
        for i, n in enumerate(swing.names):
            if n.startswith("toe"):
                free[i] = 0.1
        after = np.where(self.t > 0.01, 2.0, 0.7)[:, None]
        for i, n in enumerate(swing.names):
            if n.startswith("waist"):
                free[i] = 1.6
            # He keeps his head up and his eyes where they belong.
            if n.startswith("neck"):
                free[i] = 3
        self.free = free * after
        # After the hit the trunk comes up with the recorded one; left loose it folds over its own swing.
        for i, n in enumerate(swing.names):
            if n.startswith("waist"):
                self.free[self.t > 0.01, i] *= self.w["upright"]
        self.steady = after
        self.lands = np.where(self.t > -0.14, 1.5, 0.5)[:, None] * [1, 3, 1]
        self.com, self.foot, self.back = np.split(swing.balance(self.t), 3, axis=1)
        # The drawn swing drops and rises faster than anybody falls, so of its bobbing only half is asked.
        calm = gaussian_filter1d(self.com[:, 1], 2, mode="nearest")
        calm = calm[0] + 0.5 * (calm - calm[0])
        self.root[:, 1] += calm - self.com[:, 1]
        self.com[:, 1] = calm
        # What force plates under hitters show, in body weights: never both feet off the ground, and the
        # front foot takes over from its landing to the hit (Orishimo 2024: 1.6, give or take 0.3).
        # For a ball elsewhere a hitter strides and bends toward it: the landing and the height go part
        # of the way the ball has moved.
        move = np.array(follow)
        self.foot += move * [0.5, 0, 0.5]
        self.root[:, 1] += 0.5 * move[1]
        self.com[:, 1] += 0.5 * move[1]
        self.least = np.where(self.t < 0.05, 0.7, 0.5)
        self.front = np.where(self.t < -0.11, 0, np.where(self.t < 0.03, 0.6, 0.4))

    def misses(self, seen, plan):
        n, w = self.n, self.w
        at = seen[self.hit]
        sweet, vel, bat = at[7 + n : 10 + n], at[10 + n : 13 + n], at[13 + n : 16 + n]
        flat = np.hypot(vel[0], vel[2])
        out = [
            (sweet - self.ball) * [w["deep"], w["miss"], w["miss"]],
            [w["speed"] * (self.fast - np.linalg.norm(vel))],
            [
                w["attack"] * (np.arctan2(vel[1], flat) - self.attack),
                w["spray"] * np.arctan2(vel[2], vel[0]),
            ],
            (bat - self.bat) * w["bat"],
        ]
        some = seen[self.every]
        q = some[:, 7 : 7 + n]
        out.append(((q - self.path) * self.free * w["path"]).ravel())
        root = some[:, :7] - self.root
        out.append((root * w["root"] * self.steady).ravel())
        com = some[:, 16 + n : 19 + n] - self.com
        out.append((com * w["com"] * self.steady).ravel())
        # The front foot stays where it landed; without this he hops as he hits.
        out.append(
            ((some[:, 27 + n : 30 + n] - self.foot) * w["foot"] * self.lands).ravel()
        )
        steps = seen[:, 30 + n : 32 + n].reshape(-1, 10, 2).mean(1)
        both, front = steps.sum(1), steps[:, 0]
        out.append(
            w["stand"] * (np.maximum(both - 1.8, 0) + np.maximum(self.least - both, 0))
        )
        out.append(
            w["stand"]
            * (np.maximum(front - 1.6, 0) + np.maximum(self.front - front, 0))
        )
        out.append(w["bob"] * np.gradient(some[:, 17 + n], 0.02))
        # His rear foot turns on its toe, which stays by the ground.
        out.append(w["back"] * np.maximum(some[:, 33 + n] - self.back[:, 1], 0))
        if self.s.fingers:
            # Hands that slip on the wood cost: he has to move so that his fingers can hold it.
            slip = some[:, 19 + n : 27 + n] * np.tile([30, 2.5, 2.5, 2.5], 2)
            if self.release is not None:
                slip[self.t > self.release, 4:] = 0
            out.append(slip.ravel())
        else:
            # Joined hands may only do what gripping ones could: fingers hold about this much along the
            # handle and round it, and only the lower hand has the knob to pull on.
            load = seen[S.LOADS - 1 :: S.LOADS, 19 + n : 27 + n]
            pull, twist = load[:, [0, 4]], load[:, [1, 5]]
            early = (self.s.ticks[S.LOADS - 1 :: S.LOADS] < -0.1)[:, None]
            low = np.where(early, [-100, -100], [-900, -320])
            high = np.where(early, [70, 70], [120, 320])
            out.append(
                (
                    0.02 * (np.maximum(pull - high, 0) + np.maximum(low - pull, 0))
                ).ravel()
            )
            out.append((0.25 * np.maximum(np.abs(twist) - 7, 0)).ravel())
            out.append((0.12 * np.maximum(load[:, [2, 6]] - 19, 0)).ravel())
        # The hips of measured hitters turn about 714 degrees a second (Welch 1995); without this asked,
        # keeping the back toe down slows them.
        turn = some[self.t < 0.02, 3:7]
        rate = hip_turn_rate(turn, 10 * S.TICK)
        out.append([w["hips"] * max(np.radians(700) - rate.max(), 0)])
        # Hitters' front knee is nearly straight at the ball: 11 to 20 degrees (Welch 1995, Escamilla 2009).
        knee = seen[self.hit, 7 + self.s.names.index("knee_l")]
        out.append([w["knee"] * max(knee - np.radians(20), 0)])
        over = np.maximum(q - self.s.hi, 0) + np.maximum(self.s.lo - q, 0)
        out.append((over * w["limit"]).ravel())
        P = plan.reshape(S.BUMPS, -1)
        out += [(w["plan"] * P).ravel(), (w["jerk"] * np.diff(P, 2, axis=0)).ravel()]
        if self.posture is not None:
            out.append(self.posture.residuals(seen))
        return np.concatenate(out)


L = None


def lesson_for(options, squeeze=0):
    """Recreate the same pitch, stance, grip and scoring for a fit and its replay."""
    release = options.get("release")
    ref, swing = S.prepare(options, squeeze=squeeze, release=release)
    ball, bat = ball_at(ref, swing.h.scale)
    shift = options.get("shift", (0, 0, 0))
    follow = shift
    if options.get("posed"):
        # The path itself strides and bends to the pitch.
        bat, follow = np.asarray(options["posed"]["bat"]), (0, 0, 0)
    return Lesson(
        swing,
        ball + np.asarray(shift),
        bat,
        mph=options["mph"],
        release=release,
        weights=options.get("weights"),
        follow=follow,
        posture=options.get("posture"),
    )


def start_worker(lesson):
    """A spawned process starts with its own module globals."""
    global L
    L = lesson


def snapshots(plan):
    """The body at the moment each bump begins, so that a changed bump needs only what follows."""
    s = L.s
    size = mujoco.mj_stateSize(s.m, STATE)
    keep = {}
    marks = set(s.since)

    def watch(i, d, pull):
        if i in marks:
            x = np.zeros(size)
            mujoco.mj_getState(s.m, d, x, STATE)
            keep[i] = (x, pull.copy())

    _, seen = s.run(plan, watch=watch)
    return keep, seen


def column(job):
    i, plan, keep, seen, base, eps = job
    s = L.s
    bump = i // len(s.learn)
    first = s.since[bump]
    p = plan.copy()
    p[i] += eps
    d = mujoco.MjData(s.m)
    mujoco.mj_setState(s.m, d, keep[first][0], STATE)
    if not s.h.fingers:
        d.eq_active[:] = 1
    mujoco.mj_forward(s.m, d)
    _, rest = s.run(p, d=d, first=first, pull=keep[first][1])
    return (L.misses(np.vstack([seen[:first], rest]), p) - base) / eps


def attempt(plan):
    try:
        _, seen = L.s.run(plan)
        r = L.misses(seen, plan)
        return (r @ r if np.isfinite(r).all() else 1e12), seen, r
    except Exception:  # noqa: BLE001
        return 1e12, None, None


def report(lesson, seen):
    n = lesson.n
    at = seen[lesson.hit]
    sweet, vel, bat = at[7 + n : 10 + n], at[10 + n : 13 + n], at[13 + n : 16 + n]
    q = seen[:, 7 : 7 + n]
    over = np.degrees(
        np.maximum(np.maximum(q - lesson.s.hi, lesson.s.lo - q), 0).max(0)
    )
    k = int(over.argmax())
    return {
        "mph": round(float(np.linalg.norm(vel)) * 2.23694, 1),
        "missMm": [round(float(x) * 1000) for x in sweet - lesson.ball],
        "attack": round(
            float(np.degrees(np.arctan2(vel[1], np.hypot(vel[0], vel[2])))), 1
        ),
        "spray": round(float(np.degrees(np.arctan2(vel[2], vel[0]))), 1),
        "tilt": round(float(np.degrees(np.arcsin(-bat[1]))), 1),
        **(
            {
                "slip": [
                    round(float(x), 1)
                    for x in np.abs(seen[: lesson.hit, 19 + n : 27 + n]).max(0)
                    * np.tile([1000, 57.3, 57.3, 57.3], 2)
                ]
            }
            if lesson.s.fingers
            else {
                "pull": [
                    int(x)
                    for x in (
                        seen[:, 19 + n].min(),
                        seen[:, 19 + n].max(),
                        seen[:, 23 + n].min(),
                        seen[:, 23 + n].max(),
                    )
                ],
                "twist": round(float(np.abs(seen[:, [20 + n, 24 + n]]).max()), 1),
            }
        ),
        "feet": np.round(
            seen[:, 30 + n : 32 + n].reshape(-1, 20, 2).mean(1).T, 1
        ).tolist(),
        "bend": round(float(seen[:, [21 + n, 25 + n]].max())),
        "over": [lesson.s.names[k], round(float(over[k]), 1)],
    }


def best_step(attempts, current, start, accept=None):
    """Try lower-cost steps in order. An invalid first choice must not hide a valid one."""
    for k in sorted(range(len(attempts)), key=lambda i: attempts[i][0]):
        cost, motion, _ = attempts[k]
        if (
            cost < current
            and motion is not None
            and (accept is None or accept(start, motion))
        ):
            return k
    return None


def teach(
    lesson,
    plan=None,
    rounds=25,
    say=print,
    cores=4,
    patience=3,
    save=None,
    *,
    accept=None,
):
    global L
    L = lesson
    s = lesson.s
    size = S.BUMPS * len(s.learn)
    plan = np.zeros(size) if plan is None else plan.copy()
    cost, seen, base = attempt(plan)
    damp, stuck = 1.0, 0
    say(0, round(cost, 2), report(lesson, seen))
    if rounds == 0:
        return plan, cost, seen
    start = seen
    with Pool(cores, initializer=start_worker, initargs=(lesson,)) as pool:
        for r in range(1, rounds + 1):
            t = time.time()
            # Feet that lift and land make single slopes noisy: look near and far in turn.
            eps = (1e-2, 3e-3, 1e-3)[r % 3]
            keep, seen = snapshots(plan)
            base = lesson.misses(seen, plan)
            J = np.array(
                pool.map(
                    column, [(i, plan, keep, seen, base, eps) for i in range(size)], 8
                )
            ).T
            J = np.nan_to_num(np.clip(J, -1e4, 1e4))
            before = cost
            # Several steps on one set of slopes, corrected by what each step taught (Broyden).
            for _ in range(8):
                A, g = J.T @ J, J.T @ base
                tries = [damp * k for k in (0.1, 0.5, 2.0, 10.0)]
                steps = [
                    np.clip(-np.linalg.solve(A + x * np.eye(size), g), -0.25, 0.25)
                    for x in tries
                ]
                got = pool.map(attempt, [plan + x for x in steps], 1)
                for x, (c, _, res) in zip(steps, got):
                    if c < 1e11:
                        J += np.outer(res - base - J @ x, x) / (x @ x + 1e-9)
                k = best_step(got, cost, start, accept)
                if k is not None:
                    small = got[k][0] > 0.99 * cost
                    plan, cost, damp = plan + steps[k], got[k][0], max(tries[k], 1e-3)
                    seen, base = got[k][1], got[k][2]
                    if small:
                        break
                else:
                    damp *= 10
                    if damp > 1e4:
                        break
            gain = 1 - cost / before
            say(r, round(cost, 2), report(lesson, seen), f"{time.time() - t:.0f}s")
            if save:
                save(plan, cost, seen)
            stuck = stuck + 1 if gain < 0.004 else 0
            damp = min(damp, 100)
            if stuck == patience:
                break
    return plan, cost, seen


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("pitch")
    a.add_argument("out")
    a.add_argument("--mph", type=float, default=72)
    a.add_argument("--cm", type=float, default=186)
    a.add_argument("--kg", type=float, default=95)
    a.add_argument("--strong", type=float, default=1)
    a.add_argument("--bulk", type=float, default=0.0, help="roster build, from -1 to 1")
    a.add_argument(
        "--softness", type=float, default=0.0, help="roster softness, from 0 to 0.8"
    )
    a.add_argument(
        "--posture", type=json.loads, help="optional torso targets and weight as JSON"
    )
    a.add_argument("--start")
    a.add_argument("--rounds", type=int, default=25)
    a.add_argument(
        "--squeeze", type=float, default=0, help="newtons a hand; 0 joins hands and bat"
    )
    a.add_argument(
        "--release",
        type=float,
        help="seconds after the hit at which the rear hand lets go",
    )
    a.add_argument("--cores", type=int, default=4)
    a.add_argument(
        "--weights",
        type=json.loads,
        default={},
        help="what to weigh otherwise, such as '{\"com\": 2}'",
    )
    a.add_argument(
        "--shift",
        type=float,
        nargs=3,
        default=(0, 0, 0),
        help="metres to move the ball to meet, as a right-hander's: back to front, up, away",
    )
    a.add_argument(
        "--posed",
        type=lambda f: json.loads(Path(f).read_text()),
        help="a pose from posed.py to learn around, with the --shift it was made for",
    )
    o = a.parse_args()
    lesson = lesson_for(vars(o), o.squeeze)
    plan = np.array(json.loads(Path(o.start).read_text())["plan"]) if o.start else None

    def save(plan, cost, seen):
        with Path(o.out).open("w") as stream:
            json.dump(
                {
                    **vars(o),
                    "cost": cost,
                    "report": report(lesson, seen),
                    "plan": plan.tolist(),
                },
                stream,
            )

    save(
        *teach(
            lesson,
            plan,
            o.rounds,
            say=lambda *x: print(*x, flush=True),
            cores=o.cores,
            save=save,
        )
    )
