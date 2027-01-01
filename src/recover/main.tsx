import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/latin-700.css";
import "@gumlark/blipit-components/backup.css";
import "./styles.css";

import * as React from "react";
import { createRoot } from "react-dom/client";

import { BackupPanel } from "@gumlark/blipit-components/game/BackupPanel/index";
import { matchesTransfer, transferMessage, transferPair } from "@gumlark/blipit-core/progress";
import { extension, maxFileBytes, SaveFileError } from "@gumlark/blipit-saves";
import { installIdentity } from "@shared/utils/installation";
import { showStagingBanner } from "@shared/utils/stagingBanner";

import { directory, exclusive } from "@storage/progressProfile";
import { noteVerifiedCopy, resetVerifiedCopy } from "@storage/progressReminder";

import {
  backupFile,
  canForwardShortcut,
  prepareHandoff,
  type Receipt,
  restore,
  review,
  reviewFile,
  switchBack,
} from "./portable";
import { allowRecheck, removeAfterRecheck } from "./recheck";

installIdentity();
showStagingBanner();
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
  const [received, setReceived] = React.useState<Receipt | null>(null);
  const [understood, setUnderstood] = React.useState(false);
  const [checked, setChecked] = React.useState(false);
  const [disconnected, setDisconnected] = React.useState(false);
  const [removed, setRemoved] = React.useState(false);
  const channel = React.useRef<MessagePort | null>(null);
  const original = React.useRef<Receipt | null>(null);
  const captured = React.useRef(0);
  const returnButton = React.useRef<HTMLButtonElement>(null);
  const confirmRemoval = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    if (sent && disconnected) document.querySelector<HTMLAnchorElement>("a.primary")?.focus();
    else if (sent) returnButton.current?.focus();
  }, [sent, removed, disconnected]);
  const [viaTab, setViaTab] = React.useState(false);
  const [download, setDownload] = React.useState("");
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
      await exclusive(async () => setPrevious(directory().previous));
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
        channel.current = event.ports[0] ?? null;
        void run(async () => {
          setPending(await review(event.data.payload));
          setViaTab(true);
          setStatus("Review the copy before using it.");
        });
      }
      if (!from || !peer.current) return;
      const target = peer.current;
      if (!delivered.current && matchesTransfer(event, target, from.to, "ready")) {
        void run(async () => {
          captured.current = Date.now();
          const { payload, receipt } = await prepareHandoff();
          if (target.closed || peer.current !== target) throw new Error(fallback);
          delivered.current = true;
          original.current = receipt;
          const { port1, port2 } = new MessageChannel();
          channel.current = port1;
          port1.onmessage = ({ data }) => {
            if (channel.current === port1 && receipt.canRemove && data === "checked")
              setChecked(true);
          };
          target.postMessage(transferMessage("progress", payload), from.to, [port2]);
          setStatus("Confirm the copy in the new window. " + fallback);
        });
      } else if (delivered.current && matchesTransfer(event, target, from.to, "confirmed")) {
        noteVerifiedCopy(from.to, captured.current, original.current ?? undefined);
        setSent(true);
        setStatus(
          "The new game verified your copy. Keep playing in that window. Your original progress is still here.",
        );
      } else if (matchesTransfer(event, target, from.to, "cancel")) {
        channel.current?.close();
        channel.current = null;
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
      channel.current?.close();
    };
  }, [run]);

  function send() {
    if (!from || busy) return;
    if (peer.current && !peer.current.closed) {
      peer.current.focus();
      setStatus(fallback);
      return;
    }
    channel.current?.close();
    channel.current = null;
    setChecked(false);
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
      const link = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      setDownload(link);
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
      setDownload("");
      setPending(await reviewFile(await picked.arrayBuffer()));
      setStatus("Review your backup before using it.");
    });
  }
  function confirm() {
    if (!pending) return;
    void run(async () => {
      const name = await restore(pending);
      resetVerifiedCopy();
      const { summary, fingerprint, stored, created, canRemove } = pending;
      setReceived({ name, summary, fingerprint, stored, created, canRemove });
      setPending(null);
      setDone(true);
      setStatus("Your copy was saved and verified. Continue in this window to resume your game.");
      if (to && opener && viaTab) opener.postMessage(transferMessage("confirmed"), to.from);
    });
  }
  function erase() {
    const receipt = original.current;
    const target = peer.current;
    const port = channel.current;
    if (
      !understood ||
      !confirmRemoval.current?.open ||
      !from ||
      !checked ||
      !receipt ||
      !target ||
      !port ||
      removed ||
      busy
    )
      return;
    confirmRemoval.current?.close();
    void run(async () => {
      try {
        await removeAfterRecheck(receipt, target, port);
      } catch (error) {
        setDisconnected(true);
        port.close();
        if (target.closed)
          throw new Error("The copy window closed. The original was kept.", { cause: error });
        throw error;
      }
      port.postMessage("removed");
      resetVerifiedCopy();
      port.close();
      setRemoved(true);
      setStatus(
        "Original removed from " +
          location.hostname +
          " in this browser. Your verified copy and earlier profiles are unchanged.",
      );
    });
  }
  function cancel() {
    if (to && opener && viaTab) opener.postMessage(transferMessage("cancel"), to.from);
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
  const filename = "BlipIt-Legends-" + new Date().toISOString().slice(0, 10);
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
          checked the new copy.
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
          <a ref={continueLink} className="primary" href="/">
            Continue to Legends
          </a>
          {viaTab && !checked && received?.canRemove && channel.current && opener && (
            <section>
              <h2>Want to remove the original?</h2>
              <p>
                Check the details above. Keep this window open and return to{" "}
                {new URL(to!.from).hostname} to decide. Nothing is deleted here.
              </p>
              <button
                type="button"
                disabled={checked}
                onClick={() => {
                  allowRecheck(channel.current!, received, () =>
                    setStatus("Original removed. Continue here to play your verified game."),
                  );
                  setChecked(true);
                  setStatus("Copy checked. Removal is managed in the original window.");
                  continueLink.current?.focus();
                  opener.focus();
                }}
              >
                I checked my copy
              </button>
            </section>
          )}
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
          {!removed && !disconnected && checked && (
            <>
              <p>Keeping the original is safest. The two copies won’t sync.</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setUnderstood(false);
                  confirmRemoval.current?.showModal();
                }}
              >
                Remove original…
              </button>
              <dialog ref={confirmRemoval} aria-labelledby="remove-title" aria-describedby="scope">
                <h2 id="remove-title">Remove the original?</h2>
                <p>{original.current.summary}</p>
                <p id="scope">
                  This permanently deletes the active Legends games, leagues, teams, stats and
                  settings on {location.hostname} in this browser. Your copy on{" "}
                  {new URL(from.to).hostname} and earlier profiles stay. You can’t undo this.
                </p>
                <button
                  type="button"
                  className="primary"
                  onClick={() => confirmRemoval.current?.close()}
                >
                  Keep original
                </button>
                <label className="consent">
                  <input
                    type="checkbox"
                    checked={understood}
                    onChange={(event) => setUnderstood(event.target.checked)}
                  />
                  I understand this permanently removes the original from this browser.
                </label>
                <button type="button" disabled={!understood || busy} onClick={erase}>
                  Delete original from {location.hostname}
                </button>
              </dialog>
            </>
          )}
          {!removed && !disconnected && !checked && (
            <p>
              {original.current.canRemove
                ? "If you want to remove the original, check your copy in the new window first."
                : "Keep the original. Some progress may only be available in this tab."}
            </p>
          )}
          <a href="/">Back to home</a>
        </section>
      ) : (
        <>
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
          {!pending && !busy && <a href="/">Back to home</a>}
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("recovery")!).render(<App />);
