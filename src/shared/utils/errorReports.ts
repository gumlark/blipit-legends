import {
  chromeStackLineParser,
  createStackParser,
  DOMExceptionCoercer,
  ErrorCoercer,
  ErrorPropertiesBuilder,
  type Exception,
  geckoStackLineParser,
} from "@posthog/core/error-tracking";

import { openRoute } from "./analytics";

/**
 * How browsers begin their own messages about our code. Only this part is sent: what follows can
 * be a value, such as the name of a team.
 */
const KNOWN_MESSAGES = [
  /^Cannot (read|set) properties of (undefined|null)/,
  /^(undefined|null) is not an object/,
  /^can't access property/,
  / is not (a function|a constructor|defined|iterable)/,
  /^Maximum call stack size exceeded|^too much recursion/,
  /^Invalid (array length|time value|date)/,
  /^Failed to fetch( dynamically imported module)?|^Load failed|^NetworkError/,
  /^error loading dynamically imported module|^Importing a module script failed/,
];
const ERROR_CODE = /^([A-Z]{1,8}\d{0,3}|UPGRADE_STOPPED|NEWER_DATA)$/;
/** The parts of the database, which RxDB's errors name. Anything else there could be a value. */
const COLLECTIONS = new Set([
  "saves",
  "events",
  "teams",
  "players",
  "completedGames",
  "batterGameStats",
  "pitcherGameStats",
  "seasons",
  "seasonTeams",
  "seasonGames",
  "seasonPlayerState",
  "engineGames",
  "engineEvents",
]);
const collectionOf = (error: unknown): string | undefined => {
  const name = (error as { parameters?: { collection?: unknown } }).parameters?.collection;
  return typeof name === "string" && COLLECTIONS.has(name) ? name : undefined;
};

// Both Error.name and DOMException.name can be arbitrary strings from application code.
const KNOWN_NAMES = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "URIError",
  "AggregateError",
  "DOMException",
  "QuotaExceededError",
  "AbortError",
  "NotAllowedError",
  "InvalidStateError",
  "DataError",
  "DataCloneError",
  "NotFoundError",
  "SecurityError",
  "NetworkError",
  "TimeoutError",
  "ConstraintError",
  "VersionError",
  "RxError",
  "RxTypeError",
]);
const safeName = (name?: string) => (name && KNOWN_NAMES.has(name) ? name : "Error");

const builder = new ErrorPropertiesBuilder(
  [new DOMExceptionCoercer(), new ErrorCoercer()],
  createStackParser("web:javascript", chromeStackLineParser, geckoStackLineParser),
);

/** The place in the code says which error it was when its message is left out. */
const safeMessage = (message: string, error: unknown): string => {
  if (error instanceof DOMException) return safeName(error.name);
  const code = (error as { code?: unknown } | undefined)?.code;
  if (typeof code === "string" && ERROR_CODE.test(code)) {
    const collection = collectionOf(error);
    return collection ? `${code} ${collection}` : code;
  }
  for (const known of KNOWN_MESSAGES) {
    const [start] = known.exec(message) ?? [];
    if (start) return start.trim();
  }
  return "(message left out)";
};

const OWN_SCRIPT = /^\/(assets\/(broadcast\/|recording\/)?|help\/_astro\/)[\w.-]+\.m?js$/;

/** Only our own files: an address of a page has ids in it, and extensions are not ours. */
const ownFrames = (exception: Exception) =>
  exception.stacktrace?.frames?.flatMap(
    ({ filename, platform, function: method, lineno, colno, in_app }) => {
      const origin = window.location.origin;
      if (!filename?.startsWith(origin)) return [];
      const path = filename.slice(origin.length).split(/[?#]/, 1)[0];
      if (!OWN_SCRIPT.test(path)) return [];
      const name = method && /^[\w$.]+$/.test(method) ? method : undefined;
      return [{ platform, filename: origin + path, function: name, lineno, colno, in_app }];
    },
  );

/** Sends an error to PostHog's error tracking, unless other people's code made it. */
export const sendError = (error: Error | DOMException, handled: boolean): boolean => {
  const { $exception_list: list, $exception_level } = builder.buildFromUnknown(error, {
    mechanism: { handled, type: "generic" },
  });
  const [thrown] = list;
  if (thrown.stacktrace?.frames?.length && !ownFrames(thrown)?.length) return false;
  let source: unknown = error;
  const $exception_list = list.map((exception) => {
    const type = safeName(exception.type);
    const value = safeMessage(exception.value ?? "", source);
    source = (source as Error | undefined)?.cause;
    const frames = ownFrames(exception);
    return {
      type,
      value,
      mechanism: exception.mechanism,
      ...(frames && { stacktrace: { type: "raw", frames } }),
    };
  });
  window.blipitReport?.("$exception", { $exception_list, $exception_level }, openRoute());
  return true;
};
