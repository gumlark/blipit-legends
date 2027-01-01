import type { PlayerFeatures, PlayerKit, PlayerLook } from "@blipit/league";
import { BULLPEN_USE, chooseFace, facesAsBefore, finishFace } from "@blipit/league";

import type { CharacterSpec, TeamRoster } from "../types";
import people from "./people.json";
import { trait } from "./traits";

/** Whose photo face someone has, and what makes it their own. */
export interface Look {
  /** A name in `people.json`. */
  face: string;
  /** Multiplies the face and arms, for complexions the photos don't cover. */
  tint: number;
  /** How much of each beard in `beards.webp` he wears: goatee, full beard, scruff. */
  beard: readonly [goatee: number, full: number, scruff: number];
  /** What somebody chose to change about the face and hair. */
  features?: PlayerFeatures;
  /** Saved with a player. Without it, it comes from their id. */
  kit?: PlayerKit;
}

const VETERANS = people.filter((p) => p.veteran);
export const VETERAN_FACES: readonly string[] = VETERANS.map((p) => p.face);

type Person = Pick<CharacterSpec, "id" | "kind" | "crew" | "passing">;

const BARE = [0, 0, 0] as const;

const finish = (id: string, face: string): Look => {
  const { tint, beard } = finishFace(id, face);
  return { face, tint, beard: [beard.goatee, beard.full, beard.scruff] };
};

const teamOf = (id: string): string => id.slice(0, id.lastIndexOf(":") + 1);

/**
 * Gives saved players their own looks, and hands out faces to the others so that nobody looks like
 * a teammate. The order depends on who is on the team and nothing else, so those keep their looks
 * from game to game too.
 */
export class Casting {
  private readonly looks = new Map<string, Look>();
  private readonly used = new Map<string, Map<string, number>>();

  private readonly farOff: ReadonlySet<string>;

  constructor(rosters: readonly TeamRoster[] = []) {
    this.farOff = new Set(rosters.flatMap(({ bullpen = [] }) => bullpen));
    for (const { looks = {} } of rosters) {
      for (const [id, look] of Object.entries(looks)) this.remember(id, look);
    }
    for (const { everyone } of rosters) {
      const order = [...everyone].sort((a, b) => trait(a, "order") - trait(b, "order"));
      for (const id of order) this.lookOf({ id, kind: "player" });
    }
  }

  /** From now on this person looks as saved. */
  remember(id: string, { face, tint, beard, features, ...kit }: PlayerLook): void {
    const before = this.looks.get(id);
    const used = this.usedOn(teamOf(id));
    if (before)
      used.set(before.face, used.get(before.face)! - (this.farOff.has(id) ? BULLPEN_USE : 1));
    this.keep(id, { face, tint, beard: [beard.goatee, beard.full, beard.scruff], features, kit });
  }

  private usedOn(team: string): Map<string, number> {
    const used = this.used.get(team) ?? new Map<string, number>();
    this.used.set(team, used);
    return used;
  }

  private keep(id: string, look: Look, team = teamOf(id)): void {
    const used = this.usedOn(team);
    // When faces run out, the first to be shared are those of relievers, who sit far off in the bullpen.
    used.set(look.face, (used.get(look.face) ?? 0) + (this.farOff.has(id) ? BULLPEN_USE : 1));
    this.looks.set(id, look);
  }

  lookOf(person: Person): Look {
    const known = this.looks.get(person.id);
    if (known) return known;
    // They change bases every night, so who is seen first must not decide who gets which face.
    for (const id of [...(person.crew ?? [])].sort()) this.cast({ ...person, id });
    return this.looks.get(person.id) ?? this.cast(person);
  }

  private cast({ id, kind, crew = [], passing }: Person): Look {
    const player = kind === "player";
    // Neither another crew nor somebody who is never seen may take a face away from this one.
    const team = player ? teamOf(id) : [kind, passing, ...[...crew].sort()].join();
    const used = this.usedOn(team);
    const face = chooseFace(id, player ? facesAsBefore(used) : VETERANS, used);
    const look: Look = player ? finish(id, face) : { face, tint: 1, beard: BARE };
    this.keep(id, look, team);
    return look;
  }
}
