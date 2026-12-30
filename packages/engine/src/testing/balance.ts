import type { Bag, EventOf, GameEvent, PlayerId, Setup } from "../contract";
import { type BatPhysics, TICKS } from "../physics";
import { gapMetres, rounded } from "./balanceTracks";
import { problemsIn } from "./check";
import { add, type Counts, GameGroups } from "./gameGroups";
import { SeasonTally } from "./majors";
import { pivotEvidence, twoOutEvidence } from "./turnEvidence";

type End = EventOf<"playOver">;
type Fielded = EventOf<"fielded">;
type Throw = EventOf<"threw">;
const split = (speed: number) => (speed < -3 ? "slow" : speed > 3 ? "fast" : "middle");

/** Observes one full event stream before the saver drops its positional tracks. */
export class BalanceReport extends GameGroups {
  readonly tally = new SeasonTally();
  readonly advances: Record<string, Counts> = {};
  readonly turns: Record<string, Counts> = {};
  readonly touched = { second: 0, third: 0, outAtThird: 0, triples: 0 };
  private extraBases = 0;

  play(setup: Setup, physics?: BatPhysics): void {
    if (!setup.tracks) throw new Error("Runner diagnostics require a setup with tracks");
    this.extraBases = 0;
    const { game, book } = this.tally.play(setup, physics, (events) => this.plays(setup, events));
    const issues = problemsIn(game, book);
    if (issues.length) throw new Error("Seed " + setup.seed + ": " + issues.join(", "));
    this.result(setup, book, this.extraBases);
  }

  private plays(setup: Setup, events: readonly GameEvent[]): void {
    let bases: (string | null)[] = [];
    let outs = 0;
    let steps: GameEvent[] = [];
    for (const event of events) {
      if (event.type === "halfStart") {
        outs = 0;
        bases = [null, event.runnerOnSecond, null];
      }
      if (event.type === "changed" && event.as === "run")
        bases = bases.map((id) => (id === event.out ? event.in : id));
      if (event.type !== "playOver") {
        steps.push(event);
        continue;
      }
      const pickup = steps.find((e) => e.type === "fielded");
      const throws = steps.filter((e) => e.type === "threw");
      const speed = setup.teams[event.batting].players[event.batter]!.ratings.speed;
      this.doublePlay(event, steps, throws, bases, outs, speed);
      const hit = event.ruling.batter;
      if (event.launch && !steps.some((e) => e.type === "ballOver")) {
        // Same live-contact filter as scripts/physics/benchmark.ts, independent of the hit credit.
        if (
          hit &&
          Math.abs(event.launch.spray) <= 45 &&
          !steps.some((s) => s.type === "swing" && s.answer.swing === "bunt")
        ) {
          const reach = (bag: Bag) =>
            steps.some((s) => s.type === "touched" && s.runner === event.batter && s.bag === bag);
          if (reach(2)) this.touched.second++;
          if (reach(3)) this.touched.third++;
          if (event.ruling.outs.some((o) => o.id === event.batter && o.at === 3))
            this.touched.outAtThird++;
          if (hit === "triple") this.touched.triples++;
        }
        const chance = (label: string, id: string, target: Bag) => {
          this.advance(
            event,
            steps,
            pickup,
            throws,
            label,
            id,
            target,
            setup.teams[event.batting].players[id]!.ratings.speed,
            outs,
          );
        };
        if (hit === "double" || hit === "triple") chance("batterTo3", event.batter, 3);
        if (hit === "single" && bases[0]) chance("firstTo3", bases[0], 3);
        if (hit === "single" && bases[1]) chance("secondHome", bases[1], 4);
        if (hit === "double" && bases[0]) chance("firstHome", bases[0], 4);
      }
      outs = event.after.outs;
      bases = event.after.bases.map((b) => b?.id ?? null);
      steps = [];
    }
  }

