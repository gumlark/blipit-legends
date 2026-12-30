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
import { safeMessage, safeName } from "./safeError";

const builder = new ErrorPropertiesBuilder(
  [new DOMExceptionCoercer(), new ErrorCoercer()],
  createStackParser("web:javascript", chromeStackLineParser, geckoStackLineParser),
);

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
