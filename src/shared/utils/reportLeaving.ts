import { sendEvent } from "./analytics";
import { type GameMoment, getGameMoment } from "./gameMoment";

/** What became of the 3D picture that was asked for. */
type Picture = "loading" | "shown" | "failed" | "none";

let picture: Picture = "none";
let watching = false;

export const setPicture = (next: Picture): void => {
  picture = next;
};

const doing = (): GameMoment => getGameMoment() ?? "none";

/**
 * Tells what was going on each time the page is hidden or closed, also where no game ran. A phone
 * may never give a page another chance, so every time counts as the last; the newest one is true.
 */
export const reportLeaving = (): void => {
  if (watching) return;
  watching = true;
  let shownMs = 0;
  let shownSince: number | undefined = document.hidden ? undefined : 0;

  const leave = (closing: boolean): void => {
    // Closing a page hides it too, in either order, and one in the background was left before.
    if (shownSince === undefined) return;
    shownMs += performance.now() - shownSince;
    shownSince = undefined;
    sendEvent("page_left", {
      seconds: Math.round(shownMs / 1000),
      doing: doing(),
      picture,
      closing,
    });
  };
  const back = (): void => {
    shownSince ??= performance.now();
  };
  document.addEventListener("visibilitychange", () => (document.hidden ? leave(false) : back()));
  window.addEventListener("pagehide", () => leave(true));
  // A page that comes back from the browser's memory doesn't always say that it is visible again.
  window.addEventListener("pageshow", () => !document.hidden && back());
};
