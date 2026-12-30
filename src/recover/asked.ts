import { readCarried } from "@blipit/analytics";
import {
  matchesTransfer,
  transferMessage,
  transferPair,
  type TransferStep,
} from "@gumlark/blipit-core/progress";
import { CARRIED, FAILED, HERE } from "@shared/utils/oldAddress";

import { noteVerifiedCopy } from "@storage/progressReminder";

import { hasPlayed } from "./hasPlayed";

/**
 * The old address's side of a copy without a second window. The game on the new address opens this
 * page in a hidden frame, which it may because both belong to the same site. It answers that one
 * address only, says whether something was played here, and hands over a copy when asked for it.
 * Nothing here is changed, but for the note that a copy arrived.
 */
export function answer(): void {
  const pair = transferPair(location.origin);
  if (!pair || location.origin !== pair.from) return;
  const { to } = pair;
  const { parent } = window;
  const say = (type: TransferStep, payload?: string) =>
    parent.postMessage(transferMessage(type, payload), to);
  let sent: { at: number; receipt: { name: string; fingerprint: string } } | undefined;

  window.addEventListener("message", (event) => {
    if (matchesTransfer(event, parent, to, "ready")) {
      const at = Date.now();
      void import("./portable")
        .then(({ prepareHandoff }) => prepareHandoff())
        .then(({ payload, receipt }) => {
          sent = { at, receipt };
          say("progress", payload);
        })
        .catch((error: unknown) => say(FAILED, error instanceof Error ? error.message : ""));
    } else if (sent && matchesTransfer(event, parent, to, "confirmed")) {
      noteVerifiedCopy(to, sent.at, sent.receipt);
    }
  });
  const carried = readCarried(window);
  if (carried) say(CARRIED, carried);
  void hasPlayed()
    .catch(() => false)
    .then((played) => say(HERE, played ? "yes" : "no"));
}
