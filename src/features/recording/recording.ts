import type { Reporter } from "@shared/utils/analytics";

import { QUESTION_IS_ON } from "./switch";

type Answer = NonNullable<Reporter["answer"]>;

/** There is nobody to ask outside the live site, or when the browser asks not to be tracked. */
const reporterToAsk = (): Reporter | undefined => {
  const reporter = window.blipitReport;
  const isLive = !reporter?.environment || reporter.environment === "production";
  return QUESTION_IS_ON && isLive && !reporter?.isTest ? reporter : undefined;
};

let wanted = false;
let recorderAsked = false;
const listeners = new Set<() => void>();
/** The answer last acted on. The reporter can take up a No thanks by itself, between two looks. */
let followed: Answer | undefined;

/** Starts or stops recording, whichever the answer now calls for. */
const follow = (): void => {
  const reporter = reporterToAsk();
  followed = reporter?.answer;
  wanted = reporter?.answer === "yes" && reporter.canSend?.() !== false;
  if (reporter && (wanted || recorderAsked)) {
    recorderAsked = true;
    void import("./recorder")
      .then(({ startRecorder, stopRecorder }) =>
        wanted ? startRecorder(reporter) : stopRecorder(),
      )
      .catch(() => undefined); // Blocked or offline: the game goes on without.
  }
  for (const listener of listeners) listener();
};

export const canAsk = (): boolean => reporterToAsk() !== undefined;
export const currentAnswer = (): Answer | undefined => reporterToAsk()?.answer;

export const onAnswer = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const answerQuestion = (answer: Answer): void => {
  if (currentAnswer() === answer) return;
  reporterToAsk()?.setAnswer(answer);
  follow();
};

/** Records a player who said yes before, and follows an answer given in another tab. */
export const startRecordingIfAllowed = (): void => {
  const lookAgain = () => {
    reporterToAsk()?.readAnswer();
    if (currentAnswer() !== followed) follow();
  };
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === "blipit:recordingAnswer" || event.key === "blipit:countingOff")
      lookAgain();
  });
  window.addEventListener("online", follow);
  window.addEventListener("offline", follow);
  // Another BlipIt game, on its own address, may have changed the answer meanwhile.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") lookAgain();
  });
  // Two windows side by side are both in view.
  window.addEventListener("focus", lookAgain);
  // A page that comes back as it was left has missed those messages.
  window.addEventListener("pageshow", (event) => event.persisted && lookAgain());
  follow();
};
