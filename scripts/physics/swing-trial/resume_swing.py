"""Re-score or continue a fitted swing without resetting the hitter, grip or pitch."""

import argparse
import json
from functools import partial
from pathlib import Path

import learn
import numpy as np
from torso_probe import foot_samples, support_window


def preserves_hit(lesson, start, candidate):
    """Compare integrated rows at the original time and target, before export or reach."""
    n, i = lesson.n, lesson.hit
    # Each integrated row belongs to the end of its step, as in Lesson.hit.
    ticks = lesson.s.ticks
    ms = np.rint((ticks + (ticks[1] - ticks[0])) * 1000).astype(int)
    if ms[i] != 0:
        raise ValueError("Lesson hit and support clocks disagree")

    def limits(rows):
        sweet = rows[i, 7 + n : 10 + n]
        support = support_window(ms, *foot_samples(rows, n))
        return np.array(
            [
                np.linalg.norm(sweet - lesson.ball),
                float(support["frontLoadAtZeroBW"] <= 0),
                support["zeroLoadMs"],
                *lesson.posture.residuals(rows[i : i + 1]),
            ]
        )

    return bool(np.all(limits(candidate) <= limits(start)))


def resume(source, posture, *, rounds=0, cores=1, preserve_hit=False):
    """Change only the posture objective. Zero rounds measures the untouched plan."""
    if rounds < 0 or cores < 1:
        raise ValueError("Expected nonnegative rounds and at least one worker")
    options = {**source, "posture": posture, "rounds": rounds, "cores": cores}
    for key in ("cost", "report", "off", "plan", "out"):
        options.pop(key, None)
    options.pop("preserveHit", None)
    options.pop("planChanged", None)
    lesson = learn.lesson_for(options, options.get("squeeze", 0))
    checks = {}
    if preserve_hit:
        if lesson.posture is None:
            raise ValueError("A guarded trial needs posture targets")
        checks["accept"] = partial(preserves_hit, lesson)
    plan, cost, seen = learn.teach(
        lesson,
        np.array(source["plan"], dtype=float),
        rounds=rounds,
        cores=cores,
        **checks,
    )
    if preserve_hit:
        options.update(
            preserveHit=True, planChanged=not np.array_equal(plan, source["plan"])
        )
    return {
        **options,
        "plan": plan.tolist(),
        "cost": float(cost),
        "report": learn.report(lesson, seen),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--posture", type=json.loads, required=True)
    parser.add_argument("--rounds", type=int, default=0)
    parser.add_argument("--cores", type=int, default=1)
    parser.add_argument(
        "--preserve-hit",
        action="store_true",
        help="Reject steps that worsen target error, support or posture at the planned hit",
    )
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose a new output file to preserve the earlier trial")
    result = resume(
        json.loads(args.source.read_text()),
        args.posture,
        rounds=args.rounds,
        cores=args.cores,
        preserve_hit=args.preserve_hit,
    )
    result.update(start=str(args.source), out=str(args.output))
    with args.output.open("x") as stream:
        json.dump(result, stream, allow_nan=False)
