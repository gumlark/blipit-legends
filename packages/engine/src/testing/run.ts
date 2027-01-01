import type { Answer, Game, GameEvent, Order, Question, Setup, StopAt } from "../contract";
import type { BatPhysics } from "../physics";
import type { Running } from "../save";
import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { advance, createGame } from "../steps";
import { onlyInIntegration } from "./onlyInIntegration";

export interface Script {
  /** Orders before the first pitch, such as taking a seat. */
  first?: readonly Order[];
  /** Orders to give now, asked before every move. */
  orders?: (game: Game) => readonly Order[];
  /** What a person says to a question. */
  answer?: (question: Question, game: Game) => Answer;
  until?: StopAt;
  physics?: BatPhysics;
  /** Read tracks before the scorekeeper drops them from closed innings. */
  observe?: (events: readonly GameEvent[]) => void;
  /** Save, turn into text, read back and reopen after every move. */
  reopen?: boolean;
}

export const reopened = (running: Running): Running => {
  const opened = openSaved(JSON.parse(JSON.stringify(saveGame(running))));
  if (!opened.ok) throw new Error(`Can't reopen: ${opened.why}`);
  return opened.running;
};

/** Plays a whole game, with whatever people the script puts in it. */
export const playGame = (setup: Setup, script: Script = {}): Running => {
  onlyInIntegration();
  const { until = "final", reopen = false, answer, orders } = script;
  let running = startRunning(createGame(setup));
  let give: readonly Order[] = script.first ?? [];
  for (let moves = 0; running.game.phase.at !== "final"; moves++) {
    if (moves > 1_000_000) throw new Error("The game never ends");
    const { open } = running.game;
    if (open && !answer) throw new Error(`Nobody answers ${open.kind}`);
    const reply = open && answer ? answer(open, running.game) : undefined;
    const more = orders ? [...give, ...orders(running.game)] : give;
    const result = advance(running.game, {
      answer: reply,
      orders: more,
      until,
      physics: script.physics,
    });
    script.observe?.(result.events);
    running = keepUp(running, result);
    give = [];
    if (reopen && running.game.phase.at !== "final") running = reopened(running);
  }
  return running;
};
