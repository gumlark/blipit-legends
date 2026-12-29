import * as React from "react";

import { PRIVACY_LINK_ID } from "@feat/recording/components/PrivacyWindow";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { openPrivacy } from "@feat/recording/privacyWindow";
import { answerQuestion, canAsk, currentAnswer, onAnswer } from "@feat/recording/recording";

import { Answer, Answers, PrivacyButton, Question, Words } from "./styles";

/**
 * Asked once. Anonymous visit counts and screen recording have separate controls, and the Privacy
 * window changes the answer later.
 */
const RecordingQuestion: React.FunctionComponent = () => {
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
  const [height, setHeight] = React.useState(0);

  // The question lies over the page. Room below the menu lets all of it scroll into view.
  const measure = React.useCallback((question: HTMLElement | null) => {
    if (!question) return;
    const observer = new ResizeObserver(() => setHeight(question.offsetHeight));
    observer.observe(question);
    return () => observer.disconnect();
  }, []);

  if (!canAsk() || answer !== undefined) return null;

  const choose = (chosen: "yes" | "no" | "off") => {
    answerQuestion(chosen);
    // The button that was pressed is gone, so whoever uses a keyboard goes on from the place
    // where the answer can be changed.
    document.getElementById(PRIVACY_LINK_ID)?.focus({ preventScroll: true });
  };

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
        <Words>
          <h2 id="recording-question">May we record how you use BlipIt?</h2>
          <p>
            We count return visits using dates saved on this device. Screen recording is optional.
            It helps us find problems. Names, what you type and the 3D picture stay hidden.{" "}
            <PrivacyButton type="button" onClick={openPrivacy}>
              Privacy
            </PrivacyButton>
          </p>
          <p>Under 16? Choose Don’t count me.</p>
        </Words>
        <Answers>
          <Answer onClick={() => choose("no")}>No thanks</Answer>
          <Answer onClick={() => choose("yes")}>Allow recording</Answer>
          <Answer onClick={() => choose("off")}>Don’t count me</Answer>
        </Answers>
      </Question>
    </>
  );
};

export default RecordingQuestion;
