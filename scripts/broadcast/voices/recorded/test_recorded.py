"""Offline production checks. Run with Python's unittest from this directory."""
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

from batch import conversation, groups
from import_reviewed import add_reviewed
from plan import BOOTH, JIM_GROUPS, LEADS, TAIL, jim_analysis, jim_only, practice_keys, sheet
from publish import key_of
from starter import starter_of


class RecordingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.source = Path(temp.name)
        self.pack = self.source / "booth"
        self.pack.mkdir()
        self.original = self.clip(b"take1", self.pack)
        self.new = self.clip(b"take2", self.source)
        self.item = dict(file=self.new, speaker="color", text="Just once?", whole=True, bytes=5)
        self.manifest = dict(styles=["radio"], names=[], clips={"play_by_play": {}, "color": {"just once": self.original}})
        self.path = self.pack / "manifest.json"
        self.path.write_text(json.dumps(self.manifest))
        self.entry = ["color", "Just once?", self.original, self.new]

    def clip(self, data, folder):
        stem = hashlib.sha256(data).hexdigest()[:12]
        (folder / (stem + ".mp3")).write_bytes(data)
        return stem

    def apply(self, *entries):
        return add_reviewed(self.pack, self.source, [self.item], entries, apply=True)

    def test_add_without_replacement(self):
        self.apply(self.entry)
        result = json.loads(self.path.read_text())
        self.assertEqual(result["clips"], self.manifest["clips"])
        self.assertEqual(result["alternates"]["color"]["just once"], [self.new])
        self.assertEqual((self.pack / (self.original + ".mp3")).read_bytes(), b"take1")
        with self.assertRaises(ValueError):
            self.apply(self.entry)
        self.assertEqual(sheet(result, Path("scratch"), 13), [])

    def test_new_rare_line(self):
        self.item["text"] = "Thanks, Walt."
        self.apply(["color", self.item["text"], "rare", self.new])
        result = json.loads(self.path.read_text())
        self.assertEqual(result["clips"]["color"]["thanks walt"], self.new)
        self.assertEqual(result["names"], [self.new])
        # Only the common lines are on the starter's list.
        small = json.loads((self.pack / "starter.json").read_text())
        self.assertEqual(small, {"styles": ["radio"], "clips": self.manifest["clips"]})

    def test_reject_before_copying(self):
        for entries in ([], [self.entry, self.entry], [self.entry, ["color", "Other?", "rare", "x"]],
                        [["play_by_play", "Just once?", "new", self.new]],
                        [["color", "Just once?", "new", self.new]],
                        [["color", "Just twice?", self.original, self.new]]):
            with self.assertRaises(ValueError):
                self.apply(*entries)
        for reason in ({"bad": "facts"}, {"whole": False}):
            with self.subTest(reason=reason), self.assertRaises(ValueError):
                add_reviewed(self.pack, self.source, [dict(self.item, **reason)], [self.entry], apply=True)
        for guard in ("We'll take a moment.", "You can see it from here.", "The pitcher takes a look around."):
            self.item["text"] = guard
            with self.subTest(guard=guard), self.assertRaises(ValueError):
                self.apply(["color", guard, "rare", self.new])
        self.assertEqual(json.loads(self.path.read_text()), self.manifest)
        self.assertFalse((self.pack / (self.new + ".mp3")).exists())

    def test_dry_run_and_rollback(self):
        before = self.path.read_bytes()
        stats = add_reviewed(self.pack, self.source, [self.item], [self.entry])
        self.assertEqual(stats["added"], 1)
        self.assertEqual(self.path.read_bytes(), before)
        self.assertFalse((self.pack / (self.new + ".mp3")).exists())
        with patch.object(Path, "replace", side_effect=OSError("busy")), self.assertRaises(OSError):
            self.apply(self.entry)
        self.assertEqual(self.path.read_bytes(), before)
        self.assertFalse((self.pack / (self.new + ".mp3")).exists())
        self.assertFalse((self.pack / "starter.json").exists())

    def test_failed_import_restores_the_small_list(self):
        small = self.pack / "starter.json"
        small.write_text("before")
        real = Path.replace

        def busy(path, target):
            if target == self.path:
                raise OSError("busy")
            return real(path, target)

        with patch.object(Path, "replace", busy), self.assertRaises(OSError):
            self.apply(self.entry)
        self.assertEqual(small.read_text(), "before")

    def test_failed_import_keeps_what_another_import_wrote(self):
        small = self.pack / "starter.json"
        other = json.dumps(dict(self.manifest, names=["other"]))
        real = Path.open

        def meanwhile(path, *args, **options):
            if args == ("xb",):
                self.path.write_text(other)
                small.write_text("other")
            return real(path, *args, **options)

        with patch.object(Path, "open", meanwhile), self.assertRaisesRegex(ValueError, "changed during"):
            self.apply(self.entry)
        self.assertEqual(self.path.read_text(), other)
        self.assertEqual(small.read_text(), "other")

    def test_installed_starter_list(self):
        full, small = (json.loads((BOOTH / name).read_bytes()) for name in ("manifest.json", "starter.json"))
        self.assertEqual(small, starter_of(full))

    def test_rotation_limit_and_conflicting_reports(self):
        second = self.clip(b"take3", self.source)
        third = self.clip(b"take4", self.source)
        report = [self.item, dict(self.item, file=second), dict(self.item, file=third)]
        with self.assertRaisesRegex(ValueError, "Too many"):
            add_reviewed(self.pack, self.source, report, [[*self.entry, second, third]])
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            add_reviewed(self.pack, self.source, [*report, dict(self.item, text="Other.")], [self.entry])

    def test_catches_changed_bytes(self):
        (self.source / (self.new + ".mp3")).write_bytes(b"other")
        with self.assertRaises(ValueError):
            self.apply(self.entry)

    def test_speaker_and_group_boundaries(self):
        take = dict(voices={"0": "a", "1": "b"},
                    lines=[["0", "One."], ["0", "Two."], ["1", "Three."], ["0", "Four."]])
        turns = conversation(take)
        self.assertEqual([t["role"] for t in turns], ["0", "1", "0"])
        self.assertEqual(turns[0]["content"][0]["text"], "One. ... Two.")
        self.assertEqual([len(t["content"]) for t in turns], [2, 2, 1])
        batches = groups([take, take, take, {"cfg": 1.3}, take], 2)
        self.assertEqual([(cfg, len(batch)) for cfg, batch in batches],
                         [(1.4, 2), (1.4, 1), (1.3, 1), (1.4, 1)])
        with self.assertRaises(ValueError):
            list(groups([take], 0))

    def test_remaining_takes_keeps_roles_separate_and_original_words(self):
        manifest = dict(names=[], clips={
            "play_by_play": {"Just once?": "w", "Home run!": "h", "Finished.": "f"},
            "color": {"Just once?": "j"},
        }, alternates={"play_by_play": {"Just once?": ["w2"], "Finished.": ["f2", "f3"]}})
        out = Path("scratch")
        takes = sheet(manifest, out, 13, remaining_takes=True)
        calls = []
        for take in takes:
            role, = take["voices"]
            rows = take["lines"]
            self.assertEqual(rows[0], [role, LEADS[role]])
            self.assertEqual(rows[-1], [role, TAIL])
            self.assertEqual(len(rows), 3)
            self.assertEqual(rows[1][0], role)
            voice = "jim" if role == "1" else "walt-tv-big" if rows[1][1] == "Home run!" else "walt-tv"
            self.assertEqual(Path(take["voices"][role]).stem, voice)
            calls.append(rows[1])
        self.assertCountEqual(calls, [["0", "Just once?"], ["0", "Home run!"], ["0", "Home run!"],
                                      ["1", "Just once?"], ["1", "Just once?"]])
        self.assertEqual([t["seed"] for t in takes], list(range(13, 18)))
        self.assertEqual(len({t["out"] for t in takes}), 5)
        self.assertEqual(sheet(self.manifest, out, 13, remaining_takes=True)[0]["lines"][1],
                         ["1", "just once"])

    def test_remaining_order_and_scene_boundaries(self):
        calls = {f"line {i}": str(i) for i in range(7)}
        def plan(bank):
            return sheet(dict(names=[], clips={"color": bank}), Path("scratch"), 17,
                         lines=3, remaining_takes=True)
        takes = plan(calls)
        self.assertEqual(takes, plan(dict(reversed(list(calls.items())))))
        self.assertEqual(len(takes), 6)
        for start in (0, 3):
            words = [t for row in takes[start:start + 3] for _, t in row["lines"][1:-1]]
            self.assertCountEqual(words, calls.keys())

    def test_remaining_rejects_reused_takes_and_reserved_lines(self):
        for extras in ([self.original], ["other", "other"], ["one", "two", "three"]):
            manifest = dict(self.manifest, alternates={"color": {"just once": extras}})
            with self.assertRaises(ValueError):
                sheet(manifest, self.source, 1, remaining_takes=True)
        with self.assertRaises(ValueError):
            sheet(dict(self.manifest, alternates={"color": {"unknown": ["new"]}}),
                  self.source, 1, remaining_takes=True)
        for text in [TAIL, *LEADS.values(), "Just once!"]:
            bank = {"just once": "first", text: "second"}
            with self.assertRaises(ValueError):
                sheet(dict(names=[], clips={"color": bank}), self.source, 1, remaining_takes=True)

    def test_remaining_cli_requires_a_new_output_and_a_single_mode(self):
        out = self.source / "session"
        cmd = [sys.executable, str(Path(__file__).with_name("plan.py")), str(out),
               "--seed", "11", "--remaining-takes"]
        conflict = subprocess.run(cmd + ["--sponsor-passes", "1"], capture_output=True)
        self.assertEqual(conflict.returncode, 2)
        self.assertFalse(out.exists())
        subprocess.run(cmd, check=True, capture_output=True)
        target = out / "takes.json"
        before = target.read_bytes()
        manifest = json.loads((BOOTH / "manifest.json").read_bytes())
        self.assertEqual(json.loads(before), sheet(manifest, out, 11, remaining_takes=True))
        self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
        self.assertEqual(target.read_bytes(), before)

    def test_remaining_installed_catalogue(self):
        manifest = json.loads((BOOTH / "manifest.json").read_bytes())
        planned = sheet(manifest, self.source, 11, remaining_takes=True)
        actual = Counter((role, text) for row in planned for role, text in row["lines"][1:-1])
        expected = Counter()
        starter = starter_of(manifest)["clips"]
        for who, role in [("play_by_play", "0"), ("color", "1")]:
            extras = manifest.get("alternates", {}).get(who, {})
            for text in manifest["clips"][who]:
                third = text in starter[who] or (role == "0" and text in practice_keys())
                missing = 1 + int(third) - len(extras.get(text, []))
                if missing > 0:
                    expected[role, text] = missing
        self.assertEqual(actual, expected)

    def test_only_starter_and_walts_practice_get_thirds(self):
        # Same words spoken by Jim do not inherit Walt's practice exception.
        words = "back again good"
        manifest = dict(names=["w", "j", "name", "done", "extra"], clips={
            "play_by_play": {words: "w", "martin": "name", "smith": "done", "jones": "extra"},
            "color": {words: "j", "here we go": "starter"},
        }, alternates={"play_by_play": {"smith": ["s2"], "jones": ["j2", "j3"]}})
        rows = sheet(manifest, self.source, 11, remaining_takes=True)
        planned = Counter(tuple(line) for row in rows for line in row["lines"][1:-1])
        self.assertEqual(planned, {("0", words): 2, ("1", words): 1,
                                   ("0", "martin"): 1, ("1", "here we go"): 2})

    def test_jim_analysis_matches_writer_and_rotates_two_passes(self):
        rows = jim_analysis(self.manifest, self.source, 3629080)
        self.assertEqual(len(rows), 8)
        self.assertEqual([row["seed"] for row in rows], list(range(3629080, 3629088)))
        self.assertEqual(len({row["out"] for row in rows}), 8)
        self.assertEqual(rows[0]["max"], 631)
        self.assertEqual(rows[0]["lines"][2], ["1", 'I always asked the new guy, "What feels good today?"'])
        for row in rows:
            self.assertEqual(row["lines"][0], ["1", LEADS["1"]])
            self.assertEqual(row["lines"][-1], ["1", TAIL])
            self.assertTrue(row["voices"]["1"].endswith("/jim.flac"))
            self.assertTrue(all(role == "1" for role, _ in row["lines"]))
        for index in (0, 4):
            words = [s for row in rows[index:index + 4] for _, s in row["lines"][1:-1]]
            self.assertEqual(len(words), 18)
            self.assertCountEqual(words, [line for group in JIM_GROUPS for line in group])
        self.assertEqual([row["lines"][1][1] for row in rows[::4]], list(JIM_GROUPS[0][:2]))

    def test_jim_analysis_resumes_only_missing_performances_for_jim(self):
        keys = [key_of(line) for group in JIM_GROUPS for line in group]
        self.manifest["clips"]["play_by_play"][keys[0]] = "walt"
        self.manifest["clips"]["color"] = {key: f"jim{i}" for i, key in enumerate(keys[1:])}
        self.manifest["alternates"] = {"color": {k: [f"a{i}", f"b{i}"] for i, k in enumerate(keys[2:])}}
        rows = jim_analysis(self.manifest, self.source, 100)
        self.assertEqual([r["seed"] for r in rows], [100, 104, 108])
        self.assertEqual(Counter(key_of(s) for r in rows for _, s in r["lines"][1:-1]),
                         {keys[0]: 2, keys[1]: 2})
        for bad in ((TAIL,), ("This is not the script.",), JIM_GROUPS[0] * 2):
            with patch("plan.JIM_GROUPS", (bad,)), self.assertRaises(ValueError):
                jim_analysis(self.manifest, self.source, 100)

        self.manifest["alternates"]["color"][keys[1]] = ["walt"]
        with self.assertRaises(ValueError):
            jim_analysis(self.manifest, self.source, 100)

    def test_jim_only_does_not_replan_new_lines_in_the_catalog(self):
        key = key_of(JIM_GROUPS[0][0])
        self.manifest["clips"]["play_by_play"]["walt only"] = "walt"
        self.manifest["clips"]["color"][key] = "mitt"
        self.manifest["alternates"] = {"color": {key: ["second"]}}
        rows = jim_only(self.manifest, self.source, 99)
        counts = Counter((role, key_of(line)) for row in rows for role, line in row["lines"][1:-1])
        self.assertEqual(counts["1", key], 1)
        self.assertEqual(counts["1", "just once"], 2)
        self.assertEqual(sum(counts.values()), 17 * 2 + 1 + 2)
        self.assertTrue(all(r == "1" for r, _ in counts))
        self.assertEqual(len(rows), len({row["seed"] for row in rows}))
        self.assertEqual(len(rows), len({row["out"] for row in rows}))
        self.assertEqual(rows[-1]["seed"], 112)

    def test_plans_one_guarded_scene(self):
        takes = sheet(self.manifest, Path("scratch"), 13)
        self.assertEqual(len(takes), 1)
        self.assertEqual(takes[0]["lines"][1:-1], [["1", "Just once."]])
        self.assertEqual(takes, sheet(self.manifest, Path("scratch"), 13))


if __name__ == "__main__":
    unittest.main()
