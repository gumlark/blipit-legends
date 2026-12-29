import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameClaim, NotClaimed } from "./claimGame";

type Callback = (lock: { name: string } | null) => unknown;
type Holder = { lose: () => void; done: Promise<unknown> };

/** Web Locks for one browser with several tabs, as far as they are used here. */
const makeLocks = () => {
  const holders = new Map<string, Holder>();
  const lines = new Map<string, (() => void)[]>();
  const grant = (name: string, task: Callback) =>
    new Promise((resolve, reject) => {
      const lose = () => reject(new DOMException("Stolen", "AbortError"));
      const done = (async () => task({ name }))();
      const holder = { lose, done };
      holders.set(name, holder);
      // Real browsers take a moment to free a lock.
      void done
        .then(() => new Promise((free) => setTimeout(free, 5)))
        .then((value) => {
          if (holders.get(name) !== holder) return;
          holders.delete(name);
          resolve(value);
          lines.get(name)?.shift()?.();
        });
    });
  const request = (name: string, options: LockOptions, task: Callback): Promise<unknown> => {
    const { ifAvailable, steal, signal } = options;
    if (steal) {
      holders.get(name)?.lose();
      return grant(name, task);
    }
    if (!holders.has(name)) return grant(name, task);
    if (ifAvailable) return Promise.resolve(task(null));
    return new Promise((resolve, reject) => {
      const line = lines.get(name) ?? [];
      lines.set(name, line);
      const next = () => void grant(name, task).then(resolve, reject);
      line.push(next);
      signal?.addEventListener("abort", () => {
        line.splice(line.indexOf(next), 1);
        reject(new DOMException("Aborted", "AbortError"));
      });
    });
  };
  const query = async () => ({ held: [...holders.keys()].map((name) => ({ name })) });
  return { request, query };
};

const channels = new Set<FakeChannel>();
class FakeChannel extends EventTarget {
  constructor() {
    super();
    channels.add(this);
  }
  postMessage(data: unknown) {
    for (const channel of channels) {
      if (channel === this) continue;
      setTimeout(() => channel.dispatchEvent(new MessageEvent("message", { data })));
    }
  }
}

/** Every tab has its own copy of the code. */
const openTab = async () => {
  vi.resetModules();
  return { ...(await import("./claimGame")), ...(await import("./gameTabs")) };
};
type Tab = Awaited<ReturnType<typeof openTab>>;

const got = (claim: GameClaim | NotClaimed): GameClaim => {
  if (typeof claim === "string") throw new Error(claim);
  return claim;
};

