// Deliberately independent of React, storage, URLs and any analytics SDK.
const choice =
  (...values) =>
  (value) =>
    values.includes(value);
const count = (max) => (value) => Number.isSafeInteger(value) && value > 0 && value <= max;
const yesNo = choice("yes", "no");
const game = {
  manager: choice("on", "off"),
  view: choice("classic", "broadcast", "radio"),
  engine: choice("new", "classic"),
};
const season = { teams: count(256), games: count(1000) };
const common = {
  screen_viewed: {
    screen: choice(
      "home",
      "help",
      "leagues",
      "teams",
      "stats",
      "saves",
      "game",
      "settings",
      "exhibition",
      "credits",
      "contact",
      "editor",
      "other",
    ),
  },
  link_clicked: { link: choice("legends", "dynasty", "gumlark") },
};
const sport = {
  ...common,
  game_started: game,
  game_finished: { ...game, continued: yesNo },
  league_started: { ...season, managed: yesNo, how: choice("generated", "picked", "next") },
  league_finished: season,
  team_saved: { how: choice("new", "edit", "import") },
};

/** A host can keep its own sport-specific events separate from the common contract. */
export function isSharedEvent(name) {
  return typeof name === "string" && Object.hasOwn(sport, name);
}

// Never forward an input object. In particular, never accept a caller's toJSON,
// inherited fields, accessors or arbitrary strings that happen to look like codes.
function fieldsFor(schema, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const keys = Object.keys(schema);
  if (Reflect.ownKeys(input).length !== keys.length) return;
  const fields = {};
  for (const key of keys) {
    const value = Object.getOwnPropertyDescriptor(input, key)?.value;
    if (!schema[key](value)) return;
    fields[key] = value;
  }
  return fields;
}

/** Returns a stable, provider-free event hook. A missing adapter always means off. */
export function createAnalytics({ app, enabled, send } = {}) {
  const directory = app === "root";
  const supported = directory || app === "legends" || app === "dynasty";
  return (name, input) => {
    try {
      if (!supported || typeof send !== "function" || !isSharedEvent(name)) return;
      const schema = (directory ? common : sport)[name];
      if (!schema) return;
      const details = fieldsFor(schema, input);
      if (!details || (directory && name === "screen_viewed" && details.screen !== "home")) return;
      if (enabled?.() !== true) return;
      // A failed or disconnected adapter must never interrupt play.
      const pending = send({ app, name, details });
      if (pending) void Promise.resolve(pending).catch(() => {});
    } catch {
      // Fail closed, including if browser policy or the adapter is unavailable.
    }
  };
}
