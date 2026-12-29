import * as React from "react";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { closePrivacy, onPrivacy, openPrivacy, privacyIsOpen } from "@feat/recording/privacyWindow";
import {
  answerQuestion,
  browserSaysNo,
  canAsk,
  currentAnswer,
  onAnswer,
} from "@feat/recording/recording";

import { Actions, Footer, LinkButton, Links, OpenButton, Text, Window } from "./styles";

const POLICY = "https://gumlark.com/privacy";
export const PRIVACY_LINK_ID = "privacy-link";

/** The word at the bottom of the home screen. */
export const PrivacyLink: React.FunctionComponent = () => (
  <OpenButton
    type="button"
    id={PRIVACY_LINK_ID}
    aria-haspopup="dialog"
    onClick={openPrivacy}
    {...SHOWN_IN_RECORDINGS}
  >
    Privacy
  </OpenButton>
);

const FullPolicy: React.FunctionComponent = () => (
  <a href={POLICY} target="_blank" rel="noopener noreferrer">
    Full privacy policy
  </a>
);

/** Nothing is sent from here, so there is nothing to choose either. */
const NotCounted: React.FunctionComponent = () => (
  <>
    <Text>
      {browserSaysNo()
        ? "Your browser asks sites not to track you, so we don\u2019t count or record you on this site."
        : "This isn\u2019t the live game. Nobody is recorded here, and visits don\u2019t count as players\u2019."}
    </Text>
    <Links>
      <FullPolicy />
    </Links>
  </>
);

const CountingIsOff: React.FunctionComponent = () => (
  <>
    <Text>We don&rsquo;t count or record you on this site.</Text>
    <Links>
      <FullPolicy />
      <LinkButton type="button" onClick={() => answerQuestion("no")}>
        Count me again
      </LinkButton>
    </Links>
  </>
);

const Choice: React.FunctionComponent = () => {
  const answer = currentAnswer();
  return (
    <>
      {answer && (
        <Text>
          <strong>
            {answer === "yes"
              ? "You said OK to recording."
              : "We count your visits, but don\u2019t record you."}
          </strong>
        </Text>
      )}
      <Text>Under 16? Please choose Don&rsquo;t count me.</Text>
      <Text>
        If you say OK, we record your taps, clicks and scrolling in the game, to see what works.
        Names and what you type stay hidden. You can change your answer here at any time.
      </Text>
      <Text>
        Either way, we use PostHog and Vercel to count the pages you open, the games, leagues and
        teams you start or save, the settings you choose, how long you play, how smoothly the game
        and 3D run, errors, and buttons that don&rsquo;t respond. We note your country, browser,
        system and kind of device. We work out the country from your IP address, and don&rsquo;t
        keep the address with our counts.
      </Text>
      <Text>
        This device keeps the dates of your visits. We only send whether you&rsquo;ve been here
        before, the week of your first visit, and whether this visit is the first of a day or week.
      </Text>
    </>
  );
};

/** Always in view, also on a small screen where the text above scrolls. */
const Answers: React.FunctionComponent = () => {
  const choose = (chosen: "yes" | "no") => {
    answerQuestion(chosen);
    closePrivacy();
  };
  return (
    <Footer {...SHOWN_IN_RECORDINGS}>
      <Links>
        <FullPolicy />
        <LinkButton type="button" onClick={() => answerQuestion("off")}>
          Don&rsquo;t count me
        </LinkButton>
      </Links>
      <Actions>
        <button type="button" onClick={() => choose("no")}>
          No thanks
        </button>
        <button type="button" onClick={() => choose("yes")}>
          OK
        </button>
      </Actions>
    </Footer>
  );
};

/** What is counted and recorded, and the player's say in it (`docs/analytics.md`). */
const PrivacyWindow: React.FunctionComponent = () => {
  const open = React.useSyncExternalStore(onPrivacy, privacyIsOpen);
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
  const body = React.useRef<HTMLDivElement>(null);
  const wasOff = React.useRef(answer === "off");

  // The link that was pressed is gone, so whoever uses a keyboard goes on from the new text.
  React.useEffect(() => {
    if (open && wasOff.current !== (answer === "off")) body.current?.focus();
    wasOff.current = answer === "off";
  }, [open, answer]);

  // The question can be gone with the button that opened the window. Then focus goes to the link.
  const wasOpen = React.useRef(open);
  React.useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body)
      document.getElementById(PRIVACY_LINK_ID)?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  if (!open) return null;
  const asks = canAsk() && answer !== "off";
  const notCounted = answer === "off" || browserSaysNo();
  const title = notCounted ? "You\u2019re not being counted" : "Privacy";
  return (
    <Window
      open
      title={asks ? "Can we record your visit?" : title}
      onClose={closePrivacy}
      footer={asks ? <Answers /> : undefined}
    >
      <div ref={body} tabIndex={-1} data-testid="privacy-window" {...SHOWN_IN_RECORDINGS}>
        {asks ? <Choice /> : canAsk() ? <CountingIsOff /> : <NotCounted />}
      </div>
    </Window>
  );
};

export default PrivacyWindow;
