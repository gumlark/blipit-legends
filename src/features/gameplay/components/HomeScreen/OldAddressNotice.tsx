import * as React from "react";

import { transferPair } from "@gumlark/blipit-core/progress";

import { askOldAddressAgainIn, mayAskOldAddress, mayCopyByItself } from "@storage/progressReminder";

import { Notice } from "./ProgressReminder";

/** Games can still be started on the old address, so an empty one is asked again some day. */
const NOTHING_THERE_DAYS = 7;
/** A version from before this question has to update first, which takes one visit. */
const NO_ANSWER_DAYS = 1;
const LATER_DAYS = 30;

/**
 * On the new address only: brings over the games that this browser has on the old one. The first
 * time, with nothing played here, the recovery page copies them by itself. After that it offers.
 */
export default function OldAddressNotice({ onDismiss }: { onDismiss: () => void }) {
  const [found, setFound] = React.useState<"here" | "apart" | null>(null);
  const heading = React.useId();
  const pair = transferPair(window.location.origin);
  const from = pair && pair.to === window.location.origin ? pair.from : null;

  React.useEffect(() => {
    if (!from || !mayAskOldAddress()) return;
    let close: (() => void) | undefined;
    let active = true;
    // The home page comes first. This may load a second page.
    const timer = window.setTimeout(async () => {
      const { APART, askOldAddress, FIRST_VISIT } = await import("@shared/utils/oldAddress");
      const { hasPlayed } = await import("../../../../recover/hasPlayed");
      const address = active ? askOldAddress() : null;
      if (!address) return;
      close = address.close;
      const answer = await address.played;
      address.close();
      if (!active) return;
      if (answer === APART) return setFound("apart");
      if (answer) {
        const empty = !(await hasPlayed().catch(() => true));
        if (!active) return;
        if (empty && mayCopyByItself()) window.location.replace("/recover/" + FIRST_VISIT);
        else setFound("here");
      } else askOldAddressAgainIn(answer === null ? NO_ANSWER_DAYS : NOTHING_THERE_DAYS);
    }, 2000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      close?.();
    };
  }, [from]);

  if (!from || !found) return null;
  const host = new URL(from).hostname;
  const apart = found === "apart";
  return (
    <Notice aria-labelledby={heading}>
      <div>
        <h2 id={heading}>{apart ? `Played on ${host}?` : `You have games on ${host}`}</h2>
        <p>
          {apart
            ? `If you played there, this browser can’t bring your games from here. Open ${host} and tap “Copy to ${window.location.hostname}”. The originals stay there, and the two won’t sync.`
            : "Bring a copy of them here. The originals stay there, and the two won’t sync."}
        </p>
      </div>
      <div>
        <a href={apart ? from + "/recover/" : "/recover/#bring"}>
          {apart ? `Open ${host}` : "Bring my games here"}
        </a>
        <button
          type="button"
          onClick={() => {
            askOldAddressAgainIn(LATER_DAYS);
            setFound(null);
            onDismiss();
          }}
        >
          Remind me in 30 days
        </button>
      </div>
    </Notice>
  );
}
