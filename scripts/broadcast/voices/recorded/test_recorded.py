"""Offline production checks. Run with Python's unittest from this directory."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from batch import conversation, groups
from import_reviewed import add_reviewed
from plan import sheet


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

    def test_plans_one_guarded_scene(self):
        takes = sheet(self.manifest, Path("scratch"), 13)
        self.assertEqual(len(takes), 1)
        self.assertEqual(takes[0]["lines"][1:-1], [["1", "Just once."]])
        self.assertEqual(takes, sheet(self.manifest, Path("scratch"), 13))


if __name__ == "__main__":
    unittest.main()
