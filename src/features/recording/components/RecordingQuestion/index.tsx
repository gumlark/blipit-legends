import * as React from "react";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { answerQuestion, canAsk, currentAnswer, onAnswer } from "@feat/recording/recording";

import { Answer, Answers, ChangeButton, Question, Words } from "./styles";

/** Anonymous visit counts and screen recording have separate controls. */
const RecordingQuestion: React.FunctionComponent = () => {
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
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

  if (!canAsk()) return null;

  const choose = (chosen: "yes" | "no" | "off") => {
    touched.current = true;
    answerQuestion(chosen);
    setChanging(false);
  };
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
        <Words>
          <h2 id="recording-question" ref={title} tabIndex={-1}>
            May we record how you use BlipIt?
          </h2>
          <p>
            We count return visits using dates saved on this device. Screen recording is optional.
            It helps us find problems. Names, what you type and the 3D picture stay hidden.{" "}
            <a href="/help/saves/#privacy">What we collect</a>
          </p>
          <p>Under 16? Choose Don’t count me.</p>
        </Words>
        <Answers>
          <Answer onClick={() => choose("no")}>
            {answer === "off" ? "Count visits only" : "No thanks"}
          </Answer>
          <Answer onClick={() => choose("yes")}>
            {answer === "off" ? "Count and record" : "Allow recording"}
          </Answer>
          <Answer onClick={() => choose("off")}>Don’t count me</Answer>
        </Answers>
      </Question>
    </>
  );
};

export default RecordingQuestion;
