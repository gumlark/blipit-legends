import * as React from "react";

interface PanelPages<P extends string> {
  /** The second page that is open. Null on the first. */
  page: P | null;
  setPage: (page: P | null) => void;
  /** To the first page without moving the focus, for a panel that opens anew. */
  reset: () => void;
  /** For the button that leads back. */
  backRef: React.RefObject<HTMLButtonElement | null>;
}

/** The second pages of a panel. What was pressed is gone, so the focus goes along. */
export const usePages = <P extends string>(
  panelRef: React.RefObject<HTMLElement | null>,
): PanelPages<P> => {
  const [page, setPage] = React.useState<P | null>(null);
  const backRef = React.useRef<HTMLButtonElement>(null);
  const lastPage = React.useRef(page);
  React.useLayoutEffect(() => {
    const left = lastPage.current;
    lastPage.current = page;
    if (page && panelRef.current) panelRef.current.scrollTop = 0;
    // To the way back, or back to the row it came from, which may have to scroll into sight.
    if (page) backRef.current?.focus();
    else if (left) panelRef.current?.querySelector<HTMLElement>(`[data-page="${left}"]`)?.focus();
  }, [page, panelRef]);
  const reset = () => {
    lastPage.current = null;
    setPage(null);
  };
  return { page, setPage, reset, backRef };
};
