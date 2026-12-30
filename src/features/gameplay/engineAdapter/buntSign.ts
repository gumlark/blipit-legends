import { buntBlock } from "@blipit/engine";
import type { BuntSign, NewGame } from "@feat/gameplay/context/engine";

import type { Session } from "./sessionType";

const blocked = {
  defense: "Your team must be batting.",
  busy: "Finish the current play or decision first.",
  conflict: "Another tactic is already on for this pitch.",
  strikes: "At two strikes a foul bunt means strike three. The sacrifice sign is off.",
  outs: "With two outs a sacrifice would end the inning.",
  empty: "A sacrifice needs a runner on first or second.",
};

export function buntSign(session: NewGame, side: 0 | 1): BuntSign | null {
  const { running, view, answered } = session as Session;
  if (!running || view.gameOver) return null;
  const { game } = running;
  const reason = buntBlock(game, side);
  if (reason === "seat") return null;
  const active = game.now.batting === side && game.now.order === "bunt";
  if (answered) return { active, detail: blocked.busy };
  if (reason) return { active, detail: blocked[reason] };
  const team = game.now.teams[side];
  const batter = team.batting[team.up]!;
  const name = view.playerOverrides[side][batter]?.nickname?.trim() || `Batter #${team.up + 1}`;
  return {
    active,
    detail: active
      ? `Bunt on for ${name} next pitch. The sign stays on until two strikes or the end of this at-bat unless canceled.`
      : `Ask ${name} to bunt on the next pitch. Risk an out to move a runner up.`,
    action: {
      type: "engine_bunt_sign",
      payload: { side, batter, event: game.nextEvent, on: !active },
    },
  };
}
