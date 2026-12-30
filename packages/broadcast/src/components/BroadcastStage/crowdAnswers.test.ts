import { expect, it, vi } from "vitest";

import { answerNoise, answerScreen } from "./crowdAnswers";

const park = () => ({
  stands: { react: vi.fn() },
  speakers: { playCrowd: vi.fn(), playOrgan: vi.fn(() => 3), playClapAlong: vi.fn() },
});

it("answers a call for noise, with a fanfare for a rally when there is time", () => {
  const { stands, speakers } = park();
  answerNoise(stands, speakers, { rally: false, unhurried: true });
  answerNoise(stands, speakers, { rally: true, unhurried: false });
  expect(speakers.playCrowd).toHaveBeenCalledTimes(2);
  expect(speakers.playOrgan).not.toHaveBeenCalled();
  answerNoise(stands, speakers, { rally: true, unhurried: true });
  expect(speakers.playOrgan).toHaveBeenCalledWith("charge", { maxDuration: 6, after: 1 });
  expect(stands.react).toHaveBeenCalledTimes(3);
});

it("gets louder with the needle, and claps to the organ until the show is over", () => {
  const { stands, speakers } = park();
  for (const call of ["warm", "loud", "loudest"] as const)
    answerScreen(stands, speakers, { call, seconds: 5 });
  const loudness = speakers.playCrowd.mock.calls.map((call: unknown[]) => call[1] as number);
  expect(loudness).toEqual([...loudness].sort((a, b) => a - b));
  answerScreen(stands, speakers, { call: "clap", seconds: 13.6 });
  expect(speakers.playClapAlong).toHaveBeenCalledWith(13);
});

it("is only seen on the air, where the announcers have the break", () => {
  const { stands } = park();
  answerScreen(stands, null, { call: "loud", seconds: 5 });
  answerScreen(stands, null, { call: "clap", seconds: 5 });
  expect(stands.react).toHaveBeenCalledTimes(1);
});
