import { takeCarried } from "@blipit/analytics";
import {
  matchesTransfer,
  transferMessage,
  transferPair,
  type TransferStep,
} from "@gumlark/blipit-core/progress";

import { noteTold, wasTold } from "./oldAddressTold";

/** Taken over once: a choice made on this address afterwards stands. */
export function takeFromOld(payload: string): void {
  if (wasTold()) return;
  takeCarried(window, payload);
  noteTold();
}

/** Answers from the frame that the shared list of steps doesn't have yet: whether something was
 * played there, and why a copy couldn't be made. */
export const HERE = "here" as TransferStep;
export const FAILED = "failed" as TransferStep;
/** The opt-out, the "No thanks" and the visit dates there, sent ahead of the answer. */
export const CARRIED = "carried" as TransferStep;

/**
 * The frame's answer where the browser keeps a frame's saved games apart from the old address's own,
 * as Safari does: something was used there, and only the old address itself can copy it.
 */
export const APART = "apart";

/** The recovery page, opened by the new home page on a first visit with nothing on the device. */
export const FIRST_VISIT = "#first-visit";

/** An old version there answers nothing at all, and a slow phone needs a while. */
const ANSWER_MS = 20_000;
/** Long seasons take a while to read and check. */
const COPY_MS = 90_000;

export interface OldAddress {
  /** Whether something was played there. Null when it didn't answer, `APART` when it can't tell. */
  played: Promise<boolean | typeof APART | null>;
  /** The copy, as text for `review`. */
  fetchCopy: () => Promise<string>;
  /** Tells it that the copy is in use here. */
  confirm: () => void;
  close: () => void;
}

/** Null anywhere but on a new address. The frame stays until `close`. */
export function askOldAddress(origin = location.origin): OldAddress | null {
  const pair = transferPair(origin);
  if (!pair || origin !== pair.to) return null;
  const { from } = pair;
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Your games on " + new URL(from).hostname;
  frame.src = from + "/recover/";
  const closers = new Set<() => void>();

  const next = <T>(patience: number, read: (event: MessageEvent) => { value: T } | undefined) =>
    new Promise<T | null>((resolve) => {
      const end = (value: T | null) => {
        window.removeEventListener("message", listen);
        window.clearTimeout(timer);
        closers.delete(giveUp);
        resolve(value);
      };
      const listen = (event: MessageEvent) => {
        const found = frame.contentWindow && read(event);
        if (found) end(found.value);
      };
      const giveUp = () => end(null);
      const timer = window.setTimeout(giveUp, patience);
      window.addEventListener("message", listen);
      closers.add(giveUp);
    });
  const isFrom = (event: MessageEvent, type: TransferStep) =>
    matchesTransfer(event, frame.contentWindow!, from, type);
  const say = (type: TransferStep) => frame.contentWindow?.postMessage(transferMessage(type), from);

  const played = next(ANSWER_MS, (event) => {
    if (isFrom(event, CARRIED)) takeFromOld(String(event.data.payload));
    if (!isFrom(event, HERE)) return;
    const value: boolean | typeof APART =
      event.data.payload === APART ? APART : event.data.payload === "yes";
    return { value };
  });
  document.body.append(frame);
  return {
    played,
    fetchCopy: async () => {
      const waiting = next<{ copy?: string; problem?: string }>(COPY_MS, (event) => {
        if (isFrom(event, "progress") && typeof event.data.payload === "string")
          return { value: { copy: event.data.payload } };
        if (isFrom(event, FAILED)) return { value: { problem: String(event.data.payload) } };
      });
      say("ready");
      const reply = await waiting;
      if (reply?.copy) return reply.copy;
      throw new Error(
        reply?.problem ||
          `${new URL(from).hostname} did not answer. Open it once, let it update, then try again.`,
      );
    },
    confirm: () => say("confirmed"),
    close: () => {
      closers.forEach((giveUp) => giveUp());
      frame.remove();
    },
  };
}
