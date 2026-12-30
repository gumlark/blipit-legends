import * as React from "react";

import { useLocalStorage } from "usehooks-ts";

import { DECISION_TIMEOUT_SEC } from "./constants";

/** Zero waits for as long as it takes. */
export const NO_LIMIT = 0;

export const ANSWER_TIMES: readonly { seconds: number; label: string }[] = [
  { seconds: DECISION_TIMEOUT_SEC, label: `${DECISION_TIMEOUT_SEC} seconds` },
  { seconds: 30, label: "30 seconds" },
  { seconds: NO_LIMIT, label: "No limit" },
];

/** How long a manager question waits before the game goes on without an answer, on this device. */
export const useAnswerTime = (): [number, (seconds: number) => void] => {
  const [stored, setSeconds] = useLocalStorage("decisionSeconds", DECISION_TIMEOUT_SEC);
  const isKnown = ANSWER_TIMES.some(({ seconds }) => seconds === stored);
  return [isKnown ? stored : DECISION_TIMEOUT_SEC, setSeconds];
};

let choosing = false;
const listeners = new Set<() => void>();

/** Decision Tuning says when it is open, since that is where to get more time for a question. */
export const setChoosingTime = (open: boolean): void => {
  choosing = open;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useChoosingTime = (): boolean => React.useSyncExternalStore(subscribe, () => choosing);
