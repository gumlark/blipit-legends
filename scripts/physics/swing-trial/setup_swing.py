"""Replay a fitted plan with an earlier pull and a different load over the same feet.

    python setup_swing.py input.json output.json --hips X Y Z --advance SECONDS

The target stays in the original frame. The only change to the initial pose is a
shift of the torso with bent legs. The bat and both hands move with it.
"""

import argparse
import json
from pathlib import Path

import learn
import numpy as np


def adjusted(source, hips, advance, squeeze):
    options = {
        **source,
        "setup": {"hips": hips, "advance": advance},
        "squeeze": squeeze,
    }
    lesson = learn.lesson_for(options, squeeze)
    plan = np.asarray(options["plan"])
    _, seen = lesson.s.run(plan)
    error = lesson.misses(seen, plan)
    options.pop("off", None)
    return {
        **options,
        "report": learn.report(lesson, seen),
        "cost": float(error @ error),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--hips",
        type=float,
        nargs=3,
        required=True,
        help="metres toward the pitcher, upward and toward the plate",
    )
    parser.add_argument("--advance", type=float, required=True)
    parser.add_argument("--squeeze", type=float, default=550)
    args = parser.parse_args()
    result = adjusted(
        json.loads(args.source.read_text()), args.hips, args.advance, args.squeeze
    )
    with args.output.open("x") as stream:
        json.dump(result, stream)
    print(result["report"])
