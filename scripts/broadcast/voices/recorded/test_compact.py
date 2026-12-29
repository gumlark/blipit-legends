"""Guard and queue checks. No model, CUDA, Windows APIs or third-party dependencies needed."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from compact import reference_once, tiles
from plan import scene
from render_one import select, stop_reason


class CompactTests(unittest.TestCase):
    def test_last_embedding_tile(self):
        chunks = list(tiles(151936))
        self.assertEqual(chunks[-1], (151552, 151936))
        self.assertEqual(sum(end - start for start, end in chunks), 151936)
        self.assertEqual(list(tiles(4096)), [(0, 2048), (2048, 4096)])

    def test_release_after_success_only(self):
        core, release = Mock(), Mock()
        original = core.get_audio_features
        original.side_effect = [ValueError, "embedding"]
        reference_once(core, release)
        with self.assertRaises(ValueError):
            core.get_audio_features()
        release.assert_not_called()
        self.assertEqual(core.get_audio_features(sample=True), "embedding")
        release.assert_called_once_with()
        with self.assertRaises(RuntimeError):
            core.get_audio_features()
        self.assertEqual(original.call_count, 2)

    def test_pressure(self):
        self.assertIsNone(stop_reason(9500, 3109, 1500, 0, 42, 4096))
        for row in [(2649, 4000, 1000, 0, 1, 2), (4200, 2649, 2000, 0, 0, 0),
                    (4200, 4000, 769, 0, 0, 0), (4200, 2890, 1000, 2.1, 0, 0),
                    (5000, 5000, 2200, 0, 481, 0), (5000, 5000, 2200, 0, 2, 131073)]:
            self.assertTrue(stop_reason(*row))

    def test_scene_selection(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp).resolve()
            sheet = folder / "takes.json"
            rows = [scene(folder, 123, i, role, voice, ["Welcome."])
                    for i, (role, voice) in enumerate([("0", "walt-tv-big"), ("1", "jim")])]
            sheet.write_text(json.dumps(rows))
            for i in (1, 2):
                self.assertEqual(select(sheet, i)[0], rows[i - 1])
            for i in (0, 3):
                with self.assertRaises(ValueError):
                    select(sheet, i)
            Path(rows[0]["out"]).touch()
            with self.assertRaises(FileExistsError):
                select(sheet, 1)
            for change in ({"out": str(folder.parent / "outside.wav")}, {"voices": {"1": "extra.flac"}}):
                sheet.write_text(json.dumps([dict(rows[1], **change)]))
                with self.assertRaises(ValueError):
                    select(sheet, 1)


if __name__ == "__main__":
    unittest.main()
