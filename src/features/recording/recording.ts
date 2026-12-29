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

/** Starts or stops recording, whichever the answer now calls for. */
const follow = (): void => {
  const reporter = reporterToAsk();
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

/** The browser asks every site not to track. Nothing is reported then, and nobody is asked. */
export const browserSaysNo = (): boolean => {
  const { globalPrivacyControl, doNotTrack } = navigator as Navigator & {
    globalPrivacyControl?: boolean;
  };
  return globalPrivacyControl === true || doNotTrack === "1";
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
    const before = currentAnswer();
    reporterToAsk()?.readAnswer();
    if (currentAnswer() !== before) follow();
  };
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === "blipit:recordingAnswer" || event.key === "blipit:countingOff")
      lookAgain();
  });
  window.addEventListener("online", follow);
  window.addEventListener("offline", follow);
  // A page that comes back as it was left has missed those messages.
  window.addEventListener("pageshow", (event) => event.persisted && lookAgain());
  follow();
};
