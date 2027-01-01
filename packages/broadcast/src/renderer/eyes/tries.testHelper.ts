const pointer = (type: string, x: number, y: number, pointerId = 1) =>
  Object.assign(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }), {
    pageX: x,
    pageY: y,
    pointerId,
    pointerType: "touch",
    isPrimary: pointerId === 1,
  });

/** Everything a hand can do to the picture. */
export const TRIES: Record<string, (canvas: HTMLCanvasElement) => void> = {
  "a drag": (canvas) => {
    canvas.dispatchEvent(pointer("pointerdown", 60, 60));
    for (const by of [20, 60, 120]) canvas.dispatchEvent(pointer("pointermove", 60 + by, 60 + by));
    canvas.dispatchEvent(pointer("pointerup", 180, 180));
  },
  "a pinch": (canvas) => {
    for (const id of [1, 2]) canvas.dispatchEvent(pointer("pointerdown", 100 * id, 100, id));
    for (const by of [30, 80]) canvas.dispatchEvent(pointer("pointermove", 200 + by, 100, 2));
    for (const id of [1, 2]) canvas.dispatchEvent(pointer("pointerup", 200, 100, id));
  },
  "the wheel": (canvas) => {
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -240, cancelable: true }));
  },
  "the keyboard": (canvas) => {
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowDown", "+", "="])
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key }));
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
  },
  "a tilt of the phone": () => {
    for (const type of ["deviceorientation", "devicemotion"])
      window.dispatchEvent(Object.assign(new Event(type), { alpha: 90, beta: 40, gamma: 30 }));
  },
};
/** All of it, one after the other. */
export const tryEverything = (canvas: HTMLCanvasElement) =>
  Object.values(TRIES).forEach((attempt) => attempt(canvas));