  private advance(
    e: End,
    steps: GameEvent[],
    pickup: Fielded | undefined,
    throws: Throw[],
    label: string,
    id: PlayerId,
    target: Bag,
    speed: number,
    outs: number,
  ): void {
    const { bases, runs } = e.ruling;
    const safe =
      runs.some((r) => r.id === id) || bases.some((b, i) => b?.id === id && i + 1 >= target);
    const out = e.ruling.outs.find((o) => o.id === id);
    const at = steps.find(
      (s): s is EventOf<"touched"> =>
        s.type === "touched" && s.runner === id && s.bag === target - 1,
    );
    const sent =
      at !== undefined &&
      steps.some(
        (s) =>
          s.type === "chose" &&
          s.what === "advance" &&
          s.by === id &&
          s.tick >= at.tick &&
          s.why.reason === "extraBase",
      );
    const tried =
      safe || out?.at === target || (at !== undefined && rounded(e.track, id, target, at.tick));
    const back = tried && bases[target - 2]?.id === id;
    const held = !tried && bases[target - 2]?.id === id;
    const cut = !!out && tried;
    if (safe && label !== "batterTo3") this.extraBases++;
    const row = {
      n: 1,
      sent: +sent,
      held: +held,
      returned: +back,
      safe: +safe,
      cut: +cut,
      other: +(!held && !back && !safe && !cut),
    };
    add(this.advances, label, row);
    if (label !== "batterTo3") return;
    const gap = gapMetres(e.track, pickup);
    const relay = throws[1];
    for (const key of [
      split(speed),
      "outs" + outs,
      gap === undefined ? "noTrack" : gap >= 25 ? "gap25+" : "gapUnder25",
      !pickup ? "noPickup" : pickup.tick < 6 * TICKS ? "pickupUnder6" : "pickup6+",
      !throws.length
        ? "noThrow"
        : !relay
          ? "oneThrow"
          : relay.tick < 10 * TICKS
            ? "secondUnder10"
            : "second10+",
    ])
      add(this.advances, key, row);
  }

  private doublePlay(
    e: End,
    steps: GameEvent[],
    throws: Throw[],
    bases: (string | null)[],
    outs: number,
    speed: number,
  ): void {
    const two = e.ruling.outs.length === 2;
    if (two) add(this.turns, "twoOutEvidence", twoOutEvidence(steps, e.ruling.outs, e.errors));
    const ground =
      e.launch &&
      e.launch.angle < 10 &&
      !steps.some((s) => s.type === "swing" && s.answer.swing === "bunt");
    const first = e.ruling.outs[0];
    const chance =
      ground &&
      bases[0] &&
      outs < 2 &&
      e.ruling.batter !== null &&
      !e.ruling.outs.some((o) => o.how === "caught");
    if (!chance) {
      if (two) add(this.turns, ground ? "otherGround" : "otherPlay", { dp: 1 });
      return;
    }
    const atFirst = steps.find(
      (s): s is EventOf<"touched"> => s.type === "touched" && s.bag === 1 && s.runner === e.batter,
    );
    const pivot =
      first?.at === 2 && first.how === "force" && (!atFirst || atFirst.tick > first.tick);
    if (pivot)
      add(this.turns, "pivotEvidence", pivotEvidence(steps, first, e.batter, e.ruling.outs[1]));
    const attempt = pivot ? throws.find((s) => s.to === 1 && s.tick >= first.tick) : undefined;
    const row = {
      n: 1,
      dp: +two,
      pivot: +pivot,
      tried: +!!attempt,
      finished: +(!!attempt && two && e.ruling.outs[1]?.at === 1),
    };
    for (const key of [
      "force",
      "outs" + outs,
      split(speed),
      throws[0]?.to === 2 ? "toSecond" : "otherFirstThrow",
    ])
      add(this.turns, key, row);
    if (attempt && first)
      add(this.turns, attempt.tick - first.tick < TICKS * 0.4 ? "under400ms" : "400ms+", row);
  }
}
