"""Make reproducible alternate-take sheets from the game's own manifest. No audio is replaced.

Use from the repository root with a new scratch directory for each recording pass.
By default, plan one alternate only for lines without any. To fill three performances
per speaker and line, run plan.py OUT --seed 42 --remaining-takes. This keeps the
manifest wording exactly, including its lack of punctuation. Only installed takes
count. Reconcile any pending reviews before rendering with a fresh seed.
The normalized text is a first draft. Check phrasing, names and emphasis before accepting takes.
"""
import argparse
import json
import random
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOTH = HERE.parents[3] / "public/broadcast/booth"
LEADS = {"0": "The pitcher takes a look around.", "1": "You can see it from here."}
TAIL = "We'll take a moment."
GUARDS = {text.lower().rstrip(".") for text in [*LEADS.values(), TAIL]}
BIG = ("base hit", "home run", "strike three", "strikes out", "tie game", "wins it",
       "a double", "out at", "caught", "he scores", "a triple", "what a", "is gone")


def scene(out, seed, index, role, voice, lines):
    # Give the model room on both ends. Neither guard belongs in the game.
    roll = [LEADS[role], *lines, TAIL]
    return {
        "out": (out / f"take-{seed}-{index:04}.wav").as_posix(),
        "seed": seed + index,
        "max": 175 + sum(len(s) * 2 for s in roll),
        "voices": {role: (HERE / (voice + ".flac")).relative_to(HERE.parents[3]).as_posix()},
        "cfg": 1.3 if role == "1" else 1.4,
        "lines": [[role, s] for s in roll],
    }


def sponsors(out, seed, passes):
    """Record each speaker separately. The writer joins the three parts on air."""
    read = """
        import { ALTERNATES, CREDITS } from './packages/broadcast/src/booth/writer/phrases/commercials.ts';
        console.log(JSON.stringify([Object.values(ALTERNATES), Object.values(CREDITS).flatMap(Object.values)]));
    """
    spots, credits = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", read], cwd=HERE.parents[3]
    ))
    walt = [line for first, _, last in spots for line in (first, last)] + credits
    jim = [question for _, question, _ in spots]
    rng = random.Random(seed)
    result = []
    for role, voice, lines in (("0", "walt-tv", walt), ("1", "jim", jim)):
        for _ in range(passes):
            rng.shuffle(lines)
            for start in range(0, len(lines), 8):
                result.append(scene(out, seed, len(result), role, voice, lines[start:start + 8]))
    return result


def remaining_groups(manifest, names):
    """Keep each performance of the same line in a separate pass and scene."""
    from publish import key_of

    groups = {}
    used = set()
    clips = manifest["clips"]
    extras = manifest.get("alternates", {})
    for speaker, bank in extras.items():
        if speaker not in clips or bank.keys() - clips[speaker].keys():
            raise ValueError(f"Unknown alternate line for {speaker}")
    for speaker, calls in clips.items():
        role = {"play_by_play": "0", "color": "1"}[speaker]
        keys = set()
        for text, original in sorted(calls.items()):
            key = key_of(text)
            if not key or key in GUARDS or key in keys:
                raise ValueError(f"Reserved or duplicate line: {speaker} {text}")
            keys.add(key)
            takes = extras.get(speaker, {}).get(text, [])
            if not isinstance(takes, list) or len(takes) > 2:
                raise ValueError(f"Invalid alternate list: {speaker} {text}")
            for stem in [original, *takes]:
                if not isinstance(stem, str) or not stem or stem in used:
                    raise ValueError(f"Missing or duplicate recording: {stem}")
                used.add(stem)
            loud = any(phrase in key for phrase in BIG)
            voice = "jim" if role == "1" else "walt-tv-big" if loud else "walt-tv"
            for number in range(2 + len(takes), 4):
                groups.setdefault((number, original in names, role, voice), []).append(text)
    return groups


def first_groups(manifest, names):
    groups = {}
    for speaker, calls in manifest["clips"].items():
        role = {"play_by_play": "0", "color": "1"}[speaker]
        for text, original in calls.items():
            if manifest.get("alternates", {}).get(speaker, {}).get(text):
                continue
            loud = any(phrase in text for phrase in BIG)
            voice = "jim" if role == "1" else "walt-tv-big" if loud else "walt-tv"
            delivery = text.capitalize().replace(" i ", " I ").replace(" i'm ", " I'm ")
            delivery += "!" if loud or " " not in text else "."
            groups.setdefault((2, original in names, role, voice), []).append(delivery)
    return groups


def sheet(manifest, out, seed, lines=9, *, remaining_takes=False):
    if lines < 1:
        raise ValueError("Use a positive number of lines per scene")
    rng = random.Random(seed)
    group = remaining_groups if remaining_takes else first_groups
    groups = group(manifest, set(manifest["names"]))
    result = []
    for (_, _, role, voice), pool in sorted(groups.items()):
        rng.shuffle(pool)
        for start in range(0, len(pool), lines):
            result.append(scene(out, seed, len(result), role, voice, pool[start:start + lines]))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--seed", type=int, required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--remaining-takes", action="store_true",
                      help="plan the performances still needed for three takes of each line")
    mode.add_argument("--sponsor-passes", type=int, choices=range(1, 5),
                      help="record only the sponsor lines, this many times")
    args = parser.parse_args()
    if args.sponsor_passes:
        rows = sponsors(args.out, args.seed, args.sponsor_passes)
    else:
        manifest = json.loads((BOOTH / "manifest.json").read_text(encoding="utf8"))
        rows = sheet(manifest, args.out, args.seed, remaining_takes=args.remaining_takes)
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out / "takes.json").open("x", encoding="utf8") as fh:
        json.dump(rows, fh, indent=1)
    print(len(rows), "takes;", sum(len(row["lines"]) - 2 for row in rows), "lines")
