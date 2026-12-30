import * as React from "react";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { answerQuestion, canAsk, currentAnswer, onAnswer } from "@feat/recording/recording";
import Icon from "@shared/components/Icon";

import { Answer, Answers, ChangeButton, CloseButton, Links, Question, Words } from "./styles";

/** The words are Verticopolis's, but for what BlipIt doesn't do: use cookies and note the language. */
const POLICY = "https://gumlark.com/privacy";

/** Anonymous visit counts and screen recording have separate controls. */
const RecordingQuestion: React.FunctionComponent = () => {
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
  // Followed too: on a new address it can only be asked once the old one has answered.
  const askable = React.useSyncExternalStore(onAnswer, canAsk);
  const [changing, setChanging] = React.useState(false);
  const [height, setHeight] = React.useState(0);
  const title = React.useRef<HTMLHeadingElement>(null);
  const change = React.useRef<HTMLButtonElement>(null);
  const touched = React.useRef(false);
  const asking = changing || answer === undefined;

  // The button that was pressed is gone, so whoever uses a keyboard goes on from what replaced it.
  React.useEffect(() => {
    if (touched.current) (asking ? title : change).current?.focus();
  }, [asking]);

  // The question lies over the page. Room below the menu lets all of it scroll into view.
  const measure = React.useCallback((question: HTMLElement | null) => {
    if (!question) return;
    const observer = new ResizeObserver(() => setHeight(question.offsetHeight));
    observer.observe(question);
    return () => observer.disconnect();
  }, []);

  if (!askable) return null;

  const choose = (chosen: "yes" | "no" | "off") => {
    touched.current = true;
    answerQuestion(chosen);
    setChanging(false);
  };
  // Closing is never a yes. The first time it counts as "No thanks", later nothing changes.
  const close = () => choose(answer ?? "no");
  const askAgain = () => {
    touched.current = true;
    setChanging(true);
  };

  if (!asking)
    return (
      <ChangeButton ref={change} onClick={askAgain} {...SHOWN_IN_RECORDINGS}>
        {answer === "off"
          ? "Counting and recording are off"
          : answer === "yes"
            ? "Screen recording is on"
            : "Screen recording is off"}
        . Change
      </ChangeButton>
    );
  return (
    <>
      <div style={{ height }} />
      <Question
        ref={measure}
        role="region"
        aria-labelledby="recording-question"
        data-testid="recording-question"
        {...SHOWN_IN_RECORDINGS}
      >
        <CloseButton type="button" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </CloseButton>
        <Words>
          <h2 id="recording-question" ref={title} tabIndex={-1}>
            Can we record your visit?
          </h2>
          <p>
            If you say OK, we record your taps, clicks and scrolling in the game, to see what works.
            Names and what you type stay hidden. You can change your answer here at any time. Under
            16? Please choose No thanks.
          </p>
          <p>
            Either way, we count visits, clicks and errors with PostHog, and note your country,
            browser, system and kind of device. We work out the country from your IP address, and
            don’t keep the address with our counts.
          </p>
          {answer === "off" && <p>Counting is off now. Either answer turns it on again.</p>}
        </Words>
        <Answers>
          <Links>
            <a href={POLICY} target="_blank" rel="noopener noreferrer">
              Full privacy policy
            </a>
            {answer !== "off" && (
              <button type="button" onClick={() => choose("off")}>
                Don’t count me
              </button>
            )}
          </Links>
          <Answer type="button" onClick={() => choose("no")}>
            No thanks
          </Answer>
          <Answer type="button" onClick={() => choose("yes")}>
            OK
          </Answer>
        </Answers>
      </Question>
    </>
  );
};

export default RecordingQuestion;
