import { type Receipt, removeOriginal, withVerifiedProfile } from "./portable";

// This port belongs only to the two documents that exchanged the progress.
// A stored receipt, a later navigation or a different tab can never grant removal.
const timeout = 15000;
export function allowRecheck(port: MessagePort, receipt: Receipt, removed: () => void) {
  port.onmessage = (event) => {
    if (event.data === "removed") {
      removed();
      port.close();
      return;
    }
    const reply = event.ports[0];
    if (event.data !== "verify" || !reply) return;
    void withVerifiedProfile(
      receipt,
      () =>
        new Promise<void>((resolve) => {
          // Hold the receiving game's write lock until the source has finished.
          const timer = window.setTimeout(resolve, timeout * 2);
          reply.onmessage = () => {
            window.clearTimeout(timer);
            resolve();
          };
          reply.postMessage(receipt.fingerprint);
        }),
    )
      .catch(() => reply.postMessage(null))
      .finally(() => reply.close());
  };
  port.postMessage("checked");
}

export async function removeAfterRecheck(receipt: Receipt, peer: Window, port: MessagePort) {
  const failure = new Error(
    "Could not verify both games. Your original was kept. Check your progress on each site.",
  );
  if (peer.closed) throw failure;
  const { port1, port2 } = new MessageChannel();
  try {
    await removeOriginal(
      receipt,
      () =>
        new Promise<void>((resolve, reject) => {
          const deadline = Date.now() + timeout;
          const timer = window.setTimeout(() => reject(failure), timeout);
          port1.onmessage = ({ data }) => {
            window.clearTimeout(timer);
            if (data === receipt.fingerprint && Date.now() < deadline && !peer.closed) resolve();
            else reject(failure);
          };
          port.postMessage("verify", [port2]);
        }),
    );
  } finally {
    port1.postMessage("release");
    port1.close();
    port2.close();
  }
}
