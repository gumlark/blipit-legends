import * as React from "react";

import { PageContainer } from "@gumlark/blipit-components/game/PageLayout/styles";
import ConfirmWindow from "@shared/components/ConfirmWindow";

import CrashReport from "./CrashReport";
import {
  ActionButton,
  Actions,
  Heading,
  LastButton,
  Main,
  Result,
  Section,
  Text,
  Title,
} from "./styles";

interface Props {
  /** The words of the error, without any names. */
  error: string;
  report: string;
  /** A part of the game could not be downloaded, mostly because there is a newer version. */
  isChunkLoad: boolean;
  issueUrl: string;
  emailUrl: string;
  contactEmail: string;
  onReload: () => void;
  onHome: () => void;
  onDownloadAgain: () => void;
  /** Rejects when not everything could be erased. */
  onErase: () => Promise<void>;
}

/** Takes the place of the whole app after an error in it. */
const CrashScreen: React.FunctionComponent<Props> = ({
  error,
  report,
  isChunkLoad,
  issueUrl,
  emailUrl,
  contactEmail,
  onReload,
  onHome,
  onDownloadAgain,
  onErase,
}) => {
  const [isAsking, setIsAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const title = React.useRef<HTMLHeadingElement>(null);
  // What had the focus is gone, and so is what a screen reader was reading.
  React.useEffect(() => title.current?.focus(), []);

  const handleErase = async () => {
    setIsAsking(false);
    setBusy(true);
    setFailed(false);
    try {
      await onErase();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <PageContainer data-testid="crash-screen">
      <Main>
        <Title ref={title} tabIndex={-1}>
          Something went wrong
        </Title>
        <Text>
          {isChunkLoad
            ? "A part of the game didn't load. This usually happens after an update, and reloading should fix it."
            : "The game ran into an error and had to stop. This didn't delete any teams, saves or stats. Reloading usually gets you going again."}
        </Text>
        <Actions>
          <ActionButton type="button" $variant="primary" onClick={onReload} disabled={busy}>
            Reload
          </ActionButton>
          <ActionButton type="button" $variant="secondary" onClick={onHome} disabled={busy}>
            Go to the home page
          </ActionButton>
        </Actions>
        <Section>
          <Heading>Help us fix it</Heading>
          <Text>
            Copy the crash report and send it to us{" "}
            <a href={issueUrl} target="_blank" rel="noopener noreferrer">
              on GitHub
            </a>{" "}
            or by email to <a href={emailUrl}>{contactEmail}</a>. After a reload, you still find it
            on the Contact page.
          </Text>
          <CrashReport report={report} />
        </Section>
        <Section>
          <Heading>If it keeps happening</Heading>
          <Text>
            Download the game again. Your teams, saves and stats stay. 3D and voices you saved for
            offline have to be downloaded again too.
          </Text>
          <ActionButton
            type="button"
            $variant="secondary"
            onClick={onDownloadAgain}
            disabled={busy}
          >
            Download the game again
          </ActionButton>
          <br />
          <LastButton
            type="button"
            $variant="danger"
            onClick={() => setIsAsking(true)}
            disabled={busy}
          >
            Erase my data and start over…
          </LastButton>
          <Result role="alert">
            {failed &&
              "Not everything could be erased. Close other tabs with the game open and try again."}
          </Result>
        </Section>
        <Text>Error: {error}</Text>
      </Main>
      {isAsking && (
        <ConfirmWindow
          title="Erase everything?"
          goAhead="Erase everything"
          wayOut="Keep my data"
          onClose={() => setIsAsking(false)}
          onGoAhead={() => void handleErase()}
        >
          This permanently deletes every team, save, season and stat on this device. It can’t be
          undone.
        </ConfirmWindow>
      )}
    </PageContainer>
  );
};

export default CrashScreen;
