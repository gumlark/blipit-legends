import { fnv1a, seededRandom, shuffle } from "../base";
import {
  EARLIER_FIRST_NAMES,
  FAMOUS_NAMES,
  FIRST_NAMES,
  NEWER_LAST_NAMES,
  RECORDED_LAST_NAMES,
} from "./nameConstants";

/** Deals names like cards: none comes back before all of them have been used. */
function createDeck(rng: () => number, names: readonly string[]) {
  const pile: string[] = [];
  return (isFree: (name: string) => boolean): string => {
    if (!pile.some(isFree)) pile.push(...shuffle(rng, [...names]));
    const next = Math.max(0, pile.findIndex(isFree));
    return pile.splice(next, 1)[0];
  };
}

/** No "Hunter Hunter" or "Adam Adams", and nobody that a fan would take for the real one. */
const isOddPair = (first: string, last: string): boolean =>
  last.startsWith(first) || FAMOUS_NAMES.has(`${first} ${last}`);

export interface PlayerNamer {
  /** Gives a function that names the players of one team, one per call. */
  startTeam: () => () => string;
}

interface NameLists {
  first: readonly string[];
  /** Players get a name from each of these in turn. */
  last: readonly (readonly string[])[];
}

/**
 * Of every two players one gets a name that the announcers can say, so that they know half of each
 * team. Dealt from one list, two thirds of the players would be "the right fielder" to them.
 */
const ALL_NAMES: NameLists = {
  first: FIRST_NAMES,
  last: [RECORDED_LAST_NAMES, NEWER_LAST_NAMES],
};

/** What generator versions 3 to 6 know. */
export const EARLIER_NAMES: NameLists = {
  first: EARLIER_FIRST_NAMES,
  last: [RECORDED_LAST_NAMES],
};

/**
 * Names the players of all teams that are made together. Nobody shares a last name with a teammate,
 * and a last name comes back only after all others of its list have been used. Teams that already exist,
 * such as the user's own in a mixed league, are not looked at.
 *
 * It rolls its own dice, so that a longer list of names changes no city, position or rating.
 */
export function createPlayerNamer(seed: string, names: NameLists = ALL_NAMES): PlayerNamer {
  const rng = seededRandom(parseInt(fnv1a(`${seed}:player-names`), 16));
  const dealFirst = createDeck(rng, names.first);
  const dealLast = names.last.map((list) => createDeck(rng, list));
  const used = new Set<string>();

  return {
    startTeam: () => {
      const teammates = new Set<string>();
      const turns: typeof dealLast = [];
      return () => {
        // Which one comes first is chance, or the same positions would go without on every team.
        if (turns.length === 0) turns.push(...shuffle(rng, [...dealLast]));
        const last = turns.pop()!((name) => !teammates.has(name));
        const first = dealFirst((name) => !isOddPair(name, last) && !used.has(`${name} ${last}`));
        teammates.add(last);
        used.add(`${first} ${last}`);
        return `${first} ${last}`;
      };
    },
  };
}
