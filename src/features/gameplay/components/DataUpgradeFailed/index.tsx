import * as React from "react";
import { flushSync } from "react-dom";

import { PageContainer } from "@gumlark/blipit-components/game/PageLayout/styles";
import { appLog } from "@shared/utils/logger";

import { isEraseUnfinished } from "@storage/eraseMark";
import { eraseProgress } from "@storage/eraseProgress";
import { ProgressInUse } from "@storage/progressProfile";

import { ActionButton, Actions, Details, Text, Title } from "./styles";

interface Props {
  error: unknown;
  /** Reloads into a newer version that is ready. Comes to an end only when that didn't work. */
  onUpdate: () => Promise<void>;
}

type Notice =
  | "still-failing"
  | "erase-unavailable"
  | "in-use"
  | "erase-not-started"
  | "erase-failed";

const NOTICES: Record<Notice, string> = {
  "still-failing": "It still can't be opened. Your data hasn't changed.",
  "in-use": "Close other tabs and windows with Legends open, then try erasing again.",
  "erase-unavailable":
    "This browser can't check every copy of your data. Update your browser and try again.",
  "erase-not-started": "Erasing could not start, so nothing was deleted. Try again.",
  "erase-failed":
    "Not everything could be erased. Some data may already be gone. Close other tabs and windows with the game open, then try erasing again.",
};

const RETRIED_KEY = "ballgame:dataUpgradeRetried";

const reload = () => window.location.reload();

/** Whether this page is here again after "Try again". */
const wasRetried = (): boolean => {
  try {
    return sessionStorage.getItem(RETRIED_KEY) !== null;
  } catch {
    return false;
  }
};

const rememberRetry = () => {
  try {
    sessionStorage.setItem(RETRIED_KEY, "1");
  } catch {
    // Only the message after the reload is lost.
  }
};

/** The error's short code, such as DM4, for a bug report. */
const describeError = (error: unknown): string => {
  const { code } = (error ?? {}) as { code?: unknown };
  return typeof code === "string" ? code : "unknown";
};

/**
 * Takes the place of the app when the data on this device can't be upgraded. The other pages
 * must not show then: they would look empty, as if everything had been lost.
 */
const DataUpgradeFailed: React.FunctionComponent<Props> = ({ error, onUpdate }) => {
  const [busy, setBusy] = React.useState(false);
  const [confirmingErase, setConfirmingErase] = React.useState(false);
  // Once anything may have been deleted, also before a reload, "Your data is safe" is untrue.
  const [eraseBegan, setEraseBegan] = React.useState(isEraseUnfinished);
  const [notice, setNotice] = React.useState<Notice | null>(() => {
    if (eraseBegan) return "erase-failed";
    return wasRetried() ? "still-failing" : null;
  });
  const eraseButtonRef = React.useRef<HTMLButtonElement>(null);
  const code = describeError(error);

  const handleRetry = async () => {
    setBusy(true);
    rememberRetry();
    // A plain reload would keep running this version while a newer one is waiting.
    const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    if (!registration?.waiting) return reload();
    await onUpdate();
    setNotice("still-failing");
    setBusy(false);
  };

  const handleKeep = () => {
    flushSync(() => setConfirmingErase(false));
    eraseButtonRef.current?.focus();
  };

  const handleErase = async () => {
    setBusy(true);
    try {
      if (!(await eraseProgress(eraseBegan))) {
        setNotice("erase-unavailable");
        setBusy(false);
        handleKeep();
        return;
      }
      // The page that was open may be about something that no longer exists.
      window.location.assign("/");
    } catch (err: unknown) {
      const began = isEraseUnfinished();
      if (eraseBegan && !began) {
        // Another tab has finished it. This page knows nothing about what is there now.
        window.location.assign("/");
        return;
      }
      setEraseBegan(began);
      if (err instanceof ProgressInUse) setNotice("in-use");
      else {
        appLog.error("[DataUpgradeFailed] could not erase the data:", err);
        setNotice(began ? "erase-failed" : "erase-not-started");
      }
      setBusy(false);
      handleKeep();
    }
  };

  return (
    <PageContainer data-testid="data-upgrade-failed">
      <main>
        <Title>
          {eraseBegan ? "Some data may remain" : "Your data is safe, but it can't be opened yet"}
        </Title>
        {!eraseBegan && (
          <>
            <Text>
              This version of the game can&apos;t open your saved data. Nothing was deleted. Try
              again or come back in a few days. An update may fix this.
            </Text>
            <Actions>
              <ActionButton
                type="button"
                $variant="primary"
                onClick={() => void handleRetry()}
                disabled={busy}
              >
                Try again
              </ActionButton>
            </Actions>
          </>
        )}
        <Text role="status">{notice && NOTICES[notice]}</Text>
        {confirmingErase ? (
          <>
            <Text role="alert">
              This permanently deletes all Legends profiles on this site in this browser, including
              teams, saves, seasons, stats, unfinished games, practice progress, game settings and
              drafts in this tab. Close other Legends tabs first. This can&apos;t be undone.
            </Text>
            <Actions>
              <ActionButton
                type="button"
                $variant="secondary"
                onClick={handleKeep}
                disabled={busy}
                autoFocus
              >
                {eraseBegan ? "Keep remaining data" : "Keep my data"}
              </ActionButton>
              <ActionButton
                type="button"
                $variant="danger"
                onClick={() => void handleErase()}
                disabled={busy}
                data-testid="confirm-erase-data"
              >
                Erase everything
              </ActionButton>
            </Actions>
          </>
        ) : (
          <Actions>
            <ActionButton
              ref={eraseButtonRef}
              type="button"
              $variant="danger"
              onClick={() => setConfirmingErase(true)}
              disabled={busy}
              data-testid="erase-data"
            >
              {eraseBegan ? "Try erasing again…" : "Erase my data and start over…"}
            </ActionButton>
          </Actions>
        )}
        <Details>
          Problem code: {code}.{" "}
          <a href={`/contact?source=data-upgrade&code=${code}`}>Report this problem</a>
        </Details>
      </main>
    </PageContainer>
  );
};

export default DataUpgradeFailed;
