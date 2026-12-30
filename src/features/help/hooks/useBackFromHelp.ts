import { HELP_HOME } from "@feat/help/helpAddress";
import { useLocation, useNavigate } from "react-router";

/**
 * The Back button of an app page that the help links to. The help is outside the app, so only the
 * browser knows that the player came from there. Anyone else goes to `otherwise`.
 */
export const useBackFromHelp = (otherwise: string): (() => void) => {
  const navigate = useNavigate();
  const { key, search } = useLocation();

  return () => {
    const isFirstPage = key === "default";
    const cameFromHelp =
      isFirstPage &&
      (document.referrer.startsWith(`${window.location.origin}${HELP_HOME}`) ||
        (document.referrer === window.location.origin + "/" &&
          new URLSearchParams(search).get("from") === "help"));
    if (cameFromHelp && window.history.length > 1) {
      window.history.back();
      return;
    }
    // Opened from the help in a game, in its own tab. Closing it shows the game again.
    if (cameFromHelp) window.close();
    navigate(otherwise);
  };
};
