// Pinned to the Three pilot 7e8ce4546. This worktree starts before its camera module.
/** @typedef {readonly [number, number, number]} XYZ */
/** @typedef {"pitch"|"bat"|"run"|"catch"|"force"|"bounce"} Moment */
/** @typedef {"play"|"close"|"detail"|"move"} Lens */

/**
 * A camera is a function of recorded time, independent of refresh and seek order.
 * Metres, Y up. The focus is fixed at offset zero. Only tracking uses live positions.
 * @param {Moment} moment
 * @param {Lens} lens
 * @param {number} offset
 * @param {XYZ} focus
 * @param {XYZ} ball
 * @param {XYZ} runner
 * @param {XYZ} first
 * @returns {{eye: XYZ, aim: XYZ}}
 */
export function shotAt(moment, lens, offset, focus, ball, runner, first) {
  if (lens === "detail") {
    const [x, y, z] = ball;
    return { eye: [x + 0.45, y + 0.35, z + 0.85], aim: ball };
  }
  if (lens === "close") {
    const [x, y, z] = focus;
    if (moment === "force") return { eye: [x + 1.2, y + 0.42, z + 1.3], aim: focus };
    if (moment === "run") return { eye: [x + 1.8, y + 0.22, z + 2.3], aim: focus };
    return { eye: [x + 1.05, y + 0.45, z + 1.25], aim: focus };
  }
  if (lens === "move") {
    const u = Math.max(-1, Math.min(1, (offset * 3) / 22));
    const aim = moment === "run" ? runner : moment === "pitch" ? ball : focus;
    const distance = moment === "run" ? 11 : moment === "pitch" ? 6 : 4;
    const azimuth = 0.65 + 0.28 * u;
    const radius = distance * (1 - 0.16 * u);
    const lift = moment === "run" ? 3.5 : 0.95;
    return {
      eye: [
        aim[0] + radius * Math.sin(azimuth),
        aim[1] + lift - 0.24 * u,
        aim[2] + radius * Math.cos(azimuth),
      ],
      aim,
    };
  }
  if (moment === "pitch") return { eye: [2.7, 3.2, -27], aim: [0, 1, -4] };
  if (moment === "bat") return { eye: [4, 1.7, 2.4], aim: [0, 1, -0.5] };
  if (moment === "run") return { eye: [34, 14, 7], aim: [12, 1, -13] };
  if (moment === "bounce") {
    return {
      eye: [focus[0] + 2, 0.8, focus[2] + 2.8],
      aim: [focus[0], 0.32, focus[2]],
    };
  }
  return { eye: [first[0] + 4, 1.65, first[2] + 5], aim: [first[0], 0.85, first[2]] };
}
