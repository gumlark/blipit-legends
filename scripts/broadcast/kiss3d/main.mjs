import { clipFrame, resolution } from "./clip.mjs";
import { sequence } from "../webgpu/comparison.mjs";
import { identity, measure } from "./contract.mjs";
import { prepare } from "./play.mjs";

const get = (id) => document.getElementById(id);
const status = document.querySelector("[role=status]");
const controls = document.querySelector("fieldset");
const report = document.querySelector("pre");
const canvas = get("canvas");
const params = new URLSearchParams(location.search);
const { width, height } = resolution(params.get("height"));
canvas.width = width;
canvas.height = height;
get("size").textContent = width + " × " + height;
get("run").disabled = height !== 720;
for (const menu of document.querySelectorAll("select")) {
  const value = params.get(menu.id);
  if (Array.from(menu.options).some((o) => o.value === value)) menu.value = value;
}
get("retry").onclick = () => location.reload();
canvas.style.setProperty("--w", width / devicePixelRatio + "px");
canvas.style.setProperty("--h", height / devicePixelRatio + "px");
new ResizeObserver(([entry]) => {
  canvas.style.transform = "scale(" + (entry.contentRect.width * devicePixelRatio) / width + ")";
}).observe(get("stage"));
let failure,
  interrupted = false;
function fail(reason) {
  failure = String(reason);
  controls.disabled = true;
  status.textContent = "Kiss3d unavailable · " + failure + " · Reload shot to retry at this tick.";
  report.textContent = "";
}
globalThis.kissFailure = fail;
window.addEventListener("error", (e) => fail(e.message));
window.addEventListener("unhandledrejection", (e) => fail(e.reason));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) interrupted = true;
});
const raf = () => new Promise((resolve) => requestAnimationFrame(resolve));
function check() {
  if (failure) throw Error(failure);
  if (interrupted || document.hidden) throw Error("Interrupted by a hidden tab");
}
function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function start() {
  if (!isSecureContext || !navigator.gpu) throw Error("Requires browser WebGPU on a secure origin");
  const wasm = await import("./pkg/first_base.js");
  await wasm.default();
  status.textContent = "Recording seed 37 and importing the skinned meshes…";
  const { pilot, draw } = await prepare(wasm.open, { width, height });
  const actual = identity(pilot.adapter(), pilot.fallback());
  const label = "Kiss3d · " + actual.backend + " · " + actual.acceleration;
  let frame, name;
  async function action(mode) {
    controls.disabled = true;
    interrupted = false;
    if (
      ["pitch", "bat", "run"].includes(get("moment").value) ||
      ["move", "close"].includes(get("lens").value) ||
      get("light").value === "sunset"
    )
      get("reference").value = "7e8ce4546";
    const shot = {
      reference: get("reference").value,
      moment: get("moment").value,
      light: get("light").value,
      lens: get("lens").value,
    };
    const offset = Number(get("offset").value);
    history.replaceState(
      null,
      "",
      "?" + new URLSearchParams({ ...shot, height: String(height), offset: String(offset) }),
    );
    report.textContent = "";
    try {
      let stats;
      if (mode === "replay") {
        for (const offset of sequence.slice(0, 45)) {
          check();
          await draw(shot, offset);
        }
      }
      if (mode === "run") {
        status.textContent = "Measuring · " + label;
        stats = await measure((t) => draw(shot, t), raf, check);
      }
      const facts = await draw(shot, offset, true, mode === "image");
      check();
      if (canvas.width !== width || canvas.height !== height) throw Error("Canvas size changed");
      frame = { ...facts, ...actual, ...stats };
      name = [
        "kiss3d",
        shot.reference,
        height,
        shot.light,
        shot.moment,
        shot.lens,
        frame.seq,
        frame.tick,
      ].join("-");
      if (mode === "image") {
        if (!snapshot) throw Error("No submitted frame");
        const png = await snapshot;
        check();
        if (!png) throw Error("PNG encoding failed");
        save(png, name + ".png");
        snapshot = null;
      }
      report.textContent = JSON.stringify(frame, null, 2);
      status.textContent =
        label +
        " · Sequence " +
        frame.seq +
        " · Tick " +
        frame.tick +
        " · " +
        frame.time.toFixed(4) +
        " s" +
        (stats ? " · " + stats.fps.toFixed(1) + " fps" : "");
      controls.disabled = false;
    } catch (error) {
      fail(error);
    }
  }
  controls.onchange = () => action();
  get("replay").onclick = () => action("replay");
  get("run").onclick = () => action("run");
  get("image").onclick = () => action("image");
  get("json").onclick = () =>
    save(new Blob([report.textContent], { type: "application/json" }), name + ".json");
  await action();
  if (failure) return;
  globalThis.exportKissFrame = async (i) => {
    if (controls.disabled) throw Error(failure ?? "Frame already pending");
    controls.disabled = true;
    try {
      check();
      const { offset, ...shot } = clipFrame(i);
      snapshot = null;
      const facts = await draw(shot, offset, true, true);
      const png = await snapshot;
      check();
      if (!png || canvas.width !== width || canvas.height !== height)
        throw Error("Invalid export surface");
      const reader = new FileReader();
      const url = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(png);
      });
      check();
      const { seq, tick, time, camera, maxJointError, ballNdc, actors, batWorld } = facts;
      if (![seq, tick, time, ...ballNdc].every(Number.isFinite))
        throw Error("Invalid recorded frame");
      const buffer = Array.from(pilot.buffer_size());
      const bounds = { ballNdc, ballCenterInView: ballNdc.every((v) => Math.abs(v) <= 1) };
      const subjects = actors.map(({ role, world, vertices, bones, joints }) => ({
        role,
        world,
        vertices,
        bones,
        joints,
      }));
      return {
        png: url.split(",")[1],
        meta: {
          ...actual,
          ...shot,
          offset,
          i,
          outputSeconds: i / 30,
          seed: 37,
          anchorPitchNo: 254,
          seq,
          tick,
          time,
          width,
          height,
          buffer,
          canvas: [canvas.width, canvas.height],
          camera,
          maxJointError,
          bounds,
          subjects,
          batWorld,
          quality: "medium",
          scope: "Kiss3d reduced scene",
        },
      };
    } finally {
      snapshot = null;
      controls.disabled = !!failure;
    }
  };
}
// Copy the submitted texture before browser presentation clears the drawing buffer.
let snapshot;
let copy;
globalThis.kissCapture = () => {
  if (!copy) {
    copy = document.createElement("canvas");
    copy.width = width;
    copy.height = height;
  }
  copy.getContext("2d").drawImage(canvas, 0, 0);
  snapshot = new Promise((resolve) => copy.toBlob(resolve));
};
start().catch(fail);
