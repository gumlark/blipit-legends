import type { DefensivePosition, GroundPoint } from "@blipit/scene3d/field/geometry";
import { flight } from "@blipit/scene3d/timeline/ballistics";
import type { ActorRole, ActorTrack, BallSegment, Cue } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { voiceOf, withFieldCalls } from "./fieldCalls";
import type { PlayScript } from "./playScript";
import type { SampleName } from "./samples.testHelper";
import { samplePitch, samplePlay } from "./samples.testHelper";

type Call = Extract<Cue, { kind: "player" }>;
const callsIn = ({ cues }: PlayScript): Call[] =>
  cues.filter((cue): cue is Call => cue.kind === "player");

const person = (role: ActorRole, at: GroundPoint): ActorTrack => ({
  role,
  team: 1,
  playerId: role,
  physique: { height: 1, heavy: 0, lean: 0, power: 0 },
  throws: "R",
  path: [{ t: 0, at }],
  segments: [],
  reaches: [],
  equipment: { glove: "field", head: "cap" },
  visible: [0, 20],
});

const CONTACT = 1;
/** A pop-up from the plate that is four and a half seconds in the air. */
const DOWN = CONTACT + 4.5;
const SPOT: GroundPoint = [8, -28];
const popUp: BallSegment = flight(CONTACT, DOWN, [0, 1, 0], [SPOT[0], 1.8, SPOT[1]]);
const crack: Cue = { t: CONTACT, kind: "sound", sound: "bat_weak", at: [0, 1, 0], gain: 1 };

interface Situation {
  event?: Partial<PitchEvent>;
  fielder?: DefensivePosition;
  /** Where each fielder stands. */
  at?: Partial<Record<DefensivePosition, GroundPoint>>;
  ball?: BallSegment[];
}

const script = ({
  event = {},
  fielder = "2B",
  at = { "2B": SPOT },
  ball = [popUp],
}: Situation = {}): PlayScript => ({
  event: samplePitch("popOut", event),
  duration: 8,
  revealAt: DOWN,
  significance: 0,
  highlight: [0, 8],
  actors: Object.entries(at).map(([role, spot]) => person(role as ActorRole, spot)),
  ball,
  spareBalls: [],
  cues: [crack],
  shots: [],
  hit: { toward: "right_center", fielder },
});

describe("what fielders shout", () => {
  it("has whoever stands under a high ball call for it, and only while it is still up", () => {
    const [mine, ...more] = callsIn(withFieldCalls(script()));
    expect(more).toEqual([]);
    expect(mine).toMatchObject({ call: "mine", by: "2B", at: [SPOT[0], 1.7, SPOT[1]] });
    expect(mine.t).toBeGreaterThan(CONTACT + 0.5);
    expect(mine.t).toBeLessThan(DOWN - 1.8);
  });

  it("only lets somebody claim a ball they are already standing under", () => {
    const off = (metres: number): GroundPoint => [SPOT[0] + metres, SPOT[1]];
    const claims = (role: DefensivePosition, metres: number) =>
      callsIn(withFieldCalls(script({ fielder: role, at: { [role]: off(metres) } }))).length;
    expect(claims("2B", 3.9)).toBe(1);
    expect(claims("2B", 4.1)).toBe(0);
    expect(claims("CF", 1.9)).toBe(1);
    expect(claims("CF", 2.1)).toBe(0);
  });

  it("claims nothing that is hardly in the air", () => {
    const flat = flight(CONTACT, CONTACT + 2, [0, 1, 0], [SPOT[0], 1.8, SPOT[1]]);
    expect(callsIn(withFieldCalls(script({ ball: [flat] })))).toEqual([]);
  });

  it.each(["double", "homer"] as SampleName[])("never claims a %s", (name) => {
    const built = buildPlayScript(samplePlay(name), { stage: null, pacing: "realistic" });
    expect(callsIn(built)).toEqual([]);
  });

  it("has a fielder claim the pop-up of a whole filmed play", () => {
    const built = buildPlayScript(samplePlay("popOut"), { stage: null, pacing: "realistic" });
    expect(callsIn(built)[0]).toMatchObject({ call: "mine", by: built.hit!.fielder });
  });

  it("leaves the ball to one player: another one near by says so, after the claim", () => {
    // The first baseman is nearer, but has the second baseman's voice.
    const at = { "2B": SPOT, "1B": [SPOT[0] + 3, SPOT[1]], SS: [SPOT[0] - 12, SPOT[1]] } as const;
    const [mine, yours, ...more] = callsIn(withFieldCalls(script({ at })));
    expect(more).toEqual([]);
    expect([mine.call, yours.call]).toEqual(["mine", "yours"]);
    expect(yours.by).toBe("SS");
    expect(voiceOf(yours.by)).not.toBe(voiceOf(mine.by));
    expect(yours.t).toBeGreaterThan(mine.t);
    expect(yours.t).toBeLessThan(DOWN - 1);
    const far = { "2B": SPOT, SS: [SPOT[0] - 25, SPOT[1]] } as const;
    expect(callsIn(withFieldCalls(script({ at: far }))).map(({ call }) => call)).toEqual(["mine"]);
  });

  it("changes nothing else about the play, and keeps the cues in order", () => {
    const quiet = script();
    quiet.cues.push({ t: 7, kind: "reveal" });
    const again = withFieldCalls(quiet);
    expect({ ...again, cues: again.cues.filter(({ kind }) => kind !== "player") }).toEqual(quiet);
    expect(again.cues.map(({ t }) => t)).toEqual(
      again.cues.map(({ t }) => t).sort((a, b) => a - b),
    );
  });
});

