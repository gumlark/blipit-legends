"""Count how far runners go on singles and doubles, from Retrosheet event files.

Reads <year>eve.zip without extracting it. The same questions as `advances` in
packages/engine/src/testing/balance.ts, split by outs and by who fielded the hit.
"""

import argparse
from collections import Counter, defaultdict
import io
import json
from pathlib import Path
import re
from zipfile import ZipFile

BASE = {"1": 1, "2": 2, "3": 3, "H": 4}
QUESTIONS = (("secondHome", "S", 2, 4), ("firstTo3", "S", 1, 3), ("firstHome", "D", 1, 4))


def moves_of(play):
    """Where a play leaves everyone: {base he stood on, 0 for the batter: base, or None if out}."""
    play = re.sub(r"[!#?]", "", play)
    main, _, advances = play.partition(".")
    basic = main.split("/")[0]
    first, *others = basic.split("+")
    moves = {}
    if re.match(r"(DGR|[SDT]\d*$)", first):
        moves[0] = {"S": 1, "D": 2, "T": 3}[first[0]]
    elif re.match(r"HR?\d*$", first):
        moves[0] = 4
    elif re.match(r"(HP|IW|I|W|C)$", first) or re.match(r"(E\d|FC)", first):
        moves[0] = 1
    elif first.startswith("K"):
        moves[0] = None
    elif re.match(r"\d", first):
        forced = re.findall(r"\((\w)\)", first)
        missed = re.search(r"E\d$", first) and not forced
        # 64(1) is a force without an out on the batter, 64(1)3 a double play.
        moves[0] = 1 if missed or (forced and "B" not in forced and first.endswith(")")) else None
        moves.update({BASE[base]: None for base in forced if base != "B"})
    for part in ";".join([first, *others]).split(";"):
        if run := re.match(r"SB([23H])", part):
            moves.setdefault(BASE[run[1]] - 1, BASE[run[1]])
        elif run := re.match(r"(?:PO)?CS([23H])(.*)", part):
            safe = re.search(r"E\d", run[2])
            moves.setdefault(BASE[run[1]] - 1, BASE[run[1]] if safe else None)
        elif (run := re.match(r"PO([123])(.*)", part)) and not re.search(r"E\d", run[2]):
            moves.setdefault(int(run[1]), None)
    for advance in filter(None, advances.split(";")):
        run = re.match(r"([B123])([-X])([123H])(.*)", advance)
        if not run:
            continue
        out = run[2] == "X" and not re.search(r"\(\d*E\d", run[4])
        moves[0 if run[1] == "B" else int(run[1])] = None if out else BASE[run[3]]
    return moves


def read_year(folder: Path, year: int, chances) -> Counter:
    totals = Counter()
    with ZipFile(folder / f"{year}eve.zip") as archive:
        for name in sorted(archive.namelist()):
            if not re.search(r"\.EV[AN]$", name):
                continue
            half, on, outs = None, set(), 0
            with archive.open(name) as raw:
                for line in io.TextIOWrapper(raw, encoding="latin1"):
                    field = line.rstrip("\r\n").split(",")
                    if field[0] == "id":
                        totals["games"] += 1
                        half = None
                    if field[0] != "play" or field[6].startswith("NP"):
                        continue
                    if half != (field[1], field[2]):
                        half, outs = (field[1], field[2]), 0
                        on = {2} if int(field[1]) > 9 else set()
                    moves = moves_of(field[6])
                    hit = re.match(r"([SD])(\d?)(?![A-Z])", field[6])
                    if hit:
                        for label, kind, start, target in QUESTIONS:
                            if hit[1] != kind or start not in on:
                                continue
                            end = moves.get(start, start)
                            row = Counter(n=1, safe=int(end is not None and end >= target),
                                          out=int(end is None))
                            for split in ("all", f"outs{outs}", f"by{hit[2] or '?'}"):
                                chances[label][split].update(row)
                    left = set()
                    for start in on | {0}:
                        # Without an entry a runner stays, and a batter is still up.
                        end = moves.get(start, start)
                        if end is None:
                            outs += 1
                        elif end == 4:
                            totals["runs"] += 1
                        elif end:
                            left.add(end)
                    on = left
                    if outs > 3 or len(on) > 3:
                        raise ValueError(f"Can't follow {name}: {line}")
    return totals


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Folder holding 2022eve.zip through 2026eve.zip")
    folder = parser.parse_args().folder
    chances = defaultdict(lambda: defaultdict(Counter))
    totals = Counter()
    for season in range(2022, 2027):
        totals.update(read_year(folder, season, chances))
    print(json.dumps(dict(totals)))
    for label, splits in chances.items():
        for split, row in sorted(splits.items()):
            safe, out = (row[key] / row["n"] for key in ("safe", "out"))
            print(f"{label:11} {split:6} {row['n']:6} safe {safe:.3f} out {out:.3f}")
