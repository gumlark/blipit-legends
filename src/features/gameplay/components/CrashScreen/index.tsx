import * as React from "react";

import { PageContainer } from "@gumlark/blipit-components/game/PageLayout/styles";

import CrashReport from "./CrashReport";
import { ActionButton, Actions, Heading, Main, Result, Section, Text, Title } from "./styles";

interface Props {
  /** The words of the error, without any names. */
  error: string;
  report: string;
  /** The Contact page has the report too, after a reload. */
  isKept: boolean;
  /** A part of the game could not be downloaded, mostly because there is a newer version. */
  isChunkLoad: boolean;
  issueUrl: string;
  emailUrl: string;
  contactEmail: string;
  onReload: () => void;
  onHome: () => void;
  /** Says whether it could be done. */
  onDownloadAgain: () => Promise<boolean>;
}

const MESSAGES = {
  "": "",
  busy: "One moment…",
  failed: "The game can't be reached right now. Connect to the internet, then try again.",
};

/** Takes the place of the whole app after an error in it. */
const CrashScreen: React.FunctionComponent<Props> = ({
  error,
  report,
  isKept,
  isChunkLoad,
  issueUrl,
  emailUrl,
  contactEmail,
  onReload,
  onHome,
  onDownloadAgain,
}) => {
  const [status, setStatus] = React.useState<"" | "busy" | "failed">("");
  const title = React.useRef<HTMLHeadingElement>(null);
  // What had the focus is gone, and so is what a screen reader was reading.
  React.useEffect(() => title.current?.focus(), []);

  const handleDownload = async () => {
    if (status === "busy") return;
    setStatus("busy");
    if (!(await onDownloadAgain())) setStatus("failed");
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
          <ActionButton type="button" $variant="primary" onClick={onReload}>
            Reload
          </ActionButton>
          <ActionButton type="button" $variant="secondary" onClick={onHome}>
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
            or by email to <a href={emailUrl}>{contactEmail}</a>.
            {isKept && " After a reload, you still find it on the Contact page."}
          </Text>
          <CrashReport report={report} />
        </Section>
        <Section>
          <Heading>If it keeps happening</Heading>
          <Text>
            Download the game again. Your teams, saves and stats stay. 3D and voices you saved for
            offline have to be downloaded again too.
          </Text>
          <ActionButton type="button" $variant="secondary" onClick={() => void handleDownload()}>
            Download the game again
          </ActionButton>
          <Result role="status">{MESSAGES[status]}</Result>
        </Section>
        <Text>Error: {error}</Text>
      </Main>
    </PageContainer>
  );
};

export default CrashScreen;
