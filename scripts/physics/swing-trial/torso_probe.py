"""Replay trusted local fits without training. Use SWING_TRIAL_DIR as in README.md.

python torso_probe.py --squeeze 550 high.json low.json

One JSON line per plan. Zero is the scheduled target time, even on a miss.
The right-handed hitter's +x points left toward the pitcher, +y up, +z forward.
Turn, bend and side are signed degrees about local Y, X, Z in that order
(body.py, aim.turned and export.turns). Positive turn faces left, positive
bend tips forward and positive side tips right. Tilt measures the angle
between the two up axes. Twist removes the shortest tilt first, so it can
differ from the first hinge's turn when bend and side act together.
"""

import argparse
import json
from math import atan2, degrees, hypot
from pathlib import Path

import numpy as np

MARKS_MS = {-100, -2, 0, 2, 50, 98, 100, 102, 150, 200}


def tilt(r):
    """Inclination of the local up column, including angles past horizontal."""
    return degrees(atan2(hypot(r[0, 1], r[2, 1]), r[1, 1]))


def angles(pelvis, chest, head):
    """Signed hinge angles, combined tilt and axial twist from MuJoCo body frames."""
    row = {
        "pelvisWorldTilt": tilt(pelvis),
        "chestWorldTilt": tilt(chest),
        "headWorldTilt": tilt(head),
    }
    for name, r in (("waist", pelvis.T @ chest), ("neck", chest.T @ head)):
        row[name + "Turn"] = degrees(atan2(r[0, 2], r[2, 2]))
        row[name + "Bend"] = degrees(atan2(-r[1, 2], hypot(r[0, 2], r[2, 2])))
        row[name + "Side"] = degrees(atan2(r[1, 0], r[1, 1]))
        row[name + "Tilt"] = tilt(r)
        # The signed Y twist of the rotation after aligning the two up axes.
        row[name + "Twist"] = degrees(atan2(r[0, 2] - r[2, 0], r[0, 0] + r[2, 2]))
    return row


def miss(sweet, target):
    delta = (sweet - target) * 1000
    return {"missMm": delta.tolist(), "distanceMm": float(np.linalg.norm(delta))}


def support_window(ms, front, rear, loads):
    """Measured foot marker travel and support in the same fixed window on both pitches."""
    if not np.all(np.diff(ms) > 0):
        raise ValueError("Support samples must increase through zero")
    start, stop = np.searchsorted(ms, [-100, 100])
    if stop >= len(ms) or ms[start] != -100 or ms[stop] != 100:
        raise ValueError("Missing endpoints of the 200 ms support window")
    clock = ms[start : stop + 1]
    if 0 not in clock or not np.all(np.diff(clock) == clock[1] - clock[0]):
        raise ValueError("Need a regular support clock including zero")
    hit = start + int(np.searchsorted(clock, 0))

    def drift(foot):
        offset = foot[start : stop + 1] - foot[start]
        return float(1000 * np.hypot(offset[:, 0], offset[:, 2]).max())

    # Each contact force belongs to the step ending at that row. The first
    # point anchors travel, but the preceding step is outside this window.
    unsupported = np.all(loads[start + 1 : stop + 1] == 0, axis=1)
    return {
        "frontTravelMm": drift(front),
        "rearTravelMm": drift(rear),
        "frontLoadAtZeroBW": float(loads[hit, 0]),
        "rearLoadAtZeroBW": float(loads[hit, 1]),
        "zeroLoadMs": int(np.diff(clock)[unsupported].sum()),
    }


def foot_samples(seen, n):
    """Read the two ball-of-foot markers and ground loads from Swing.look."""
    return seen[:, n + 27 : n + 30], seen[:, n + 32 : n + 35], seen[:, n + 30 : n + 32]


def probe(options, squeeze=None, every=False):
    import swing as S
    from learn import lesson_for

    if squeeze is None:
        squeeze = options.get("squeeze") or 0
    lesson = lesson_for(options, squeeze)
    swing = lesson.s
    bodies = [swing.m.body(n).id for n in ("pelvis", "chest", "head")]
    hinges = {
        part + axis.title(): swing.m.joint(f"{part}_{axis}").qposadr[0]
        for part in ("waist", "neck")
        for axis in ("turn", "bend", "side")
    }
    rows = []
    joint_error = 0.0

    def sample(t, d):
        nonlocal joint_error
        values = angles(*(d.xmat[b].reshape(3, 3) for b in bodies))
        # Cross-check the decomposition against the actual hinge coordinates.
        for key, index in hinges.items():
            joint_error = max(joint_error, abs(values[key] - degrees(d.qpos[index])))
        rows.append(
            {
                "ms": round(t * 1000),
                **values,
                "pelvisM": d.xpos[bodies[0]].tolist(),
                "waistM": d.xpos[bodies[1]].tolist(),
                "neckM": d.xpos[bodies[2]].tolist(),
                "headComM": d.xipos[bodies[2]].tolist(),
            }
        )

    # watch observes the start of each step. seen stores its integrated end.
    final, seen = swing.run(
        np.asarray(options["plan"]), watch=lambda i, d, _: sample(swing.ticks[i], d)
    )
    sample(S.END, final)
    if rows[lesson.hit + 1]["ms"] != 0:
        raise ValueError("Lesson hit and probe clocks disagree")
    first = 7 + lesson.n
    sweet = seen[lesson.hit, first : first + 3]
    peaks = {
        key: max(rows, key=lambda row: abs(row[key]))["ms"]
        for key in rows[0]
        if key.endswith(("Tilt", "Twist", "Bend", "Side", "Turn"))
    }
    keep = MARKS_MS | set(peaks.values()) | {rows[0]["ms"], rows[-1]["ms"]}
    return {
        "pitch": options["pitch"],
        "cm": options["cm"],
        "kg": options["kg"],
        "strong": options["strong"],
        "bulk": swing.h.bulk,
        "softness": swing.h.softness,
        "squeezeN": squeeze,
        "targetM": lesson.ball.tolist(),
        "sweetAtZeroM": sweet.tolist(),
        **miss(sweet, lesson.ball),
        "maxHingeDisagreementDeg": joint_error,
        "peakAbsMs": peaks,
        "support": support_window(
            np.array([row["ms"] for row in rows[1:]]),
            *foot_samples(seen, lesson.n),
        ),
        "samples": [row for row in rows if every or row["ms"] in keep],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plans", nargs="+", type=Path)
    parser.add_argument(
        "--squeeze", type=float, help="newtons per hand, defaults to the saved grip"
    )
    parser.add_argument("--all", action="store_true", help="keep every solver sample")
    args = parser.parse_args()
    failed = False
    for path in args.plans:
        try:
            result = probe(json.loads(path.read_text()), args.squeeze, args.all)
            line = json.dumps({"trial": path.name, **result}, allow_nan=False)
        except (OSError, ValueError, RuntimeError, KeyError, TypeError) as error:
            failed = True
            line = json.dumps(
                {"trial": path.name, "error": f"{type(error).__name__}: {error}"}
            )
        print(line, flush=True)
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
