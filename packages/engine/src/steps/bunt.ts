import type { Game, Order, RefusalReason, Side } from "../contract";
import { isHeld, manager, unmark } from "./seats";
import { batterId } from "./work";

export const MANUAL_BUNT = "buntSign";

/** The manager can explicitly call a sacrifice even outside the automatic offer window. */
export function buntBlock(game: Game, side: Side) {
  const { now } = game;
  if (!isHeld(game, manager(side))) return "seat" as const;
  if (now.batting !== side) return "defense" as const;
  if (game.phase.at !== "between" || game.open) return "busy" as const;
  if (now.order === "bunt") return null; // Always allow cancellation between pitches.
  if (now.order || now.going) return "conflict" as const;
  if (now.strikes >= 2) return "strikes" as const;
  if (now.outs >= 2) return "outs" as const;
  if (!now.bases[0] && !now.bases[1]) return "empty" as const;
  return null;
}

export function setBunt(
  game: Game,
  order: Extract<Order, { do: "buntSign" }>,
): true | RefusalReason {
  const { side, batter, event, on } = order;
  if (!isHeld(game, manager(side))) return "seatNotHeld";
  if (
    event !== game.nextEvent ||
    batter !== batterId(game) ||
    on === (game.now.order === "bunt") ||
    buntBlock(game, side)
  )
    return "notAnOption";
  game.now.order = on ? "bunt" : null;
  if (on) game.now.asked.push(MANUAL_BUNT);
  else unmark(game, MANUAL_BUNT);
  return true;
}

/** A safe throw back to the bag consumes no pitch. Recheck the opportunity after any play. */
export function checkBunt(game: Game, leaving?: Side): void {
  const { now } = game;
  if (!now.asked.includes(MANUAL_BUNT)) return;
  if (
    now.order === "bunt" &&
    leaving !== now.batting &&
    now.outs < 2 &&
    (now.bases[0] || now.bases[1])
  )
    return;
  if (now.order === "bunt") now.order = null;
  unmark(game, MANUAL_BUNT);
}
