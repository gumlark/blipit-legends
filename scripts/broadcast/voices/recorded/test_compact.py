"""Guard and queue checks. No model, CUDA, Windows APIs or third-party dependencies needed."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch

from compact import reference_once, tiles
from plan import scene
from render_one import select, stop_reason
from voice import in_booth, mark, usual


class CompactTests(unittest.TestCase):
    def test_last_embedding_tile(self):
        chunks = list(tiles(151936))
        self.assertEqual(chunks[-1], (151552, 151936))
        self.assertEqual(sum(end - start for start, end in chunks), 151936)
        self.assertEqual(list(tiles(4096)), [(0, 2048), (2048, 4096)])

    def test_reference_is_heard_first_and_used_once(self):
        # A stand-in for torch keeps these checks free of third-party packages.
        torch = MagicMock()
        torch.equal.side_effect = lambda one, other: one == other
        inputs = {"input_values": "jim", "padding_mask": "mask"}
        with patch.dict("sys.modules", torch=torch):
            core, release = Mock(), Mock()
            original = core.get_audio_features
            original.side_effect = ValueError
            with self.assertRaises(ValueError):
                reference_once(core, inputs, release)
            release.assert_not_called()

            original.side_effect = ["embedding"]
            reference_once(core, inputs, release)
            release.assert_called_once_with()
            original.assert_called_with("jim", "mask", sample=True)
            for args, sample in ((("walt", "mask"), True), (("jim", "other"), True), (("jim", "mask"), False)):
                with self.assertRaises(RuntimeError):
                    core.get_audio_features(*args, sample=sample)
            self.assertEqual(core.get_audio_features("jim", "mask", sample=True), "embedding")
            with self.assertRaises(RuntimeError):
                core.get_audio_features("jim", "mask", sample=True)
            self.assertEqual(original.call_count, 2)

    def test_voice_is_judged_by_what_is_usual_for_its_length(self):
        # Longer clips match better, give or take a little.
        known = [(.5 + .1 * i + off, 2 ** i) for i in range(4) for off in (-.05, .05)]
        distance = usual(known)
        self.assertAlmostEqual(distance(.6, 2), 0)
        self.assertAlmostEqual(distance(.6, 8), -4)
        fine, off, other = {}, {}, {"bad": "words"}
        for row, match in ((fine, .72), (off, .6), (other, .6)):
            mark(row, distance(match, 8))
        self.assertNotIn("bad", fine)
        self.assertEqual((off["bad"], off["voice"]), ("voice", -4))
        self.assertEqual(other["bad"], "words")

    def test_voice_is_compared_with_the_booth_and_not_with_itself(self):
        manifest = dict(names=["c", "e"], clips=dict(
            play_by_play={"one": "a", "two": "b", "rivera": "c"}, color={"yeah": "d", "no": "e", "new": "f"}))
        self.assertEqual(in_booth(manifest, "play_by_play", set()), ["a", "b"])
        self.assertEqual(in_booth(manifest, "color", {"f"}), ["d", "e"])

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

    def test_words_that_sound_the_same_are_not_a_mistake(self):
        # The sound libraries are only needed to cut, not to compare words.
        with patch.dict("sys.modules", {name: MagicMock() for name in
                                        ("librosa", "numpy", "parselmouth", "parselmouth.praat", "sherpa_onnx", "soundfile")}):
            from cut import agrees, words_of
        for text, heard in (("The infield will be thinking two here.", "the infield will be thinking too here"),
                            ("Both of those dugouts are worn out.", "both of those dug outs are worn out"),
                            ("Ninety feet away.", "90 feet away")):
            self.assertEqual(words_of(text), words_of(heard))
            self.assertTrue(agrees(text, " ".join(words_of(heard))))
        self.assertNotEqual(words_of("Ninety feet away."), words_of("Nine feet away."))


if __name__ == "__main__":
    unittest.main()
