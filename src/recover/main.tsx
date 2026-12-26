import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/latin-700.css";
import "./styles.css";

import * as React from "react";
import { createRoot } from "react-dom/client";

import {
  matchesTransfer,
  maxBackupBytes,
  transferMessage,
  transferPair,
} from "@gumlark/blipit-core/progress";

import { directory, exclusive } from "@storage/progressProfile";

import { backup, restore, review, switchBack } from "./portable";

const pair = transferPair(location.origin);
const from = pair && location.origin === pair.from ? pair : null;
const to = pair && location.origin === pair.to ? pair : null;
const opener: Window | null = to && location.hash === "#receive" ? window.opener : null;
const fallback = "Use a backup file if the other window cannot connect.";
const verified = "blipit:verified-destination";
type Copy = Awaited<ReturnType<typeof review>>;
function App() {
  const [pending, setPending] = React.useState<Copy | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState(
    opener ? "Waiting for your old game. " + fallback : "",
  );
  const [previous, setPrevious] = React.useState<ReturnType<typeof directory>["previous"]>([]);
  const [done, setDone] = React.useState(false);
  const [sent, setSent] = React.useState(false);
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
        error instanceof Error && error.name === "Error"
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
    void exclusive(async () => setPrevious(directory().previous)).catch((error: Error) =>
      setStatus(error.message),
    );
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
          setPending(await review(event.data.payload));
          setViaTab(true);
          setStatus("Review the copy before using it.");
        });
      }
      if (!from || !peer.current) return;
      const target = peer.current;
      if (!delivered.current && matchesTransfer(event, target, from.to, "ready")) {
        void run(async () => {
          const data = await backup();
          if (target.closed || peer.current !== target) throw new Error(fallback);
          delivered.current = true;
          target.postMessage(transferMessage("progress", data), from.to);
          setStatus("Confirm the copy in the new window. " + fallback);
        });
      } else if (delivered.current && matchesTransfer(event, target, from.to, "confirmed")) {
        peer.current = null;
        try {
          localStorage.setItem(verified, from.to);
        } catch {
          /* The verified game is on the other origin. */
        }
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
    return () => window.removeEventListener("message", message);
  }, [run]);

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
      const text = await backup();
      const link = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      setDownload(link);
      setStatus(
        "Your file is ready. Keep it private and save it before removing an installed game.",
      );
    });
  }
  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked || busy) return;
    void run(async () => {
      if (picked.size > maxBackupBytes) throw new Error("Choose a file smaller than 128 MB.");
      setViaTab(false);
      setPending(await review(await picked.text()));
      setStatus("Review your backup before using it.");
    });
  }
  function confirm() {
    if (!pending) return;
    void run(async () => {
      await restore(pending);
      setPending(null);
      setDone(true);
      setStatus("Your copy was saved and verified. Continue in this window to resume your game.");
      if (to && opener && viaTab) opener.postMessage(transferMessage("confirmed"), to.from);
    });
  }
  function cancel() {
    if (to && opener && viaTab) opener.postMessage(transferMessage("cancel"), to.from);
    setPending(null);
    setViaTab(false);
    setStatus("Nothing changed.");
    window.requestAnimationFrame(() => file.current?.focus());
  }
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
        <a ref={continueLink} className="primary" href="/">
          Continue to Legends
        </a>
      ) : (
        <>
          {pending ? (
            <section>
              <h2 ref={reviewHeading} tabIndex={-1}>
                Check your backup
              </h2>
              <p>{new Date(pending.created).toLocaleString()}</p>
              <p>{pending.summary}</p>
              <p>
                Only open a backup you trust. This copy will become active. Your current progress
                stays separate and you can switch back here.
              </p>
              <button type="button" className="primary" onClick={confirm} disabled={busy}>
                Use this copy
              </button>
              <button type="button" disabled={busy} onClick={cancel}>
                Cancel
              </button>
            </section>
          ) : (
            <>
              {from && !sent && (
                <button type="button" disabled={busy} onClick={send} className="primary">
                  Copy to {new URL(from.to).hostname}
                </button>
              )}
              <section>
                <h2>Use a backup file</h2>
                <p>
                  Close other Legends windows on this site before starting. Download the file here,
                  then open it in the game where you want to play.
                </p>
                <button type="button" disabled={busy} onClick={save}>
                  Prepare backup
                </button>
                {download && (
                  <a
                    className="primary"
                    ref={downloadLink}
                    download={"BlipIt-Legends-" + new Date().toISOString().slice(0, 10) + ".json"}
                    href={download}
                  >
                    Download backup
                  </a>
                )}
                <label>
                  Open a Legends backup
                  <input
                    ref={file}
                    type="file"
                    accept=".json,application/json"
                    disabled={busy}
                    onChange={choose}
                  />
                </label>
                {from && <a href={from.to + "/recover/"}>Open the new game to restore a file</a>}
              </section>
              {previous.length > 0 && (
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
            </>
          )}
          {!pending && !busy && (
            <a href={sent && from ? from.to + "/" : "/"}>
              {sent ? "Open the new Legends" : "Back to home"}
            </a>
          )}
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("recovery")!).render(<App />);
