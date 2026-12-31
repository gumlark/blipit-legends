import { vi } from "vitest";

/** A mixer channel that plays every clip in an instant. */
export const speaker = () => {
  const played = vi.fn();
  const param = { value: 1, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() };
  const context = {
    currentTime: 0,
    decodeAudioData: async (bytes: ArrayBuffer) => ({
      duration: 1,
      url: new TextDecoder().decode(bytes),
    }),
    createGain: () => ({ gain: param, connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = {
        buffer: null as { url: string } | null,
        onended: null as (() => void) | null,
        connect: vi.fn(),
        stop: vi.fn(),
        start: () => {
          played(source.buffer?.url);
          queueMicrotask(() => source.onended?.());
        },
      };
      return source;
    },
  };
  return { played, param, output: () => ({ context }) as unknown as AudioNode };
};
