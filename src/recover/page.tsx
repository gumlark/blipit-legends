import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/latin-700.css";
import "@gumlark/blipit-components/backup.css";
import "./styles.css";

import * as React from "react";
import { createRoot } from "react-dom/client";

import { readCarried } from "@blipit/analytics";
import { BackupPanel } from "@gumlark/blipit-components/game/BackupPanel/index";
import { matchesTransfer, transferMessage, transferPair } from "@gumlark/blipit-core/progress";
import { extension, maxFileBytes, SaveFileError } from "@gumlark/blipit-saves";
import { installIdentity } from "@shared/utils/installation";
import {
  askOldAddress,
  CARRIED,
  FIRST_VISIT,
  type OldAddress,
  takeFromOld,
} from "@shared/utils/oldAddress";

import { directory, exclusive, ProgressInUse } from "@storage/progressProfile";
import {
  askOldAddressAgainIn,
  NEVER_AGAIN,
  noteVerifiedCopy,
  resetVerifiedCopy,
} from "@storage/progressReminder";

import InstalledApp from "./InstalledApp";
import {
  backupFile,
  canForwardShortcut,
  copyFile,
  current,
  isEmpty,
  isInUse,
  prepareHandoff,
  type Receipt,
  restore,
  review,
  reviewFile,
  switchBack,
} from "./portable";
import { LARGE_COPY } from "./room";
import { dropUnfinishedCopy } from "./unfinishedCopy";

installIdentity();
const pair = transferPair(location.origin);
const from = pair && location.origin === pair.from ? pair : null;
const to = pair && location.origin === pair.to ? pair : null;
const opener: Window | null = to && location.hash === "#receive" ? window.opener : null;
// Only the separate future root launcher sets this fragment. Ordinary web
// visits and direct recovery links always stay here, even after a transfer.
const installed =
  from &&
  location.hash === "#installed" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);
const fallback = "Use a backup file if the other window cannot connect.";
/** A page of the game on the old address, where "/" is now the sports picker. */
const OLD_GAME = "/saves";
const GAME = from ? OLD_GAME : "/";

