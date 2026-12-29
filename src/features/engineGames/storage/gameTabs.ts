/**
 * How tabs with a game talk to each other. A tab that sleeps doesn't answer, and neither does one
 * that still runs an older version of the app.
 */
const CHANNEL = "ballgame-games";

/** `wait` means that the game is being stored, `no` that it couldn't be and so stays there. */
type Answer = "wait" | "no";
type Message =
  | { kind: "give"; gameId: string }
  | { kind: "answer"; gameId: string; answer: Answer }
  /** This tab has it now, so that others who wait know whom to ask. */
  | { kind: "held"; gameId: string }
  | { kind: "opened"; gameId: string };

/** Stores the game and lets go of it. False when it couldn't be stored and so stays here. */
export type GiveAway = () => Promise<boolean>;

const held = new Map<string, () => Promise<GiveAway>>();
const answerListeners = new Set<(gameId: string, answer: Answer | "moved") => void>();
const openedListeners = new Set<() => void>();

let channel: BroadcastChannel | null | undefined;

const send = (message: Message): void => {
  try {
    listen()?.postMessage(message);
  } catch {
    // The page is going away.
  }
};

const handleMessage = ({ data }: MessageEvent<Message>): void => {
  const { kind, gameId } = data;
  if (kind === "answer") answerListeners.forEach((tell) => tell(gameId, data.answer));
  if (kind === "held") answerListeners.forEach((tell) => tell(gameId, "moved"));
  if (kind === "opened" && !held.has(gameId)) openedListeners.forEach((tell) => tell());
  const holder = kind === "give" && held.get(gameId);
  if (!holder) return;
  send({ kind: "answer", gameId, answer: "wait" });
  void holder()
    .then((giveAway) => giveAway())
    .catch(() => false)
    .then((isGiven) => {
      if (!isGiven) send({ kind: "answer", gameId, answer: "no" });
    });
};

function listen(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  channel?.addEventListener("message", handleMessage);
  return channel;
}

/** Answers for a game that this tab has. @returns What stops answering. */
export const answerFor = (gameId: string, holder: () => Promise<GiveAway>): (() => void) => {
  listen();
  held.set(gameId, holder);
  send({ kind: "held", gameId });
  return () => {
    if (held.get(gameId) === holder) held.delete(gameId);
  };
};

/**
 * Asks the tab that has this game to give it away, and again each time another tab gets it first.
 * `onAnswer` hears "moved" then, and how long to wait starts over.
 * @returns What stops listening.
 */
export const askForGame = (
  gameId: string,
  onAnswer: (answer: Answer | "moved") => void,
): (() => void) => {
  const ask = () => send({ kind: "give", gameId });
  const handleAnswer = (id: string, answer: Answer | "moved") => {
    if (id !== gameId) return;
    onAnswer(answer);
    if (answer === "moved") ask();
  };
  answerListeners.add(handleAnswer);
  ask();
  return () => void answerListeners.delete(handleAnswer);
};

export const tellGameOpened = (gameId: string): void => send({ kind: "opened", gameId });

/** Calls back when another tab opens a game that isn't the one here. */
export const onOtherGameOpened = (listener: () => void): (() => void) => {
  listen();
  openedListeners.add(listener);
  return () => void openedListeners.delete(listener);
};
