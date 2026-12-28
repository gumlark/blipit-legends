import { advance, runnerBreakFor, saveGame } from "@blipit/engine";
import type { RecordedPitch } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGameEngine } from "./session";

function checkClock(record: RecordedPitch, offset: number) {
  const { samples, velocity, runner } = record.runnerBreak!;
  const release = -(record.flight.arrives + (record.launch?.after ?? 0));
  expect(samples[0][0]).toBeCloseTo(release + offset, 12);
  expect(samples.some(([time]) => time === release)).toBe(true);
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i][0] - samples[i - 1][0];
    expect(dt).toBeGreaterThan(0);
    expect(dt).toBeLessThanOrEqual(0.04 + 1e-12);
  }
  const [end, x, z] = samples.at(-1)!;
  expect(end).toBe(0);
  expect(Math.hypot(...velocity)).toBeGreaterThan(0);
  const track = record.track!;
  const at = track.who.indexOf(runner) * 2;
  expect(at).toBeGreaterThanOrEqual(0);
  expect(track.rows[0].slice(at, at + 2)).toEqual([Math.round(x * 100), Math.round(z * 100)]);
}

it("follows the same committed runner on contact, a dead foul and a split steal", () => {
  const game = startEngineGame(8);
  const through = (pitch: number) => {
    for (let i = 0; i < 180 && game.session().running.game.now.pitchNo < pitch; i++) game.pitch();
    expect(game.session().running.game.now.pitchNo).toBe(pitch);
    return game.events();
  };
  through(142);
  const set = advance(game.session().running.game, { until: "phase" }).game;
  const delivered = advance(set, { until: "pitch" });
  const going = delivered.events.find((e) => e.type === "going")!;
  expect(going).toMatchObject({ runner: "H3", to: 2, pitchNo: 143 });
  const events = through(146);
  const at = (seq: number, kind: "pitch" | "steal" = "pitch") => {
    const event = events.find((e) => e.seq === seq);
    if (event?.kind !== kind || !event.recorded) throw Error("Missing delivery " + seq);
    return event.recorded;
  };
  expect(at(149).runnerBreak).toBeUndefined();
  const contact = at(150);
  const path = contact.runnerBreak!;
  expect(path).toMatchObject({ runner: "H3", from: 1, source: "tracked" });
  checkClock(contact, -1.0584705731992075);
  const [, x, z] = path.samples[0];
  const [, endX, endZ] = path.samples.at(-1)!;
  expect(Math.hypot(endX - x, endZ - z)).toBeCloseTo(7.146742677102372, 10);
  expect(Math.hypot(...path.velocity)).toBeCloseTo(8.270622462081947, 10);
  expect(at(152).runnerBreak).toBeUndefined();
  const foul = at(153);
  expect(foul.track).toBeNull();
  expect(foul.runnerBreak).toMatchObject({ runner: "H3", from: 2, source: "projected" });
  expect(at(154).runnerBreak).toBeUndefined();
  const steal = at(155, "steal");
  expect(steal.runnerBreak).toMatchObject({ runner: "H3", from: 2, source: "tracked" });
  expect(steal.runnerBreak!.samples[0].slice(1)).toEqual(foul.runnerBreak!.samples[0].slice(1));
  checkClock(steal, -1.1133756955973267);

  // The moving runner is identified by the delivery, never by the result.
  const track = contact.track!;
  const over = delivered.events.find((e) => e.type === "playOver")!;
  expect(over.launch).toBeTruthy();
  const duration = contact.flight.arrives + (contact.launch?.after ?? 0);
  expect(runnerBreakFor(set, going, duration, false, over)).toEqual(path);
  expect(runnerBreakFor(set, { ...going, pitchNo: 142 }, duration, false, over)).toBeUndefined();
  expect(runnerBreakFor(set, { ...going, runner: "H4" }, duration, false, over)).toBeUndefined();
  expect(
    runnerBreakFor(set, going, duration, false, { ...over, track: { ...track, from: 5 } }),
  ).toBeUndefined();
  expect(
    runnerBreakFor(set, going, duration, false, { ...over, track: { ...track, rows: [] } }),
  ).toBeUndefined();
  expect(
    runnerBreakFor(set, going, duration, false, { ...over, track: { ...track, who: [] } }),
  ).toBeUndefined();
  expect(
    runnerBreakFor(
      { ...set, setup: { ...set.setup, tracks: false } },
      going,
      duration,
      false,
      over,
    ),
  ).toBeUndefined();
  expect(runnerBreakFor(set, going, duration, false, { ...over, track: null })).toBeUndefined();
  for (const invalid of [0, -1, NaN, Infinity, 1e12]) {
    expect(runnerBreakFor(set, going, invalid, false, over)).toBeUndefined();
  }
  expect(runnerBreakFor(delivered.game, going, duration, false, over)).toBeUndefined();
  expect(advance(set, { until: "pitch" })).toEqual(delivered);
  expect(JSON.stringify(saveGame(game.session().running))).not.toContain("runnerBreak");
});

it("anchors release to physical contact including the bat offset", async () => {
  const game = startEngineGame(8, {}, await loadGameEngine());
  for (let i = 0; i < 90 && game.session().running.game.now.pitchNo < 72; i++) game.pitch();
  const last = game.events().at(-1);
  if (last?.kind !== "pitch" || !last.recorded) throw Error("Missing physical contact");
  expect(last.recorded.launch?.after).toBeCloseTo(0.0083, 6);
  expect(last.recorded.runnerBreak).toMatchObject({ runner: "H1", source: "tracked" });
  checkClock(last.recorded, -0.6034800776865625);
});
