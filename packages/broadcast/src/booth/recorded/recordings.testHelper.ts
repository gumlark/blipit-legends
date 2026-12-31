import { BANTER } from "../writer/banter/index";
import type { RecordedManifest } from "./library";
import { keyOf } from "./library";

/** A made-up list of recordings: a few of Walt's calls, and the start of the banter script. */

export const CALLS = [
  "Oh and one.",
  "One and two.",
  "Just misses.",
  "Foul ball.",
  "Swing and a miss, strike three!",
  "Called strike.",
  "Base hit!",
  "One out.",
  "Two down.",
];
export const banter = BANTER.slice(0, 40).flatMap((exchange) => exchange.lines);

export const manifest = (alternates?: RecordedManifest["alternates"]): RecordedManifest => {
  const clips: RecordedManifest["clips"] = { play_by_play: {}, color: {} };
  CALLS.forEach((text, i) => (clips.play_by_play[keyOf(text)] = `w${i}`));
  banter.forEach(({ speaker, text }, i) => (clips[speaker][keyOf(text)] = `b${i}`));
  clips.play_by_play["here's nash"] = "nash";
  clips.play_by_play["here's ortiz"] = "ortiz";
  if (alternates) clips.color["foul ball"] = "jim";
  return { styles: ["television"], clips, names: ["nash", "ortiz"], alternates };
};
