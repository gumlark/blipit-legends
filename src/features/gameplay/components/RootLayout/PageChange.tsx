import * as React from "react";

import { isGamePath } from "@shared/utils/gamePath";
import { useLocation } from "react-router";

import { SrOnly } from "./styles";

/** Pages load their code first, and some take the focus themselves. */
const SETTLE_MS = 400;
const MAX_LOOKS = 50;

/**
 * A new page here is only new content, so screen readers say nothing and a pressed button takes the
 * focus with it. Focus then goes to the heading, or the title is read out where it stays put.
 */
const PageChange: React.FunctionComponent = () => {
  const { pathname } = useLocation();
  const [title, setTitle] = React.useState("");
  const shown = React.useRef(pathname);
  React.useEffect(() => {
    if (shown.current === pathname) return;
    setTitle("");
    let looks = 0;
    let hasActed = false;
    const act = () => {
      hasActed = true;
    };
    document.addEventListener("pointerdown", act, true);
    document.addEventListener("keydown", act, true);
    const settled = setInterval(() => {
      looks++;
      const isLost = !document.activeElement || document.activeElement === document.body;
      const heading = document.querySelector<HTMLElement>("h1");
      const inGame = isGamePath(pathname);
      // A page that is still loading has no heading yet.
      if (isLost && !heading && !inGame && looks < MAX_LOOKS) return;
      clearInterval(settled);
      shown.current = pathname;
      // In a game, a manager question takes the focus only while nothing else has it. And whatever
      // somebody pressed on the new page already may be about to move the focus itself.
      if (!isLost || !heading || inGame || hasActed) {
        setTitle(document.title);
        return;
      }
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      // Nothing to press here, so no browser box around it either.
      heading.style.outline = "none";
      heading.focus({ preventScroll: true });
    }, SETTLE_MS);
    return () => {
      clearInterval(settled);
      document.removeEventListener("pointerdown", act, true);
      document.removeEventListener("keydown", act, true);
    };
  }, [pathname]);
  return <SrOnly aria-live="polite">{title}</SrOnly>;
};

export default PageChange;
