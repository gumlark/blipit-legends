import {
  type Advance,
  advance,
  type BatInterval,
  type BatPhysics,
  type EventOf,
  type Game,
  type GameEvent,
  type PitchFlight,
  type PitchKind,
  type PitchPlan,
  type PlayerId,
  type Seat,
  type SwingAnswer,
} from "@blipit/engine";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import { start, tellPlay } from "./simulation";

/** A pitch on its way, with a person at bat. */
export interface PracticePitch {
  flight: PitchFlight;
  /**
   * What the picture shows for this answer. Nothing is used up: the same pitch can be answered
   * again, so the picture of a pitch let go is there before anybody has swung.
   */
  answer: (swing: SwingAnswer) => PitchEvent;
}

export type PitchCall = PitchPlan;

export interface PracticeGame {
  /** The first batter of the visitors faces the pitcher who starts for the home side. */
  view: State;
  pitcher: PlayerId;
  /** What this pitcher knows how to throw. */
  kinds: readonly PitchKind[];
  /** Each number is a pitch of its own, with nobody on base and no count. */
  pitch: (number: number, call: PitchCall) => PracticePitch;
}

interface Waiting {
  game: Game;
  events: GameEvent[];
}

const after = (before: Waiting, next: Advance): Waiting => ({
  game: next.game,
  events: [...before.events, ...next.events],
});

const pitcherOf = (view: State): PlayerId => view.rosterPitchers[1][view.activePitcherIdx[1]]!;

/** Both people in the matchup are played from outside, so the engine asks for the pitch and the swing. */
const seatsOf = (view: State): [batter: Seat, pitcher: Seat] => [
  { side: 0, role: "player", id: view.lineupOrder[0][0]! },
  { side: 1, role: "player", id: pitcherOf(view) },
];

/** Moves on to a question, which practice always has an answer to. */
const askedFor = <K extends "pitch" | "swing">({ game }: Waiting, kind: K) => {
  const { open } = game;
  if (open?.kind !== kind) throw new Error(`Practice expected the question "${kind}"`);
  return open as Extract<typeof open, { kind: K }>;
};

const isPitch = (event: GameEvent): event is EventOf<"pitch"> => event.type === "pitch";

/** The same physics without a catcher and an umpire, because practice has neither. */
const alone = (physics: BatPhysics): BatPhysics => ({
  ...physics,
  ...(physics.flyBall && {
    flyBall: (ball, see) => physics.flyBall!({ ...ball, people: [] }, see),
  }),
});

/**
 * Practice at the plate or on the mound with the real engine. Every pitch starts a game of its
 * own that ends with it, so nobody tires, no count runs, and there is nothing to store.
 */
export const practiceGame = (
  teams: State,
  seed: number,
  loaded?: BatPhysics,
  drill = false,
): PracticeGame => {
  const physics = loaded && alone(loaded);
  const ready = (number: number) => {
    const session = start(teams, seed + number);
    // Only the delivery varies with the pitch number. Each pitcher keeps the same form.
    session.running.game.setup.pitcherFormSeed = seed;
    const orders = seatsOf(session.view).map((seat) => ({ do: "takeSeat", seat }) as const);
    const seated = advance(session.running.game, { orders, until: "now", physics });
    const asked = after(seated, advance(seated.game, { until: "pitch", physics }));
    return { session, asked };
  };
  const first = ready(0);
  return {
    view: first.session.view,
    pitcher: pitcherOf(first.session.view),
    kinds: askedFor(first.asked, "pitch").context.kinds,
    pitch: (number, call) => {
      const { session, asked } = ready(number);
      const onItsWay = after(
        asked,
        advance(asked.game, {
          answer: { question: askedFor(asked, "pitch").id, by: "person", value: call },
          until: "pitch",
          physics,
        }),
      );
      const question = askedFor(onItsWay, "swing").id;
      return {
        flight: onItsWay.events.find(isPitch)!.flight,
        answer: (value) => {
          // Capture only this answer's plan. Practice can ask about the same pitch
          // repeatedly, so never share its stroke between answers or scenes.
          let stroke: readonly BatInterval[] | undefined;
          const measure = drill && physics?.strike && physics.measuredBat;
          const port: BatPhysics | undefined = measure
            ? {
                ...physics,
                measuredBat: (...inputs) => {
                  stroke = measure(...inputs);
                  return stroke;
                },
              }
            : physics;
          const over = advance(onItsWay.game, {
            answer: { question, by: "person", value },
            until: "pitch",
            physics: port,
          });
          const { events } = tellPlay(session, after(onItsWay, over), physics);
          const event = events.find(({ kind }) => kind === "pitch");
          if (event?.kind !== "pitch") throw new Error("Practice got no pitch to show");
          if (measure && event.recorded)
            event.recorded = { ...event.recorded, drill: true, ...(stroke?.length && { stroke }) };
          return { ...event, seq: number * 2 + (value.swing === false ? 1 : 2) };
        },
      };
    },
  };
};
