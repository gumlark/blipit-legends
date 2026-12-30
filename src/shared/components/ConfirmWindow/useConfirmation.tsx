import * as React from "react";

import ConfirmWindow from "./index";

interface Question {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
}

export type AskConfirmation = (question: Question, signal?: AbortSignal) => Promise<boolean>;

interface Request extends Question {
  id: number;
  answer: (accepted: boolean) => void;
}

/**
 * Render confirmation beside the panel that asks the question, so cancelling just the
 * question cannot also close the panel. A second request never replaces an unanswered one.
 */
export function useConfirmation() {
  const [request, setRequest] = React.useState<Request | null>(null);
  const pending = React.useRef<Request | null>(null);
  const mounted = React.useRef(false);
  const serial = React.useRef(0);
  const opener = React.useRef<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.answer(false);
    };
  }, []);

  React.useLayoutEffect(() => {
    if (request) return;
    // Native dialog.close() normally restores focus. Never displace a new focus target.
    if (document.activeElement === document.body && opener.current?.isConnected) {
      opener.current.focus({ preventScroll: true });
    }
    opener.current = null;
  }, [request]);

  const ask = React.useCallback<AskConfirmation>((question, signal) => {
    if (!mounted.current || pending.current || signal?.aborted) return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
      const cancel = () => next.answer(false);
      const next: Request = {
        ...question,
        id: ++serial.current,
        answer(accepted) {
          if (pending.current !== next) return;
          signal?.removeEventListener("abort", cancel);
          pending.current = null;
          setRequest(null);
          resolve(accepted);
        },
      };
      const active = document.activeElement;
      opener.current ??= active instanceof HTMLElement ? active : null;
      pending.current = next;
      signal?.addEventListener("abort", cancel);
      setRequest(next);
    });
  }, []);

  const confirmation = request && (
    <ConfirmWindow
      key={request.id}
      title={request.title}
      goAhead={request.confirmLabel}
      wayOut={request.cancelLabel}
      onClose={() => request.answer(false)}
      onGoAhead={() => request.answer(true)}
    >
      {request.message}
    </ConfirmWindow>
  );

  return { ask, confirmation };
}
