import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { hasPhoto, keepPhoto, takePhotos } from "./playerPhotos";
import PlayerPicture from "./PlayerPicture";

const show = (person: string) => {
  const { container } = render(<PlayerPicture person={person} face="sports-male-03" />);
  return container.firstElementChild as HTMLElement;
};

afterEach(() => act(() => takePhotos(false)));

describe("PlayerPicture", () => {
  it("shows the plain face where nothing takes photos", () => {
    expect(show("team:plain").dataset.photo).toBe("plain");
  });

  it("waits for the photo, and keeps the old one until the new one is there", () => {
    takePhotos(true);
    const picture = show("team:own");
    expect(picture.dataset.photo).toBe("coming");
    act(() => keepPhoto("team:own", { of: "short hair", url: "data:one" }));
    expect(picture.dataset.photo).toBe("own");
    expect(picture.style.backgroundImage).toContain("data:one");
    expect(hasPhoto("team:own", "short hair")).toBe(true);
    expect(hasPhoto("team:own", "long hair")).toBe(false);
    act(() => keepPhoto("team:own", { of: "long hair", url: "data:two" }));
    expect(picture.style.backgroundImage).toContain("data:two");
  });

  it("goes back to the plain face when the photo couldn't be taken, or none will come", () => {
    takePhotos(true);
    const [failed, waiting] = [show("team:failed"), show("team:waiting")];
    act(() => keepPhoto("team:failed", { of: "short hair", url: null }));
    expect(failed.dataset.photo).toBe("plain");
    expect(waiting.dataset.photo).toBe("coming");
    act(() => takePhotos(false));
    expect(waiting.dataset.photo).toBe("plain");
  });

  it("forgets the oldest ones", () => {
    keepPhoto("team:first", { of: "", url: "data:first" });
    for (let i = 0; i < 200; i++) keepPhoto(`crowd:${i}`, { of: "", url: "data:" });
    expect(hasPhoto("team:first", "")).toBe(false);
    expect(hasPhoto("crowd:199", "")).toBe(true);
  });
});
