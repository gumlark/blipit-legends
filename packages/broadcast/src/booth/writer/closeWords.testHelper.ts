import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { expect } from "vitest";

import type { CloseLook, Impression } from "../../closePitch/closeLook";
import type { Announcer, BoothLine, BoothRequest } from "../types";
import { CLOSE_PITCH_SENTENCES } from "./phrases/closePitches";
import { secondsFor } from "./words";

/** What the two close-pitch tests hold the booth's words to. */

export interface Said {
  request: BoothRequest;
  lines: BoothLine[];
}

export const LISTED: Record<Announcer, Set<string>> = {
  play_by_play: new Set(CLOSE_PITCH_SENTENCES.play_by_play.map(({ text }) => text)),
  color: new Set(CLOSE_PITCH_SENTENCES.color.map(({ text }) => text)),
};
export const isListed = ({ speaker, text }: BoothLine) => LISTED[speaker].has(text);
/** Only the picture can tell these. */
export const TELLS =
  /caught the corner|knees|top of|off the plate|a little|good call|umpire|should have|never|shins|out of the zone|right call|argue|as close as|it's in there|got away|fooled everybody|nobody can hit|all the way|wrong|shows what|so much for|strike three|good eye|lucky/i;
/** What an opinion says it looked like. */
const LOOKED: Record<Impression, RegExp> = {
  strike: /a strike|good (from|to)|was there|in there/i,
  ball: /a ball|missed|missing|off to me/i,
  unsure: /either way|couldn't tell|too close|hate to|easier/i,
};
const sayAs = (speaker: Announcer, close: CloseLook) =>
  speaker === "color" ? close.jim : close.walt;

export const agreesWithLook = ({ speaker, text }: BoothLine, close: CloseLook) => {
  for (const [impression, words] of Object.entries(LOOKED))
    if (words.test(text)) expect(`${text} ${sayAs(speaker, close)}`).toBe(`${text} ${impression}`);
};

export const agreesWithPicture = (lines: BoothLine[], close: CloseLook, event: PitchEvent) => {
  const right = close.called === close.truth;
  const edge = ["inside", "outside"].includes(close.edge) ? "side" : close.edge;
  const claims: [RegExp, boolean][] = [
    [/caught the corner/, close.truth === "strike" && edge === "side"],
    [/at the knees/, close.truth === "strike" && edge === "low"],
    [/top of the zone/, close.truth === "strike" && edge === "high"],
    [/off the plate/, close.truth === "ball" && edge === "side"],
    [/little low|shins/, close.truth === "ball" && edge === "low"],
    [/little high|up out of/, close.truth === "ball" && edge === "high"],
    [/^It's in there|should have been a strike/, close.truth === "strike"],
    [/never got to|never a strike|ball all the way|been a ball/, close.truth === "ball"],
    [
      /Good call|umpire had it|right call|argue|beat us|strike three all|have to swing|good eye/,
      right,
    ],
    [
      /umpire missed|should have|got away|fooled everybody|missed it too|gets them all|tough way|lucky/,
      !right,
    ],
    [/strike three|have to swing|tough way/i, event.result === "strikeout"],
    [/good eye|lucky walk/, event.result === "walk"],
    [
      /never a strike|shins|well off|up out of|can hit|all the way|lay off|easy from/,
      close.about === "chase",
    ],
    [/better coming|Everybody chases|swung at it|fools everybody/, close.about === "chase"],
  ];
  for (const { speaker, text } of lines) {
    for (const [words, so] of claims)
      if (words.test(text)) expect([text, so]).toEqual([text, true]);
    const mine = sayAs(speaker, close);
    const theirs = sayAs(speaker === "color" ? "play_by_play" : "color", close);
    const own = /one wrong|had that wrong|eye doctor|shows what|my eyes|asked me|sit up here/i;
    if (own.test(text) || /You (win|had)/.test(text) || /missed it too/.test(text))
      expect([text, mine !== "unsure" && mine !== close.truth]).toEqual([text, true]);
    if (/You (win|had)/.test(text)) expect(theirs).toBe(close.truth);
    if (/what I had|take that one/.test(text)) expect(mine).toBe(close.truth);
    if (/still couldn't/.test(text)) expect(mine).toBe("unsure");
    if (/us both/.test(text)) expect([mine, theirs]).not.toContain(close.truth);
  }
};

export const fits = ({ request, lines }: Said) =>
  expect(secondsFor(lines)).toBeLessThanOrEqual(request.available);
