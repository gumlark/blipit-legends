import * as React from "react";

import { progressDestination } from "@feat/gameplay/utils/progressReminder";
import { styled } from "styled-components";

import {
  CAPTURED_AT,
  REMIND_AFTER,
  remindLater,
  VERIFIED_DESTINATION,
} from "@storage/progressReminder";

export const Notice = styled.section`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.lg};
  padding: ${({ theme }) => theme.spacing.lg};
  background: ${({ theme }) => theme.colors.bgSurface};
  color: ${({ theme }) => theme.colors.textDialog};
  border: 1px solid ${({ theme }) => theme.colors.borderPanel};
  border-radius: ${({ theme }) => theme.radii.xl};
  overflow-wrap: anywhere;
  line-height: 1.45;

  > div:first-child {
    flex: 1 1 24rem;
    min-width: 0;
  }
  > div:last-child {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: inherit;
    min-width: 0;
  }
  h2,
  p {
    margin: 0;
    font-size: ${({ theme }) => theme.fontSizes.bodyLg};
  }
  a,
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: ${({ theme }) => theme.colors.textLink};
    min-height: ${({ theme }) => theme.sizes.btnLg};
    min-width: 0;
    max-width: 100%;
    text-align: center;
    font: inherit;
    white-space: normal;
  }
  a {
    font-weight: 650;
    text-decoration: underline;
  }
  button {
    background: ${({ theme }) => theme.colors.bgInput};
    color: inherit;
    cursor: pointer;
    border: 1px solid ${({ theme }) => theme.colors.borderForm};
    border-radius: ${({ theme }) => theme.radii.lg};
    padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
  }
`;

export default function ProgressReminder({ onDismiss }: { onDismiss: () => void }) {
  const [destination, setDestination] = React.useState<string | null>(null);
  const heading = React.useId();
  const request = React.useRef(0);

  React.useEffect(() => {
    let active = true;
    const check = () => {
      const current = ++request.current;
      void progressDestination(window.location.origin).then((result) => {
        if (active && current === request.current) setDestination(result);
      });
    };
    const storage = (event: StorageEvent) => {
      if (
        event.key === REMIND_AFTER ||
        event.key === VERIFIED_DESTINATION ||
        event.key === CAPTURED_AT
      )
        check();
    };
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) check();
    };
    check();
    window.addEventListener("pageshow", back);
    window.addEventListener("storage", storage);
    return () => {
      active = false;
      window.removeEventListener("pageshow", back);
      window.removeEventListener("storage", storage);
    };
  }, []);

  if (!destination) return null;
  return (
    <Notice aria-labelledby={heading}>
      <div>
        <h2 id={heading}>Copy your progress to {new URL(destination).hostname}</h2>
        <p>
          Your original stays here. Future changes won’t sync. You can also copy later from
          Settings.
        </p>
      </div>
      <div>
        <a href="/recover/">Review copy options</a>
        <button
          type="button"
          onClick={() => {
            request.current++;
            remindLater();
            setDestination(null);
            onDismiss();
          }}
        >
          Remind me in 30 days
        </button>
      </div>
    </Notice>
  );
}
