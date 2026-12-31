"""Add only reviewed cuts to the installed booth. The default is a dry run."""
import argparse
import hashlib
import json
import re
import tempfile
from pathlib import Path

from plan import BOOTH, GUARDS
from publish import key_of
from starter import dump, starter_of

STEM = re.compile(r"[0-9a-f]{12}")


def files_of(manifest):
    originals = {stem for calls in manifest["clips"].values() for stem in calls.values()}
    extras = {stem for calls in manifest.get("alternates", {}).values()
              for takes in calls.values() for stem in takes}
    return originals, extras


def add_reviewed(pack, source, report, reviewed, *, apply=False):
    path = pack / "manifest.json"
    small = pack / "starter.json"
    before = path.read_bytes()
    manifest = json.loads(before)
    originals, extras = files_of(manifest)
    used = originals | extras
    if used != {f.stem for f in pack.glob("*.mp3")}:
        raise ValueError("Installed MP3s do not match manifest")
    rows = {}
    for row in report:
        if stem := row.get("file"):
            if stem in rows and row != rows[stem]:
                raise ValueError(f"Conflicting reports for {stem}")
            rows[stem] = row

    additions = {}
    for who, text, expected, *stems in reviewed:
        key = key_of(text)
        if not key or key in GUARDS or not stems or who not in manifest["clips"]:
            raise ValueError(f"Invalid selection: {who} {text}")
        calls = manifest["clips"][who]
        if expected in ("new", "rare"):
            if key in calls:
                raise ValueError(f"Already recorded: {key}")
            calls[key] = stems[0]
            if expected == "rare":
                manifest["names"].append(stems[0])
            more = stems[1:]
        else:
            if calls.get(key) != expected or expected not in originals:
                raise ValueError(f"Wrong original for {key}: {expected}")
            more = stems
        if more:
            takes = manifest.setdefault("alternates", {}).setdefault(who, {}).setdefault(key, [])
            takes.extend(more)
            if len(takes) > 2:
                raise ValueError(f"Too many takes of {key}")
        for stem in stems:
            row = rows.get(stem)
            if not STEM.fullmatch(stem) or stem in used or not row:
                raise ValueError(f"Unknown or duplicate cut: {stem}")
            if ("bad" in row or row.get("whole") is not True or row["speaker"] != who
                    or key_of(row["text"]) != key):
                raise ValueError(f"Rejected or mismatched: {stem} for {who} {key}")
            data = (source / (stem + ".mp3")).read_bytes()
            if len(data) != row["bytes"] or hashlib.sha256(data).hexdigest()[:12] != stem:
                raise ValueError(f"Changed recording: {stem}")
            used.add(stem)
            additions[stem] = data

    if not additions:
        raise ValueError("Empty review list")
    manifest["names"].sort()
    payload = dump(manifest)
    common = dump(starter_of(manifest))
    originals, extras = files_of(manifest)
    sizes = {f.stem: f.stat().st_size for f in pack.glob("*.mp3")}
    sizes.update({stem: len(data) for stem, data in additions.items()})
    # Leave room for a Windows checkout with CRLF lines.
    metadata = sum(len(part) + part.count(b"\n") for part in (payload, common))
    # The full list is no part of the starter: a game can begin with the small one.
    starter = len(common) + common.count(b"\n") + sum(sizes[s] for s in originals.difference(manifest["names"]))
    full = metadata + sum(sizes[s] for s in originals)
    extra = sum(sizes[s] for s in extras)
    # The owner approved 45 MB for originals and both lists in #974 (BMAD backlog-decisions.md).
    if starter >= 5_000_000 or full >= 45_000_000 or extra >= 36_000_000:
        raise ValueError(f"Download budget exceeded: {starter}, {full}, {extra}")

    if apply:
        created = []
        replaced = False
        old_common = small.read_bytes() if small.exists() else None
        with tempfile.TemporaryDirectory(dir=pack) as tmp:
            pending = Path(tmp) / path.name
            pending.write_bytes(payload)
            pending_small = Path(tmp) / small.name
            pending_small.write_bytes(common)
            try:
                for stem, data in additions.items():
                    target = pack / (stem + ".mp3")
                    with target.open("xb") as handle:
                        created.append(target)
                        handle.write(data)
                if path.read_bytes() != before:
                    raise ValueError("Manifest changed during import")
                pending_small.replace(small)
                replaced = True
                pending.replace(path)
            except BaseException:
                for target in created:
                    target.unlink(missing_ok=True)
                # Another import may have written the small list since, so only this one's is undone.
                if replaced and old_common is None:
                    small.unlink(missing_ok=True)
                elif replaced:
                    small.write_bytes(old_common)
                raise
    return dict(added=len(additions), primary=len(originals), optional=len(extras),
                starter_bytes=starter, original_bytes=full, alternate_bytes=extra)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("review", type=Path)
    parser.add_argument("clips", type=Path)
    parser.add_argument("reports", nargs="+", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    entries = json.loads(args.review.read_text(encoding="utf8"))
    cuts = [row for report in args.reports for row in json.loads(report.read_text(encoding="utf8"))]
    print("Applied" if args.apply else "Dry run",
          add_reviewed(BOOTH, args.clips, cuts, entries, apply=args.apply))
