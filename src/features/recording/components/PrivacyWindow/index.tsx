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

import { Actions, LinkButton, Links, OpenButton, Text, Window } from "./styles";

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
        : "Nobody is recorded here, and this visit isn\u2019t counted as a player\u2019s."}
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
      <Text>
        If you say OK, we record your taps, clicks and scrolling in the game, to see what works.
        Names and what you type stay hidden. You can change your answer here at any time. Under 16?
        Please choose Don&rsquo;t count me.
      </Text>
      <Text>
        Either way, we count visits, clicks and errors with PostHog and Vercel, and note your
        country, browser, system and kind of device. We work out the country from your IP address,
        and don&rsquo;t keep the address with our counts. The dates of your visits stay on this
        device, so that we can count who comes back.
      </Text>
      {answer && (
        <Text>
          <strong>
            {answer === "yes"
              ? "You said OK to recording."
              : "You said No thanks, so we don\u2019t record you."}
          </strong>
        </Text>
      )}
      <Links>
        <FullPolicy />
        <LinkButton type="button" onClick={() => answerQuestion("off")}>
          Don&rsquo;t count me
        </LinkButton>
      </Links>
    </>
  );
};

const Answers: React.FunctionComponent = () => {
  const choose = (chosen: "yes" | "no") => {
    answerQuestion(chosen);
    closePrivacy();
  };
  return (
    <Actions {...SHOWN_IN_RECORDINGS}>
      <button type="button" onClick={() => choose("no")}>
        No thanks
      </button>
      <button type="button" onClick={() => choose("yes")}>
        OK
      </button>
    </Actions>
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

  if (!open) return null;
  const asks = canAsk() && answer !== "off";
  return (
    <Window
      open
      title={asks ? "Can we record your visit?" : "You\u2019re not being counted"}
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
