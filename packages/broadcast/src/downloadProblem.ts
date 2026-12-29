import type { FailureCause, FailureReason } from "./analytics/events";
import { isPageOutdated } from "./offline/pageVersion";

/** Thrown when the browser takes the graphics card away, usually to save memory. */
export class GraphicsLost extends Error {}

/** The loading never came to an end. */
export class NeverCame extends Error {
  constructor(readonly during: "downloading" | "drawing") {
    super("3D picture never came");
  }
}

/** How Chrome, Firefox and Safari word it, and our own loaders, which end with the HTTP status. */
const NOT_DOWNLOADED =
  /^(failed to fetch|network ?error|the network connection|error loading|load failed|importing a module|unable to preload)|(\([45]\d\d\)|: not on the server)$/i;

/** The server is in trouble, which says nothing about the version. */
const SERVER_TROUBLE = /\(5\d\d\)$/;

/** The same failure as a short code, for the usage reports. */
export const failureReason = (error: unknown): FailureReason => {
  if (error instanceof GraphicsLost) return "graphics_lost";
  if (error instanceof NeverCame) return "never_came";
  if (!(error instanceof Error && NOT_DOWNLOADED.test(error.message))) return "crash";
  const isGone = navigator.onLine && !SERVER_TROUBLE.test(error.message);
  return isGone && isPageOutdated() ? "old_version" : "download";
};

/** What exactly kept the picture away, for the usage reports, if more is known than the reason. */
export const failureCause = (error: unknown): FailureCause | undefined => {
  if (error instanceof NeverCame) return error.during;
  if (failureReason(error) !== "download") return undefined;
  if (!navigator.onLine) return "offline";
  const { message } = error as Error;
  if (/(\(404\)|: not on the server)$/i.test(message)) return "missing";
  return /\([45]\d\d\)$/.test(message) ? "server" : "connection";
};

/** Words for a viewer whose 3D view did not start. */
export const whyFailed = (error: unknown, lighterNext = false): string => {
  if (!navigator.onLine)
    return "You're offline and 3D isn't saved on this device yet, so the game is in Classic view. Connect once, then choose 3D.";
  if (failureReason(error) === "old_version")
    return "BlipIt has a new version, and 3D needs it. Choose Update now when it appears; your game is saved first. If it doesn't, close every BlipIt window and open BlipIt again.";
  if (lighterNext)
    return "The 3D picture was too heavy for this device, so the game is in Classic view. Choose TV to open it with a lighter picture.";
  return error instanceof TypeError
    ? "3D Broadcast could not be downloaded. Check your connection, reload the page, then choose 3D again."
    : "3D Broadcast stopped working, so the game is in Classic view. Choose 3D to try again, or reload the page first if it keeps stopping.";
};
