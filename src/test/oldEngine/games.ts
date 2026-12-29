import type { State } from "@feat/gameplay/context/index";

import recorded from "./games.json";

/**
 * Eight whole games that the app's first engine played on December 22, 2026, before it was
 * removed: `makeEngineTeams`, seeds 1 to 8, with the computer managing both sides. They stand
 * for what players still have in their saves, so never edit or record them again.
 *
 * Each state on the way holds only what differs from the last one.
 */
export const OLD_GAMES: { seed: number; states: State[] }[] = recorded.map(
  ({ seed, last, before }) => ({
    seed,
    states: [...before.map((change) => ({ ...last, ...change })), last] as unknown as State[],
  }),
);
