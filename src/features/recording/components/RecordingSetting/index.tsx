import * as React from "react";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import {
  answerQuestion,
  canAsk,
  currentAnswer,
  offlineCounts,
  onAnswer,
  setOfflineCounts,
} from "@feat/recording/recording";

import { POLICY } from "../policy";
import { Choice, Note, Setting } from "./styles";

/** Where players change their answer to RecordingQuestion. */
const RecordingSetting: React.FunctionComponent = () => {
  const answer = React.useSyncExternalStore(onAnswer, currentAnswer);
  const offline = React.useSyncExternalStore(onAnswer, offlineCounts);
  const description = React.useId();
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
      {answer === "yes" && window.blipitReport?.setOfflineCounts && (
        <>
          <Choice>
            <input
              type="checkbox"
              checked={offline}
              aria-describedby={description}
              onChange={(event) => setOfflineCounts(event.target.checked)}
            />
            Count offline play
          </Choice>
          <Note id={description}>
            Starts on for OKs from December 31, 2026 (UTC). Each Legends address can store up to 100
            events (32 KiB) for up to a day and send them with your browser ID when you reconnect.
            No recordings or saves. Turn this off to discard unsent counts. Offline play works
            either way.
          </Note>
        </>
      )}
    </Setting>
  );
};

export default RecordingSetting;
