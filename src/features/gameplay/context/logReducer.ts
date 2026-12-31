export type LogAction =
  | { type: "log"; payload: string; preprocessor?: (text: string) => string }
  | { type: "reset" };

export const logReducer = (
  state: { announcements: string[] },
  action: LogAction,
): { announcements: string[] } => {
  switch (action.type) {
    case "log": {
      const message = action.payload;
      // The booth owns narration. Log entries can arrive before the booth mounts or switches views.
      return { ...state, announcements: [message, ...state.announcements] };
    }
    case "reset":
      return { announcements: [] };
    default: {
      const _exhaustive: never = action;
      throw new Error(`No such reducer type as ${(_exhaustive as { type: string }).type}`);
    }
  }
};
