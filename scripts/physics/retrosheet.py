"""Aggregate Retrosheet regular-season game logs locally without extracting archives."""

import argparse
from collections import Counter
import csv
import io
import json
from pathlib import Path
from zipfile import ZipFile


def read_year(folder: Path, year: int) -> Counter:
    totals = Counter()
    with ZipFile(folder / f"gl{year}.zip") as archive:
        with archive.open(f"gl{year}.txt") as raw:
            for game in csv.reader(io.TextIOWrapper(raw, encoding="latin1")):
                if not game[0].startswith(str(year)):
                    raise ValueError(f"Unexpected season in gl{year}.zip")
                away, home = map(int, game[9:11])
                margin = abs(away - home)
                totals.update(games=1, runs=away + home, oneRunGames=int(margin == 1),
                              winsByFive=int(margin >= 5), extraInnings=int(int(game[11]) > 54),
                              shutouts=int(away == 0 or home == 0))
                # See glfields.txt, fields 22–49 and 50–77 (one-based).
                for start in (21, 49):
                    line = game[start:start + 28]
                    ab, hits, two, three, hr, _, sh, sf, hbp, bb, _, so, sb, cs, _, ci, lob = map(int, line[:17])
                    totals.update(pa=ab + sh + sf + hbp + bb + ci, ab=ab, h=hits,
                                  two=two, three=three, hr=hr, bb=bb, k=so, hbp=hbp, sf=sf,
                                  sb=sb, cs=cs, left=lob, pitchers=int(line[17]),
                                  errors=int(line[24]), dp=int(line[26]))
    return totals


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Folder holding gl2022.zip through gl2026.zip")
    total = Counter()
    folder = parser.parse_args().folder
    for season in range(2022, 2027):
        row = read_year(folder, season)
        print(json.dumps({"year": season, **row}))
        total.update(row)
    print(json.dumps(dict(total)))
