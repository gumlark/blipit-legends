import "@blipit/testing/setup/setup";

import * as React from "react";

import { theme } from "@shared/theme";
import { configure } from "@testing-library/react";
import { ThemeProvider } from "styled-components";

import { takeTurn } from "@test/helpers/takeTurn";

vi.mock("@testing-library/react", async (importActual) => {
  const actual = await importActual<typeof import("@testing-library/react")>();

  const ThemeWrapper: React.FunctionComponent<{ children: React.ReactNode }> = ({ children }) =>
    React.createElement(ThemeProvider, { theme }, children);

  return {
    ...actual,
    render: (
      ui: React.ReactNode,
      options?: Parameters<typeof actual.render>[1],
    ): ReturnType<typeof actual.render> => {
      const OriginalWrapper = options?.wrapper;
      const CombinedWrapper: React.FunctionComponent<{ children: React.ReactNode }> = ({
        children,
      }) =>
        React.createElement(
          ThemeWrapper,
          null,
          OriginalWrapper ? React.createElement(OriginalWrapper, null, children) : children,
        );
      return actual.render(ui, { ...options, wrapper: CombinedWrapper });
    },
  };
});

vi.mock("@feat/teamLogos/hooks/useLogoArt", () => ({ useLogoArt: () => null }));

// The usual second is too short for a page that loads on its own on GitHub's busy machines.
configure({ asyncUtilTimeout: 10_000 });

afterEach(takeTurn);

// A file that ends while a page it opened is still loading asks the runner for modules whose answers
// get lost once the next file starts, and that file then waits for them for minutes. The limit is
// for a module that a test keeps from ever loading. Real timers, kept before a test fakes them.
const wait = globalThis.setTimeout;
afterAll(async () => {
  await Promise.race([
    vi.dynamicImportSettled(),
    new Promise((resolve) => {
      wait(resolve, 5_000);
    }),
  ]);
});