type Copy = Awaited<ReturnType<typeof review>>;
function App() {
  const [opening, setOpening] = React.useState(Boolean(installed));
  const [pending, setPending] = React.useState<Copy | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState(
    opener ? "Waiting for your old game. " + fallback : "",
  );
  const [previous, setPrevious] = React.useState<ReturnType<typeof directory>["previous"]>([]);
  const [done, setDone] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [received, setReceived] = React.useState<Pick<Copy, "summary" | "created"> | null>(null);
  // Null when nothing was played here, undefined when that couldn't be checked.
  const [here, setHere] = React.useState<Awaited<ReturnType<typeof current>> | undefined>(null);
  // The file of a large copy, and whether the player has taken it.
  const [kept, setKept] = React.useState<{ href: string; file: File } | null>(null);
  const [copySaved, setCopySaved] = React.useState(false);
  const [disconnected, setDisconnected] = React.useState(false);
  const original = React.useRef<Receipt | null>(null);
  const captured = React.useRef(0);
  const returnButton = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (sent && disconnected) document.querySelector<HTMLAnchorElement>("a.primary")?.focus();
    else if (sent) returnButton.current?.focus();
  }, [sent, disconnected]);
  const [viaTab, setViaTab] = React.useState(false);
  // The old address in a hidden frame, once it said that there are games.
  const [old, setOld] = React.useState<OldAddress | null>(null);
  const viaFrame = React.useRef(false);
  const [download, setDownload] = React.useState("");
  const [shared, setShared] = React.useState<File | null>(null);
  const delivered = React.useRef(false);
  const peer = React.useRef<Window | null>(null);
  const reviewHeading = React.useRef<HTMLHeadingElement>(null);
  const file = React.useRef<HTMLInputElement>(null);
  const downloadLink = React.useRef<HTMLAnchorElement>(null);
  const continueLink = React.useRef<HTMLAnchorElement>(null);
  const retry = React.useRef<HTMLElement | null>(null);
  const running = React.useRef(false);
  const run = React.useCallback(async (task: () => Promise<void>) => {
    if (running.current) return;
    const trigger = document.activeElement;
    running.current = true;
    setBusy(true);
    setStatus("Checking progress…");
    try {
      await task();
    } catch (error) {
      if (trigger instanceof HTMLElement) retry.current = trigger;
      setStatus(
        error instanceof SaveFileError || (error instanceof Error && error.name === "Error")
          ? error.message
          : "Could not complete this step. Check storage space and try again.",
      );
    } finally {
      setBusy(false);
      running.current = false;
    }
  }, []);

  // A copy next to what is here now, so that nobody swaps a newer game for an older one unseen.
  const show = React.useCallback(async (copy: Copy) => {
    // A game that can't be read is no reason to refuse a backup of it.
    setHere(await current().catch(() => undefined));
    setKept(null);
    setCopySaved(false);
    setPending(copy);
  }, []);

  // The copy is in use here: say so on this side, and tell the old address if it asked to hear.
  const finish = React.useCallback((copy: Copy, again: boolean, tell: () => void) => {
    const { summary, created } = copy;
    setReceived({ summary, created });
    setPending(null);
    setDone(true);
    setStatus(
      again
        ? "This copy was already here and is in use. What you played since is safe."
        : "Your copy was saved and verified. Continue in this window to resume your game.",
    );
    if (to) askOldAddressAgainIn(NEVER_AGAIN);
    tell();
  }, []);

  const bring = React.useCallback(
    (address: OldAddress, byItself = false) =>
      run(async () => {
        const copy = await review(await address.fetchCopy());
        await show(copy);
        viaFrame.current = true;
        setViaTab(true);
        // With nothing here at all there is nothing to choose. A large copy waits for its file.
        if (byItself && copy.size <= LARGE_COPY && (await isEmpty().catch(() => false))) {
          await restore(copy);
          resetVerifiedCopy();
          finish(copy, false, address.confirm);
          return;
        }
        setStatus("Review the copy before using it.");
      }),
    [run, show, finish],
  );
  React.useEffect(() => {
    if (opener) return;
    const address = askOldAddress();
    if (!address) return;
    void address.played.then((played) => {
      // Where the frame can't see the games, the link to the old address's own copy stays.
      if (played !== true) return address.close();
      setOld(address);
      // The game's notice led here, so the player has asked for them already.
      if (location.hash === "#bring") void bring(address);
      else if (location.hash === FIRST_VISIT) void bring(address, true);
    });
    return address.close;
  }, [bring]);

  // Disabling a busy control can return keyboard focus to the document body.
  React.useEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body) retry.current?.focus();
    retry.current = null;
  }, [busy, status]);
  React.useEffect(() => {
    if (download) downloadLink.current?.focus();
  }, [download]);
  React.useEffect(() => {
    if (done) continueLink.current?.focus();
  }, [done]);
  React.useEffect(() => {
    if (pending) reviewHeading.current?.focus();
  }, [pending]);
  React.useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download);
    },
    [download],
  );
  React.useEffect(
    () => () => {
      if (kept) URL.revokeObjectURL(kept.href);
    },
    [kept],
  );
  React.useEffect(() => {
    let active = true;
    const begin = async () => {
      if (installed && from && navigator.onLine && (await canForwardShortcut(from.to))) {
        if (active && navigator.onLine) {
          location.replace(from.to + "/");
          return;
        }
      }
      if (installed)
        setStatus(
          "This is the original Legends shortcut. Check your progress here before using the new address.",
        );
      await exclusive(async () => {
        await dropUnfinishedCopy().catch(() => undefined);
        setPrevious(directory().previous);
      });
    };
    void begin()
      .catch(() =>
        setStatus("Could not check this device. Close other Legends windows or use a backup file."),
      )
      .finally(() => {
        if (active) setOpening(false);
      });
    let accepted = false;

    const message = (event: MessageEvent) => {
      if (
        to &&
        opener &&
        !accepted &&
        matchesTransfer(event, opener, to.from, "progress") &&
        typeof event.data.payload === "string"
      ) {
        accepted = true;
        void run(async () => {
          await show(await review(event.data.payload));
          setViaTab(true);
          setStatus("Review the copy before using it.");
        });
      }
      if (to && opener && matchesTransfer(event, opener, to.from, CARRIED))
        takeFromOld(String(event.data.payload));
      if (!from || !peer.current) return;
      const target = peer.current;
      if (!delivered.current && matchesTransfer(event, target, from.to, "ready")) {
        void run(async () => {
          captured.current = Date.now();
          const { payload, receipt } = await prepareHandoff();
          if (target.closed || peer.current !== target) throw new Error(fallback);
          delivered.current = true;
          const carried = readCarried(window);
          if (carried) target.postMessage(transferMessage(CARRIED, carried), from.to);
          original.current = receipt;
          target.postMessage(transferMessage("progress", payload), from.to);
          setStatus("Confirm the copy in the new window. " + fallback);
        });
      } else if (delivered.current && matchesTransfer(event, target, from.to, "confirmed")) {
        noteVerifiedCopy(from.to, captured.current, original.current ?? undefined);
        setSent(true);
        setStatus(
          "The new game verified your copy. Keep playing in that window. Your original progress is still here.",
        );
      } else if (matchesTransfer(event, target, from.to, "cancel")) {
        delivered.current = false;
        peer.current = null;
        setStatus("Transfer canceled. Your progress is still here.");
      }
    };
    window.addEventListener("message", message);
    if (to && opener) opener.postMessage(transferMessage("ready"), to.from);
    return () => {
      active = false;
      window.removeEventListener("message", message);
    };
  }, [run, show]);

  const filename = "BlipIt-Legends-" + new Date().toISOString().slice(0, 10);
  function send() {
    if (!from || busy) return;
    if (peer.current && !peer.current.closed) {
      peer.current.focus();
      setStatus(fallback);
      return;
    }
    const destination = window.open(from.to + "/recover/#receive", "_blank");
    delivered.current = false;
    peer.current = destination;
    setStatus(
      destination
        ? "Waiting for the new window. " + fallback
        : "The new window was blocked. " + fallback,
    );
  }
  function save() {
    void run(async () => {
      const bytes = await backupFile();
      const file = new File([bytes], filename + extension, { type: "application/octet-stream" });
      setDownload(URL.createObjectURL(file));
      // An installed iPhone app may have nowhere to put a download, but it can hand a file on.
      setShared(navigator.canShare?.({ files: [file] }) ? file : null);
      setStatus(
        "Your file is ready. Keep it private and save it before removing an installed game.",
      );
    });
  }
  function choose(picked: File) {
    if (busy) return;
    void run(async () => {
      if (picked.size > maxFileBytes) throw new Error("Choose a file no larger than 128 MiB.");
      setViaTab(false);
      viaFrame.current = false;
      setDownload("");
      await show(await reviewFile(await picked.arrayBuffer()));
      setStatus("Review your backup before using it.");
    });
  }
  // Only a copy that came over from the old address has no file yet.
  const large = Boolean(viaTab && pending && pending.size > LARGE_COPY);
  function keep() {
    if (!pending) return;
    void run(async () => {
      const file = new File([await copyFile(pending)], filename + "-copy" + extension, {
        type: "application/octet-stream",
      });
      setKept({ href: URL.createObjectURL(file), file });
      setStatus("The file of this copy is ready. Download it and check that it was saved.");
    });
  }
  function confirm() {
    if (!pending) return;
    if (large && !copySaved) {
      setStatus("This is a large copy. Save a file of it first.");
      return;
    }
    void run(async () => {
      const again = viaTab && (await isInUse(pending));
      if (!again) {
        // Another tab can have kept the game here from being read for the review.
        if (!here) {
          const now = await current().catch((error: unknown) => {
            if (error instanceof ProgressInUse) throw error;
            // A game that can't be read is no reason to refuse a copy. The review says so.
            return null;
          });
          if (now) {
            setHere(now);
            setStatus(
              "There is already a game on this address. Read the note, then choose Use this copy again.",
            );
            return;
          }
        }
        await restore(pending);
        resetVerifiedCopy();
      }
      finish(pending, Boolean(again), () => {
        if (viaTab && viaFrame.current) old?.confirm();
        else if (to && opener && viaTab) opener.postMessage(transferMessage("confirmed"), to.from);
      });
    });
  }
  function cancel() {
    if (to && opener && viaTab && !viaFrame.current)
      opener.postMessage(transferMessage("cancel"), to.from);
    setPending(null);
    setViaTab(false);
    setStatus("Nothing changed.");
    window.requestAnimationFrame(() => file.current?.focus());
  }
  if (opening)
    return (
      <main>
        <h1>Opening Legends</h1>
        <p role="status">Checking this device for progress…</p>
      </main>
    );
  return (
    <main>
      <img width={58} height={54} src="/images/logo-mark.svg" alt="" />
      <p className="sport">BlipIt Baseball Legends</p>
      <h1>Move your progress</h1>
      <p>
        Keep your teams, leagues, games, career stats and settings together. This makes a one-time
        copy. Future games stay where you play them.
      </p>
      {from && (
        <p>
          Open this page in the original browser or installed app. Keep that app until you have
          checked the new copy. <a href={OLD_GAME}>Keep playing here for now</a>
        </p>
      )}
      {to && !opener && !done && (
        <p>
          Played on blipit.net? <a href={to.from + "/recover/"}>Get your original progress</a>
        </p>
      )}
      <p role="status">{status}</p>
      {done ? (
        <>
          {received && (
            <section>
              <h2>Your copy on {location.hostname}</h2>
              <p>{received.summary}</p>
              <p>Copied {new Date(received.created).toLocaleString()}</p>
              {viaTab && <p>Continue here to play on this site. Changes won’t sync.</p>}
            </section>
          )}
          <a ref={continueLink} className="primary" href={GAME}>
            Continue to Legends
          </a>
          {to && <InstalledApp oldHost={new URL(to.from).hostname} />}
        </>
      ) : sent && from && original.current ? (
        <section>
          <h2>Verified on {new URL(from.to).hostname}</h2>
          <p>{original.current.summary}</p>
          <p>Copied {new Date(original.current.created).toLocaleString()}</p>
          {disconnected ? (
            <a className="primary" href={from.to + "/"}>
              Open the copied game
            </a>
          ) : (
            <button
              type="button"
              className="primary"
              ref={returnButton}
              onClick={() => {
                if (peer.current && !peer.current.closed) peer.current.focus();
                else {
                  setDisconnected(true);
                  setStatus(
                    "The copy window closed. Open Legends at " +
                      new URL(from.to).hostname +
                      " to check your progress.",
                  );
                }
              }}
            >
              Return to the copied game
            </button>
          )}
          <p>Your original stays here. The two copies won’t sync.</p>
          <a href={OLD_GAME}>Keep playing here</a>
        </section>
      ) : (
        <>
          {to && old && !pending && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void bring(old)}
              className="primary"
            >
              Bring my games from {new URL(to.from).hostname}
            </button>
          )}
          {from && !sent && !pending && (
            <button type="button" disabled={busy} onClick={send} className="primary">
              Copy to {new URL(from.to).hostname}
            </button>
          )}
          <BackupPanel
            busy={busy}
            instructions="Close other Legends windows on this site before starting. Download the .blipit file here, then open it in the game where you want to play."
            fileLabel="Open a Legends backup (.blipit)"
            accept={extension}
            fileRef={file}
            downloadRef={downloadLink}
            reviewRef={reviewHeading}
            onPrepare={save}
            onChoose={choose}
            download={
              download
                ? {
                    href: download,
                    filename: filename + extension,
                  }
                : null
            }
            review={
              pending
                ? {
                    label: "Baseball Legends · Full progress",
                    created: new Date(pending.created).toLocaleString(),
                    summary: pending.summary,
                    warning: (
                      <>
                        {here && (
                          <b>
                            {here.played > pending.played
                              ? "The game on this address was played more recently than this copy. "
                              : "There is already a game on this address. "}
                            Here now: {here.summary}, last played{" "}
                            {new Date(here.played).toLocaleString()}.{" "}
                            {pending.played > 0 &&
                              `The copy was last played ${new Date(pending.played).toLocaleString()}. `}
                          </b>
                        )}
                        {here === undefined && "What is on this address couldn’t be checked. "}
                        {large && (
                          <b>
                            This is a large copy. Save a file of it first: if your device runs out
                            of room, the browser can erase the games on both addresses.{" "}
                            {kept ? (
                              <>
                                <a
                                  href={kept.href}
                                  download={kept.file.name}
                                  onClick={() => setCopySaved(true)}
                                >
                                  Download the file of this copy
                                </a>{" "}
                                {navigator.canShare?.({ files: [kept.file] }) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void navigator
                                        .share({ files: [kept.file] })
                                        .then(() => setCopySaved(true))
                                        .catch(() => undefined)
                                    }
                                  >
                                    Save or share the copy
                                  </button>
                                )}
                              </>
                            ) : (
                              <button type="button" aria-disabled={busy} onClick={keep}>
                                Save a file of this copy
                              </button>
                            )}{" "}
                          </b>
                        )}
                        Only open a backup you trust. This copy will become active. Your current
                        progress stays separate and you can switch back here. You can also save a
                        file of it first.{" "}
                        {download && (
                          <a
                            ref={downloadLink}
                            href={download}
                            download={filename + "-before-restore" + extension}
                          >
                            Download current progress
                          </a>
                        )}
                        <button type="button" aria-disabled={busy} onClick={save}>
                          Save current progress first
                        </button>
                      </>
                    ),
                  }
                : null
            }
            onConfirm={confirm}
            onCancel={cancel}
          >
            {download && shared && (
              <button
                type="button"
                onClick={() => void navigator.share({ files: [shared] }).catch(() => undefined)}
              >
                Save or share the file
              </button>
            )}
            {from && <a href={from.to + "/recover/"}>Open the new game to restore a file</a>}
          </BackupPanel>
          {!pending && previous.length > 0 && (
            <section>
              <h2>Earlier progress</h2>
              <p>Switching keeps the current copy available here.</p>
              {previous.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await switchBack(item.name);
                      resetVerifiedCopy();
                      setDone(true);
                      setStatus("Earlier progress selected.");
                    })
                  }
                >
                  Switch to {new Date(item.left).toLocaleString()}
                </button>
              ))}
            </section>
          )}
          {!pending && !busy && <a href={GAME}>Back to home</a>}
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("recovery")!).render(<App />);
