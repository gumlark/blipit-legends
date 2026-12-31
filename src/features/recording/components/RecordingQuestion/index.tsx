import * as React from "react";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { answerQuestion, canAsk, currentAnswer, onAnswer } from "@feat/recording/recording";
import Icon from "@shared/components/Icon";

import { POLICY } from "../policy";
import { Answer, Answers, CloseButton, Links, Question, Words } from "./styles";

/**
 * Short at first sight. What is counted either way opens under the words, on request.
 * Asks once, on the home screen. The answer can be changed in Settings (RecordingSetting).
 * Nothing takes the focus after an answer, or the page would jump to wherever that is.
 */
const RecordingQuestion: React.FunctionComponent = () => {
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
  const [height, setHeight] = React.useState(0);
  const [more, setMore] = React.useState(false);

  // The question lies over the page. Room below the menu lets all of it scroll into view.
  const measure = React.useCallback((question: HTMLElement | null) => {
    if (!question) return;
    const observer = new ResizeObserver(() => setHeight(question.offsetHeight));
    observer.observe(question);
    return () => observer.disconnect();
  }, []);

  if (!canAsk() || answer !== undefined) return null;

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
        {/* Closing is never a yes. */}
        <CloseButton type="button" aria-label="Close" onClick={() => answerQuestion("no")}>
          <Icon name="close" />
        </CloseButton>
        <Words>
          <h2 id="recording-question">Can we record your visit?</h2>
          <p>
            If you say OK, we record your taps, clicks and scrolling in our BlipIt sports games to
            see what works. A cookie remembers you and which of those games you play. Names and what
            you type stay hidden. Under 16? Choose No thanks. Change this any time in Settings.
            Either way, we count visits and errors.
          </p>
          <p id="recording-counts" hidden={!more}>
            Either way, we count visits, clicks and errors with PostHog, and note your country,
            browser, system and kind of device. We work out the country from your IP address, and
            don’t keep the address with our counts.
          </p>
        </Words>
        <Answers>
          <Links>
            <a href={POLICY} target="_blank" rel="noopener noreferrer">
              Full privacy policy
            </a>
            <button
              type="button"
              aria-expanded={more}
              aria-controls="recording-counts"
              onClick={() => setMore(!more)}
            >
              What we count
            </button>
            <button type="button" onClick={() => answerQuestion("off")}>
              Don’t count me
            </button>
          </Links>
          <Answer type="button" onClick={() => answerQuestion("no")}>
            No thanks
          </Answer>
          <Answer type="button" onClick={() => answerQuestion("yes")}>
            OK
          </Answer>
        </Answers>
      </Question>
    </>
  );
};

export default RecordingQuestion;
