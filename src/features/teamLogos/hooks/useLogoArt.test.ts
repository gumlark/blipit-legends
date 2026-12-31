import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type useLogoArt as UseLogoArt } from "./useLogoArt";

vi.unmock("./useLogoArt");
vi.mock("../art", () => ({ drawMascot: vi.fn() }));

describe("useLogoArt", () => {
  let useLogoArt: typeof UseLogoArt;

  beforeEach(async () => {
    // The drawings are kept once loaded, so every test starts with a fresh copy.
    vi.resetModules();
    ({ useLogoArt } = await import("./useLogoArt"));
  });

  it("is null until the drawings have loaded", async () => {
    const { result } = renderHook(() => useLogoArt());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toHaveProperty("drawMascot"));
  });

  it("has them at once the second time", async () => {
    const first = renderHook(() => useLogoArt());
    await waitFor(() => expect(first.result.current).not.toBeNull());
    expect(renderHook(() => useLogoArt()).result.current).toBe(first.result.current);
  });
});
