import { sequence, timing } from "../webgpu/comparison.mjs";

export function acceleration(info, fallback = false) {
  const software =
    fallback ||
    /swiftshader|llvmpipe|softpipe|software|device_type: Cpu|microsoft basic render|lavapipe|\bwarp\b/i.test(
      info,
    );
  return software ? "software" : "unverified";
}

export function identity(info, fallback = false) {
  if (!info.includes("BrowserWebGpu")) throw Error("Unconfirmed browser backend");
  return {
    requested: "Kiss3d WebGPU",
    backend: "BrowserWebGpu",
    adapter: info,
    acceleration: acceleration(info, fallback),
  };
}

export function anchored(fixture, moment) {
  if (moment === "bounce" || moment === "catch" || moment === "force")
    return { key: moment, fixture };
  const tick = moment === "run" ? fixture.force.tick - 50 : moment === "pitch" ? -10 : 0;
  return { key: "catch", fixture: { ...fixture, catch: { ...fixture.catch, tick } } };
}

// render_3d already waits for requestAnimationFrame after submitting. Request the
// matching timestamp concurrently, never insert another display interval.
export async function measure(draw, raf, check) {
  const intervals = [];
  let last = await raf();
  for (let i = -45; i < sequence.length; i++) {
    check();
    const offset = sequence[(i + sequence.length) % sequence.length];
    const [now] = await Promise.all([raf(), draw(offset)]);
    check();
    if (i >= 0) intervals.push(now - last);
    last = now;
  }
  return { ...timing(intervals), warmup: 45, cycleOffsets: sequence.slice(0, 45) };
}
