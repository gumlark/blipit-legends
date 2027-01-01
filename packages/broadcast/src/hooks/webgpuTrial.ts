import { useSyncExternalStore } from "react";

// A choice lives only in this page. Reloading after a browser or GPU process crash
// starts on GL again. A dedicated test tab can also request the trial before startup.
let choice: boolean | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function requested() {
  if (import.meta.env.VITE_WEBGPU_TRIAL !== "1") return false;
  if (choice !== undefined) return choice;
  try {
    return sessionStorage.getItem("blipit.webgpu") === "1";
  } catch {
    return false;
  }
}
export function useWebGPUTrial() {
  return useSyncExternalStore(subscribe, requested);
}
export function chooseWebGPU(enabled: boolean) {
  choice = enabled;
  for (const listener of listeners) listener();
}
export function offersWebGPU() {
  try {
    return (
      window.isSecureContext &&
      "gpu" in navigator &&
      typeof (navigator.gpu as { requestAdapter?: unknown } | null)?.requestAdapter === "function"
    );
  } catch {
    return false;
  }
}
