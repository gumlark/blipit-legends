import * as React from "react";

import { isGamePath } from "@shared/utils/gamePath";
import { useLocation } from "react-router";

import { SrOnly } from "./styles";

/** Pages load their code first, and some take the focus themselves. */
const SETTLE_MS = 400;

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
    const settled = setTimeout(() => {
      shown.current = pathname;
      const isLost = !document.activeElement || document.activeElement === document.body;
      const heading = document.querySelector<HTMLElement>("h1");
      // In a game, a manager question takes the focus only while nothing else has it.
      if (!isLost || !heading || isGamePath(pathname)) {
        setTitle(document.title);
        return;
      }
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }, SETTLE_MS);
    return () => clearTimeout(settled);
  }, [pathname]);
  return <SrOnly aria-live="polite">{title}</SrOnly>;
};

export default PageChange;
