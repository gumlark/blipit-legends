import PageFooter from "@shared/components/SiteFooter";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import PageContainer from "./PageContainer";

vi.mock("@shared/components/SiteFooter", () => ({
  default: vi.fn<typeof PageFooter>(() => null),
}));

it("keeps page content and passes the link preference to the footer", () => {
  render(
    <PageContainer newTab data-testid="page">
      <main>Practice</main>
    </PageContainer>,
  );
  expect(screen.getByTestId("page")).toContainElement(screen.getByRole("main"));
  expect(vi.mocked(PageFooter).mock.calls[0]![0].newTab).toBe(true);
});
