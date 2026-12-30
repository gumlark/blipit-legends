"""Leave out cuts that don't sound enough like their announcer.
Usage: python voice.py clips_dir s3gen.safetensors report.json [report.json ...]

Each good cut is compared with recordings of the same announcer that are already in the booth. A
short clip always matches less, so it is measured against what is usual for its length. A cut far
below that is marked as bad in its report, and the importer refuses it. Loud, tense or hushed
lines also match less: the number says how alike two voices are, not how good a take is."""
import json
import math
import os
import statistics
import sys

# How far below the usual match a cut may be, in standard deviations.
FURTHEST = -2.0
SAMPLE = 200


def usual(known):
    """From (match, seconds) of recordings in the booth: what to expect at any length."""
    lengths, matches = [math.log(s) for _, s in known], [m for m, _ in known]
    slope, start = statistics.linear_regression(lengths, matches)
    spread = statistics.pstdev(m - start - slope * x for m, x in zip(matches, lengths))
    return lambda match, seconds: (match - start - slope * math.log(seconds)) / spread


def mark(row, distance):
    row["voice"] = round(distance, 2)
    if distance < FURTHEST and "bad" not in row:
        row["bad"] = "voice"


def in_booth(manifest, who, leave_out):
    """An even sample of what the announcer says, without the names that a game fills in."""
    rare = set(manifest["names"])
    stems = sorted(s for s in manifest["clips"][who].values() if s not in leave_out)
    if who == "play_by_play":
        stems = [s for s in stems if s not in rare]
    return stems[::max(1, len(stems) // SAMPLE)]


def main():
    from plan import BOOTH
    from speaker_net import listen, load
    import torch

    torch.set_num_threads(int(os.environ.get("EAR_THREADS", "1")))
    folder, weights, *paths = sys.argv[1:]
    reports = {}
    for path in paths:
        with open(path, encoding="utf8") as file:
            reports[path] = json.load(file)
    # A cut that was left out for its voice before is judged again.
    for row in (row for rows in reports.values() for row in rows):
        if row.get("bad") == "voice":
            del row["bad"]
    rows = [row for rows in reports.values() for row in rows if "bad" not in row]
    manifest = json.loads((BOOTH / "manifest.json").read_text(encoding="utf8"))
    net = load(weights)
    for who in sorted({row["speaker"] for row in rows}):
        stems = in_booth(manifest, who, {row["file"] for row in rows})
        known = [listen(net, BOOTH / f"{stem}.mp3") for stem in stems]
        middle = torch.nn.functional.normalize(sum(voice for voice, _ in known), dim=0)
        distance = usual([(float(voice @ middle), seconds) for voice, seconds in known])
        for row in rows:
            if row["speaker"] == who:
                voice, seconds = listen(net, os.path.join(folder, row["file"] + ".mp3"))
                mark(row, distance(float(voice @ middle), seconds))
    for path, content in reports.items():
        with open(f"{path}.new", "w", encoding="utf8") as file:
            json.dump(content, file, indent=1)
        os.replace(f"{path}.new", path)
    for row in sorted(rows, key=lambda row: row["voice"])[:20]:
        print(f"{row['voice']:6} {'left out' if 'bad' in row else '        '} {row['file']} {row['text']}")
    print(sum("bad" not in row for row in rows), "of", len(rows), "sound like their announcer")


if __name__ == "__main__":
    main()
