/** One step of a game as only what it changed: a whole game is far too big to send every pitch. */
import type { NewGameStep } from "@feat/gameplay/context/engine";
import { type Patch, patcher, patchReader } from "@shared/utils/patch";

import type { Session } from "./sessionType";

/** What every step starts from. Its events tell of the view before them, or of one like it. */
const blank = (game: Session, events: number) => ({
  game,
  lines: [],
  events: Array.from({ length: events }, () => ({ before: game.view, after: game.view })),
});

export interface PackedStep {
  events: number;
  patch: Patch;
}

export const packStep = (from: Session, step: NewGameStep): PackedStep => {
  const events = step.events.length;
  return { events, patch: patcher()(blank(from, events), step) };
};

/** The same step again. Whatever it left alone is still the page's own object. */
export const unpackStep = (from: Session, { events, patch }: PackedStep): NewGameStep =>
  patchReader()(blank(from, events), patch) as NewGameStep;
