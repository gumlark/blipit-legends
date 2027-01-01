"""Re-score or continue a fitted swing without resetting the hitter, grip or pitch."""

import argparse
import json
from pathlib import Path

import learn
import numpy as np


def resume(source, posture, *, rounds=0, cores=1):
    """Change only the posture objective. Zero rounds measures the untouched plan."""
    if rounds < 0 or cores < 1:
        raise ValueError("Expected nonnegative rounds and at least one worker")
    options = {**source, "posture": posture, "rounds": rounds, "cores": cores}
    for key in ("cost", "report", "off", "plan", "out"):
        options.pop(key, None)
    lesson = learn.lesson_for(options, options.get("squeeze", 0))
    plan, cost, seen = learn.teach(
        lesson, np.array(source["plan"], dtype=float), rounds=rounds, cores=cores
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
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose a new output file to preserve the earlier trial")
    result = resume(
        json.loads(args.source.read_text()),
        args.posture,
        rounds=args.rounds,
        cores=args.cores,
    )
    result.update(start=str(args.source), out=str(args.output))
    with args.output.open("x") as stream:
        json.dump(result, stream, allow_nan=False)