let one: Tab;
let two: Tab;
beforeEach(async () => {
  channels.clear();
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  vi.stubGlobal("navigator", { locks: makeLocks() });
  one = await openTab();
  two = await openTab();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("claimGame", () => {
  it("gets the game once the other tab has stored it", async () => {
    const first = got(await one.claimGame("a"));
    const steps: string[] = [];
    first.onAsked(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      steps.push("stored");
      await first.release();
      return true;
    });
    const second = got(await two.claimGame("a"));
    steps.push("opened");
    expect(steps).toEqual(["stored", "opened"]);
    expect(second.isTaken).toBe(false);
    // And back again.
    second.onAsked(() => second.release().then(() => true));
    expect(got(await one.claimGame("a")).isTaken).toBe(false);
  });

  it("asks only for the game it wants", async () => {
    const giveAway = vi.fn(async () => true);
    got(await one.claimGame("a")).onAsked(giveAway);
    got(await two.claimGame("b"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(giveAway).not.toHaveBeenCalled();
  });

  it("leaves the game where it can't be stored", async () => {
    const first = got(await one.claimGame("a"));
    first.onAsked(async () => false);
    const lost = vi.fn();
    void first.lost.then(lost);
    expect(await two.claimGame("a")).toBe("unsaved elsewhere");
    expect(await two.claimGame("a", { insist: true })).toBe("unsaved elsewhere");
    expect(lost).not.toHaveBeenCalled();
  });

  it("takes the game from a tab that sleeps, which then knows that it lost it", async () => {
    const first = got(await one.claimGame("a"));
    // It never gets to answer.
    vi.spyOn(FakeChannel.prototype, "postMessage").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const claiming = two.claimGame("a");
    await vi.advanceTimersByTimeAsync(two.CLAIM_WAIT_MS);
    const second = got(await claiming);
    expect(second.isTaken).toBe(true);
    await first.lost;
  });

  it("asks the tab that got the game first, when two want it from one that sleeps", async () => {
    const third = await openTab();
    got(await one.claimGame("a"));
    // The sleeping tab hears nothing.
    const [asleep] = channels;
    channels.delete(asleep);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const second = two.claimGame("a");
    await vi.advanceTimersByTimeAsync(3_000);
    const last = third.claimGame("a");
    await vi.advanceTimersByTimeAsync(2_000);
    const { onAsked, release, isTaken, lost } = got(await second);
    expect(isTaken).toBe(true);
    const wasRobbed = vi.fn();
    void lost.then(wasRobbed);
    // It is slow to store the game, but it answers.
    const giveAway = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      await release();
      return true;
    });
    onAsked(giveAway);
    await vi.advanceTimersByTimeAsync(10_100);
    expect(giveAway).toHaveBeenCalledOnce();
    expect(got(await last).isTaken).toBe(false);
    expect(wasRobbed).not.toHaveBeenCalled();
  });

  it("leaves the game where it is when the player goes away while waiting", async () => {
    const first = got(await one.claimGame("a"));
    const lost = vi.fn();
    void first.lost.then(lost);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const leaving = new AbortController();
    const claiming = two.claimGame("a", { signal: leaving.signal });
    await vi.advanceTimersByTimeAsync(1_000);
    leaving.abort();
    expect(await claiming).toBe("elsewhere");
    await vi.advanceTimersByTimeAsync(two.GIVING_WAIT_MS);
    expect(lost).not.toHaveBeenCalled();
  });

  it("takes it from an older version only when told to", async () => {
    // An older version holds the lock, and nothing else.
    void navigator.locks
      .request("ballgame-engine-game:a", {}, () => new Promise(() => {}))
      .catch(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const claiming = two.claimGame("a");
    await vi.advanceTimersByTimeAsync(two.CLAIM_WAIT_MS);
    expect(await claiming).toBe("elsewhere");
    const insisting = two.claimGame("a", { insist: true });
    await vi.advanceTimersByTimeAsync(two.CLAIM_WAIT_MS);
    expect(got(await insisting).isTaken).toBe(true);
  });

  it("asks for nothing while its own tab is in the background", async () => {
    const giveAway = vi.fn(async () => true);
    const first = got(await one.claimGame("a"));
    first.onAsked(giveAway);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const claiming = two.claimGame("a");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(giveAway).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(giveAway).toHaveBeenCalled());
    await first.release();
    got(await claiming);
  });

  it("waits for a page that takes its time to go away, as after a reload on a slow phone", async () => {
    const oldPage = got(await one.claimGame("a"));
    setTimeout(() => void oldPage.release(), 1_500);
    expect(got(await two.claimGame("a")).isTaken).toBe(false);
  });

  it("lets a game be played where the browser can't tell", async () => {
    vi.stubGlobal("navigator", {});
    await got(await one.claimGame("a")).release();
  });

  it("passes on any other failure", async () => {
    const request = () => Promise.reject(new Error("no locks here"));
    vi.stubGlobal("navigator", { locks: { request } });
    await expect(one.claimGame("a")).rejects.toThrow("no locks here");
  });
});

describe("onOtherGameOpened", () => {
  it("tells of other games in other tabs only", async () => {
    got(await one.claimGame("a"));
    const heard = vi.fn();
    const stop = one.onOtherGameOpened(heard);
    one.tellGameOpened("b");
    two.tellGameOpened("a");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(heard).not.toHaveBeenCalled();
    two.tellGameOpened("b");
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    stop();
  });
});
