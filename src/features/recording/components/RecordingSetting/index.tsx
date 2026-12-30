import * as React from "react";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { answerQuestion, canAsk, currentAnswer, onAnswer } from "@feat/recording/recording";

import { POLICY } from "../policy";
import { Choice, Note, Setting } from "./styles";

/** Where players change their answer to RecordingQuestion. */
const RecordingSetting: React.FunctionComponent = () => {
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
  if (!canAsk()) return null;
  return (
    <Setting role="group" aria-label="Recording and counting" {...SHOWN_IN_RECORDINGS}>
      <Choice>
        <input
          type="checkbox"
          checked={answer === "yes"}
          onChange={(event) => answerQuestion(event.target.checked ? "yes" : "no")}
        />
        Record my visits
      </Choice>
      <Choice>
        <input
          type="checkbox"
          checked={answer === "off"}
          onChange={(event) => answerQuestion(event.target.checked ? "off" : "no")}
        />
        Don’t count me
      </Choice>
      <Note>
        Records your taps, clicks and scrolling in all BlipIt sports games, and a cookie tells us
        when you come back and which BlipIt sports games you play. Under 16? Please leave recording
        off.{" "}
        <a href={POLICY} target="_blank" rel="noopener noreferrer">
          Full privacy policy
        </a>
      </Note>
    </Setting>
  );
};

export default RecordingSetting;