/** Some plays have a shout and others none: these are told apart by their number. */
const overSeqs = (play: PlayScript): PlayScript[] =>
  Array.from({ length: 30 }, (_, seq) =>
    withFieldCalls({
      ...play,
      event: { ...play.event, seq } as PlayEvent,
      cues: play.cues.filter(({ kind }) => kind !== "player"),
    }),
  );

describe("a runner on the move", () => {
  it("is announced once he has broken for the base, and not before", () => {
    const built = buildPlayScript(samplePlay("steal"), { stage: null, pacing: "realistic" });
    const breaks = built.actors
      .flatMap(({ segments }) => segments)
      .find(({ motion }) => motion === "runner_break")!;
    const told = overSeqs(built)
      .map(callsIn)
      .filter((calls) => calls.length);
    expect(told.length).toBeGreaterThan(0);
    expect(told.length).toBeLessThan(30);
    told.forEach(([call, ...more]) => {
      expect(more).toEqual([]);
      expect(call.call).toBe("going");
      expect(call.t).toBeGreaterThan(breaks.t0);
      expect(call.t).toBeLessThan(built.revealAt);
    });
  });
});

describe("a slow ball in front of the plate", () => {
  const PICKED = CONTACT + 2;
  const slow = (event: Partial<PitchEvent> = {}): PlayScript => {
    const hop = flight(CONTACT, CONTACT + 0.5, [0, 1, 0], [-4, 0.1, -5]);
    const roll: BallSegment = {
      kind: "roll",
      t0: CONTACT + 0.5,
      t1: PICKED,
      from: [-4, 0.1, -5],
      to: [-10, 0.1, -12],
    };
    const held: BallSegment = { kind: "held", t0: PICKED, t1: 8, by: "3B", hand: "glove" };
    return script({
      event: { contact: "weak_grounder", ...event },
      fielder: "3B",
      at: { "3B": [-10, -12], C: [0, 1] },
      ball: [hop, roll, held],
    });
  };
  const catcherSays = (play: PlayScript) => callsIn(play).filter(({ by }) => by === "C");
  const told = (play: PlayScript) =>
    overSeqs(play)
      .map(catcherSays)
      .filter((calls) => calls.length);

  it("has the catcher send the throw to first before it is picked up", () => {
    for (const contact of ["weak_grounder", "bunt"] as const) {
      const said = told(slow({ contact }));
      expect(said.length).toBeGreaterThan(0);
      said.forEach(([{ call, t }, ...more]) => {
        expect(more).toEqual([]);
        expect(call).toBe("one");
        expect(t).toBeLessThan(PICKED);
      });
    }
  });

  it("names no base with runners on, when the throw could go either way", () => {
    const sample = samplePitch("popOut");
    const before = { ...sample.before, baseLayout: [1, 0, 0] as [number, number, number] };
    expect(told(slow({ before }))).toEqual([]);
  });

  it("sounds the same however the play ends", () => {
    const calls = (result: PitchEvent["result"]) => overSeqs(slow({ result })).map(callsIn);
    expect(calls("single")).toEqual(calls(null));
    expect(calls("double")).toEqual(calls(null));
  });
});

describe("at Fast", () => {
  it("nobody shouts, because it would run into the next play", () => {
    for (const name of ["steal", "popOut", "walk", "foul"] as const)
      for (const seq of [1, 2, 3, 4, 5]) {
        const event = { ...samplePlay(name), seq } as PlayEvent;
        const { cues } = buildPlayScript(event, { stage: null, pacing: "fast" });
        expect(cues.filter(({ kind }) => kind === "player" || kind === "bench")).toEqual([]);
      }
  });
});
