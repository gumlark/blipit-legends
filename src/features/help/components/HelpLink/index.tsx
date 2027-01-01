import * as React from "react";
import { createPortal } from "react-dom";

import HelpWindow from "@feat/help/components/HelpWindow";
import { useLocation, useSearchParams } from "react-router";

type Props = {
  /** An address of the help site, also in `HELP_ADDRESSES`, which checks that it exists. */
  href: string;
  children: React.ReactNode;
};

const PARAM = "help";

/**
 * The page before. Pages that were read in the frame are in the browser's history too, and only
 * the newer way steps over them.
 */
const goBack = () => {
  const { navigation } = window as { navigation?: { canGoBack: boolean; back: () => void } };
  if (navigation?.canGoBack) navigation.back();
  else window.history.back();
};

/**
 * A link that shows its help page in a window over a form. A new tab doesn't do: in the installed
 * app, going back from there closed the app, and the form with it. The open window is in the
 * address, so going back closes just the window.
 */
const HelpLink: React.FunctionComponent<Props> = ({ href, children }) => {
  const ref = React.useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const isOpen = params.get(PARAM) === "open";
  const wasOpen = React.useRef(false);
  /** An address with the window open can only be left over from a reload, which closed it. */
  const isLeftOver = React.useRef(isOpen);

  const setHelp = (open: boolean, replace: boolean) =>
    setParams(
      (before) => {
        const next = new URLSearchParams(before);
        if (open) next.set(PARAM, "open");
        else next.delete(PARAM);
        return next;
      },
      { replace, state: location.state, preventScrollReset: true },
    );

  React.useEffect(() => {
    if (!isOpen) isLeftOver.current = false;
    if (isLeftOver.current) return setHelp(false, true);
    wasOpen.current = isOpen;
    if (isOpen && !ref.current?.open) ref.current?.showModal();
    if (!isOpen && ref.current?.open) ref.current.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the address says so
  }, [isOpen]);

  const open = (event: React.MouseEvent) => {
    // The browser's own ways to open a link elsewhere still work.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!isOpen) setHelp(true, false);
  };

  const handleClose = () => {
    // Going back closed it, so there is nothing left to step back from.
    if (!wasOpen.current) return;
    wasOpen.current = false;
    goBack();
  };

  return (
    <>
      <a href={href} aria-haspopup="dialog" onClick={open}>
        {children}
      </a>
      {/* Not inside the form, which turns its buttons off while a team is locked. */}
      {createPortal(
        <HelpWindow
          dialogRef={ref}
          page={isOpen ? { src: href, visit: 1 } : null}
          isOverForm
          onClose={handleClose}
        />,
        document.body,
      )}
    </>
  );
};

export default HelpLink;
