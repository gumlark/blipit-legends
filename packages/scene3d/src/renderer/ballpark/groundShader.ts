import { BASES, RUBBER_DISTANCE } from "../../field/geometry";
import { groundHeight, MOUND_CENTRE_Z, MOUND_RADIUS } from "../../field/ground";
import { BATTERS_BOX, LANE_ENDS, LANE_TURN, LANES } from "../../field/groundCare";
import { FIELD_LOGO } from "../../field/logos";
import { TRAIL_PRESS } from "./trail";

export { groundHeight, MOUND_CENTRE_Z, MOUND_RADIUS };

const FT = 0.3048;
const BASE_PATH = Math.hypot(BASES[0][0], BASES[0][1]);
const f = (n: number): string => n.toFixed(4);
/** How much paler pressed grass shows. */
const PALER = f(0.3);

/**
 * The field is painted per pixel from its real dimensions instead of from a picture, so chalk
 * and grass edges stay sharp from a dugout close-up to a blimp shot.
 */
export const GROUND_DECLARATIONS = /* glsl */ `
uniform sampler2D detailMap;
uniform sampler2D wallMap;
uniform sampler2D grassPhoto;
uniform sampler2D clayPhoto;
uniform vec4 wallMapFrame;
uniform float mowing;
// Water left by the weather, from 0 to 1.
uniform float wetness;
varying vec3 vGround;
#ifdef BULLPEN
// Metres from the edge of the dirt, which no formula here knows about.
varying float vDirt;
#else
uniform sampler2D logoMap;
// What the grounds crew has done; see GroundCare in field/groundCare.ts.
// Cleat marks: everywhere, in the lanes before the mats and after them, and how far those went.
uniform vec4 careWorn;
uniform vec4 careSwept[2];
// Water all round and behind second base, and how far from home the chalk on the dirt begins.
uniform vec3 careWater;
// Metres of chalk round the batter's boxes toward first and third, and where the runner's lane begins.
uniform vec3 careBoxes;
uniform sampler2D wearMap;
uniform vec4 wearArea;
/** How much duller all the chalk has grown, 0 to 1. */
uniform float wearDull;
#endif
#ifdef TURF
uniform float turfDot;
#endif
float gRough;
float gBump;

float band(float d, float half_, float w) { return 1.0 - smoothstep(half_ - w, half_ + w, abs(d)); }
float below(float d, float edge, float w) { return 1.0 - smoothstep(edge - w, edge + w, d); }
// How much of a distance one pixel covers. Each edge is softened by its own amount, so lines that
// run away from a low camera stay as crisp as the ones across it.
float pixel(float d) { return clamp(fwidth(d) * 0.6, 0.002, 0.6); }
float boxEdge(vec2 p, vec2 c, vec2 h, float t) {
  vec2 q = abs(p - c) - h, w = vec2(pixel(p.x), pixel(p.y));
  float across = band(q.x + t, t, w.x) * below(q.y, 0.0, w.y);
  float along = band(q.y + t, t, w.y) * below(q.x, 0.0, w.x);
  return max(across, along);
}
// How far round a batter's box a place on its chalk is; see roundBox in field/groundCare.ts.
float roundBox(vec2 p) {
  vec2 h = vec2(${f(BATTERS_BOX.half[0])}, ${f(BATTERS_BOX.half[1])});
  vec2 q = clamp(p - vec2(${f(BATTERS_BOX.at[0])}, 0.0), -h, h);
  vec2 left = h - abs(q);
  if (left.x > left.y) return q.y > 0.0 ? h.y + h.x - q.x : 3.0 * (h.x + h.y) + q.x;
  if (q.x < 0.0) return 2.0 * (h.x + h.y) - q.y;
  return q.y < 0.0 ? 4.0 * (h.x + h.y) + q.y : q.y;
}
float stripe(float x, float width, float w) {
  float s = abs(fract(x / (width * 2.0)) - 0.5) * 2.0 * width - width * 0.5;
  return smoothstep(-w, w, s) * 2.0 - 1.0;
}

#ifndef BULLPEN
// The logo painted at a place, if any, and how ragged its edge is there, in metres. Up the base line
// is to the right on the first-base side and to the left on the other, so that both read from
// behind the plate; see field/logos.ts.
vec4 logoAt(vec2 p, vec2 ragged) {
  float a = (p.x - p.y) * 0.70710678;
  float b = (-p.x - p.y) * 0.70710678;
  float side = p.x < 0.0 ? -1.0 : 1.0;
  vec2 at = vec2(side * (max(a, b) - ${f(FIELD_LOGO.along)}), min(a, b) + ${f(FIELD_LOGO.outside)}) / ${f(FIELD_LOGO.size)};
  // Two logos to a row. The slopes are taken here because the rest is skipped where there is none.
  vec2 tile = vec2(0.5, 1.0), dx = dFdx(at) * tile, dy = dFdy(at) * tile;
  at += ragged / ${f(FIELD_LOGO.size)};
  if (max(abs(at.x), abs(at.y)) > 0.5) return vec4(0.0);
  return textureGrad(logoMap, (at + vec2(1.0 + side * 0.5, 0.5)) * tile, dx, dy);
}

// How trodden the infield is here. Mats go round the rubber, out along the outer lanes and back
// along the inner ones, on both sides alike, and leave the dirt behind them smooth.
float marksAt(float metres, float angle, vec4 fronts, float ragged) {
  float lane = metres > ${f((LANES.outer[0] + LANES.outer[1]) / 2)} ? fronts.x
    : metres > ${f(LANE_TURN)} ? fronts.y
    : metres > ${f((LANES.inner[0] + LANES.inner[1]) / 2)} ? fronts.z : fronts.w;
  // On the way back the angle left to do gets smaller.
  float behind = metres > ${f(LANE_TURN)} ? lane - angle : angle - lane;
  float inLanes = below(max(${f(LANE_ENDS[0])} - metres, metres - ${f(LANE_ENDS[1])}) + ragged, 0.0, 0.12);
  // Where the mats turn round, what they have done fades out.
  inLanes *= below((angle - careWorn.w) * metres + ragged * 3.0, 0.0, 1.4);
  float done = smoothstep(-0.004, 0.004, behind);
  return mix(careWorn.x, mix(careWorn.y, careWorn.z, done), inLanes);
}
#endif

${TRAIL_PRESS}
vec3 groundColor(vec3 world, vec3 toEye) {
  vec2 p = world.xz;
  float px = max(length(fwidth(p)) * 0.7, 0.004);
  vec4 near = texture2D(detailMap, p * 0.42);
  vec4 mid = texture2D(detailMap, p * 0.083 + 0.31);
  vec4 wide = texture2D(detailMap, p * 0.011 + 0.17);
  float ragged = (near.g - 0.5) * 0.16 + (mid.b - 0.5) * 0.22;

  // Distances along the first-base line (a) and the third-base line (b).
  float a = (p.x - p.y) * 0.70710678;
  float b = (-p.x - p.y) * 0.70710678;
  float BP = ${f(BASE_PATH)};
  float home = length(p);
  float mound = length(p - vec2(0.0, ${f(MOUND_CENTRE_Z)}));

  // Dirt: everything inside the infield arc that is not the grass square, plus the lanes home.
  // Blades and grains overlap the boundary, so it is never a clean curve.
  float e = 0.03 + min(px, 0.05);
  ragged += (near.r - 0.4) * 0.10;
  float arc = length(p - vec2(0.0, ${f(-RUBBER_DISTANCE)})) - ${f(95 * FT)} + ragged;
  float square_ = max(max(-a, -b), max(a - BP, b - BP)) + ${f(3 * FT)};
  float corners = min(min(length(vec2(a - BP, b)), length(vec2(a, b - BP))), length(vec2(a - BP, b - BP)));
  float grassIn = max(square_ + ragged * 0.6, ${f(13 * FT)} - corners + ragged * 0.6);
  float outer = max(arc, max(-a, -b) - 2.3 + ragged * 0.5);
  float laneA = max(max(abs(b) - ${f(3.2 * FT)}, -a), a - 21.15) + ragged * 0.4;
  float laneB = max(max(abs(a) - ${f(3.2 * FT)}, -b), b - 21.15) + ragged * 0.4;
  float infield = max(outer, -grassIn);
  infield = max(infield, 21.0 - max(a, b));
  float dirtD = min(infield, min(laneA, laneB));
  dirtD = min(dirtD, home - ${f(13 * FT)} + ragged * 0.6);
  dirtD = min(dirtD, mound - ${f(MOUND_RADIUS)} + ragged * 0.4);
  #ifdef BULLPEN
  dirtD = vDirt + ragged * 0.5;
  // Off the field, so there is no warning track here.
  float wall = 9.0;
  #else
  float wall = texture2D(wallMap, (p - wallMapFrame.xy) * wallMapFrame.zw).r;
  #endif
  float dirt = below(dirtD, 0.0, e);

  float track = below(wall - 4.6 + ragged * 0.7, 0.0, e + 0.03);

  // Grass. A mower lays the blades over: those bent away from the camera catch the sky and look
  // pale, those bent toward it look dark. So each pass shows most from the end it runs toward.
  float soft = px + 0.05;
  float sway = (mid.b - 0.5) * 0.14 + (near.b - 0.5) * 0.10;
  float inner = below(grassIn, 0.0, 0.05);
  vec2 view = normalize(toEye.xz + 1e-4);
  float lie;
  if (mowing > 1.5) lie = stripe(b + sway, 4.6, soft) * dot(view, vec2(0.7071, -0.7071)) + stripe(a + sway, 4.6, soft) * dot(view, vec2(-0.7071, -0.7071));
  else {
    lie = stripe(p.x + sway, 4.6, soft) * dot(view, vec2(0.0, 1.0));
    if (mowing > 0.5) lie = lie * 0.8 + stripe(p.y + sway, 4.6, soft) * (0.45 + 0.55 * abs(view.x)) * 0.8;
  }
  lie = mix(lie, stripe(p.x + sway * 0.7, 1.9, soft) * dot(view, vec2(0.0, 1.0)), inner);
  // Photographed blades about a metre and a half across, turned so the repeat never lines up
  // with the mowing. The picture is relative to its average, hence the four.
  vec3 blades = texture2D(grassPhoto, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.62).rgb * 4.0;
  float blade = dot(blades, vec3(0.3, 0.6, 0.1)) * 0.4;
  // A second, coarser copy keeps some grain for the long lenses, which blur single blades away.
  vec3 tufts = texture2D(grassPhoto, mat2(0.28, -0.96, 0.96, 0.28) * p * 0.115).rgb * 4.0;
  vec3 grass = vec3(0.040, 0.084, 0.013) * mix(vec3(1.0), blades, 0.85) * mix(vec3(1.0), tufts, 0.4);
  #ifdef TURF
  // Where blades stand up from it (turf.ts), this is the shade between them.
  // The photo that lights the park is taken with no dot size: no blades stand there to shade it.
  float level = turfDot > 0.0 ? log2(max(0.01, length(toEye) * turfDot / TURF)) : 9.0;
  float under = 1.0 - smoothstep(1.0, TURF_ENDS, level);
  blades = mix(blades, vec3(1.0), 0.8 * under);
  // The finest blades hide the most of it, so it can be the darkest there.
  grass *= 1.0 - 0.15 * under - 0.3 * (1.0 - smoothstep(0.0, 2.0, level));
  blade *= 1.0 - 0.9 * under;
  #endif
  // Turf is tended, so its colour hardly changes over metres: only faint wear and a drier edge.
  float lush = (near.g - 0.5) * 0.20 + (mid.g - 0.5) * 0.16 + (wide.b - 0.5) * 0.16;
  grass *= 1.0 + lush;
  float dry = smoothstep(0.60, 0.82, mid.b * 0.55 + near.b * 0.5) * 0.22;
  // Thin where players stand all summer, and along the edges the rakes and feet cross.
  float posts = min(min(length((p - vec2(0.0, -96.0)) * vec2(0.8, 1.2)), length((vec2(abs(p.x), p.y) - vec2(44.0, -73.0)) * vec2(0.8, 1.2))), 9.0);
  dry += (1.0 - smoothstep(0.4, 3.2, posts + (mid.b - 0.5) * 3.0)) * 0.55;
  dry += (1.0 - smoothstep(0.0, 0.7, dirtD + (near.g - 0.5) * 0.7)) * 0.4;
  grass = mix(grass, grass * vec3(1.75, 1.28, 0.95), clamp(dry, 0.0, 0.75));
  grass *= vec3(1.0) + lie * vec3(0.33, 0.27, 0.36);
  // Where a ball has just rolled, the blades lie and show their paler side.
  vec2 went;
  grass *= 1.0 + ${PALER} * trailPress(p, went) * clamp(near.g * 2.4 - 0.7, 0.1, 1.0);
  #ifndef BULLPEN
  // Logos are sprayed on the blades: a little ragged at the edge, thinner between the tufts, and
  // with only a hint of the mowing left.
  vec4 logo = logoAt(p, (near.rg - 0.5) * 0.07 + (blades.rg - 1.0) * 0.03);
  float coat = logo.a * clamp(0.34 + 1.05 * blade + (mid.b - 0.5) * 0.7 + (near.b - 0.5) * 0.3, 0.12, 0.92);
  grass = mix(grass, logo.rgb * (0.40 + 0.60 * blade) * (1.0 + 0.22 * lie), coat);
  #endif

  // Infield clay: a sandy mix, dragged smooth before the game and drying from the edges.
  vec3 clay = mix(vec3(0.128, 0.064, 0.034), vec3(0.212, 0.118, 0.067), near.g);
  clay *= 0.93 + 0.14 * mid.g;
  clay *= mix(vec3(0.82, 0.79, 0.77), vec3(1.0), smoothstep(0.30, 0.62, mid.b * 0.35 + wide.b * 0.65));
  // Fine grooves left by the drag mat, swept around the mound, with grit scattered over them.
  vec2 sweep = p - vec2(0.0, ${f(-RUBBER_DISTANCE)});
  float swept = length(sweep) + (mid.b - 0.5) * 0.35;
  float drag_ = texture2D(detailMap, vec2(swept * 0.9, atan(sweep.x, sweep.y) * 0.8)).g;
  float lanes = texture2D(detailMap, vec2(swept * 0.16, atan(sweep.x, sweep.y) * 0.06)).g;
  float groove = sin(swept * 62.0 + near.b * 5.0) * clamp(1.0 - px * 14.0, 0.0, 1.0);
  #ifdef BULLPEN
  float marks = 1.0, damp = 0.0, chalkedFrom = 0.0;
  vec3 careBoxes = vec3(99.0, 99.0, 0.0);
  #else
  float round_ = atan(-sweep.y, abs(sweep.x));
  float marks = marksAt(length(sweep), round_, sweep.x < 0.0 ? careSwept[1] : careSwept[0], ragged * 0.5);
  float damp = mix(careWater.x, careWater.y, smoothstep(0.95, 1.1, round_ + (mid.b - 0.5) * 0.2));
  // It dries in patches, and the last to dry are the low places.
  damp *= smoothstep(0.0, 0.5, damp + (mid.g - 0.5) * 0.5 + (near.g - 0.5) * 0.2);
  float chalkedFrom = careWater.z;
  #endif
  // Combed by the mat, and duller again with every inning that is played on it.
  groove *= 1.8 - 0.8 * marks;
  vec3 grit = texture2D(clayPhoto, mat2(0.6, 0.8, -0.8, 0.6) * p * 0.55).rgb * 4.0;
  clay *= (0.80 + 0.26 * drag_ + 0.14 * lanes + 0.07 * groove) * grit * mix(vec3(1.0), texture2D(clayPhoto, p * 0.09).rgb * 4.0, 0.22);
  // Loose grains, a centimetre or so, where one can be told from the next: pale ones and dark ones.
  float fine = clamp(1.2 - px * 220.0, 0.0, 1.0);
  float grain = (texture2D(detailMap, p * 3.1).g - 0.5) + (texture2D(detailMap, mat2(0.8, 0.6, -0.6, 0.8) * p * 7.3).b - 0.5);
  clay *= 1.0 + 0.45 * grain * fine;
  // Cleat marks: small dark digs with a pale crumb beside them, thickest where people work.
  vec2 cell = floor(p * 3.4);
  vec4 dice = fract(sin(vec4(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)), dot(cell, vec2(57.3, 97.1)))) * 43758.5453);
  vec2 dig = fract(p * 3.4) - 0.25 - dice.xy * 0.5;
  dig = mat2(cos(dice.z * 6.3), sin(dice.z * 6.3), -sin(dice.z * 6.3), cos(dice.z * 6.3)) * dig;
  float bags = min(length(vec2(a - BP, b)), min(length(vec2(a, b - BP)), length(vec2(a - BP, b - BP))));
  float busy = 0.24 + 0.7 * (1.0 - smoothstep(0.8, 3.4, min(min(home, bags), mound)));
  busy = max(busy, 0.5 * (1.0 - smoothstep(0.2, 1.1, min(abs(b), abs(a)))) );
  float dug = step(dice.w, busy * marks) * (1.0 - smoothstep(0.02, 0.2, px));
  clay *= 1.0 - dug * 0.42 * (1.0 - smoothstep(0.03, 0.13, length(dig * vec2(1.0, 0.42))));
  clay *= 1.0 + dug * 0.3 * (1.0 - smoothstep(0.02, 0.12, length((dig - vec2(0.13, 0.03)) * vec2(1.0, 0.5))));
  float worn = 1.0 - smoothstep(0.0, 0.9, length((p - vec2(sign(p.x) * 0.95, -0.2)) * vec2(1.4, 0.8)));
  worn = max(worn, 1.0 - smoothstep(0.0, 1.1, length((p - vec2(0.0, ${f(-RUBBER_DISTANCE + 0.5)})) * vec2(1.3, 0.8))));
  worn = max(worn, 0.7 - 0.7 * smoothstep(0.0, 1.0, length(p - vec2(0.0, 1.6))));
  worn *= 0.25 + 0.75 * marks;
  clay *= 1.0 - 0.3 * worn * (0.6 + 0.8 * near.g);
  // The mat turns up dirt from below that has not dried yet.
  clay *= 0.88 + 0.12 * marks;
  // Rain wets everything, in patches; dirt the crew has watered gets no darker twice.
  float soaked = clamp(pow(wetness, 0.6) * (0.74 + 0.5 * mid.b), 0.0, 1.0) * step(0.001, wetness);
  damp = max(damp, soaked);
  clay *= mix(vec3(1.0), vec3(0.58, 0.54, 0.52), damp);
  grass *= mix(vec3(1.0), vec3(0.72, 0.78, 0.7), soaked);
  vec3 cinder = mix(vec3(0.110, 0.049, 0.027), vec3(0.185, 0.086, 0.047), near.g) * (0.86 + 0.28 * mid.b) * grit;
  cinder *= mix(vec3(1.0), vec3(0.6, 0.57, 0.55), soaked);

  vec3 color = mix(grass, cinder, track);
  color = mix(color, clay, dirt);
  float bare = max(dirt, track);
  // The cut edge of the turf throws a thin shadow on the dirt, and walls darken the ground at their foot.
  color *= 1.0 - 0.32 * dirt * smoothstep(-0.22 - e, 0.0, dirtD);
  color *= 0.45 + 0.55 * smoothstep(0.0, 1.6, wall);

  // Chalk, slightly broken up by the ground beneath it.
  float wa = pixel(a), wb = pixel(b), wx = pixel(p.x), wy = pixel(p.y);
  float outOfBox = step(1.45, home);
  // Past the bases the lines are painted on the grass, and so are the coaches' boxes.
  float laid = max(step(chalkedFrom, home), step(BP, max(a, b)));
  float lineA = band(b - 0.051, 0.051, wb) * step(0.0, a) * step(0.3, wall);
  float lineB = band(a - 0.051, 0.051, wa) * step(0.0, b) * step(0.3, wall);
  float chalk = max(lineA, lineB) * outOfBox * laid;
  vec2 q = vec2(abs(p.x), p.y + ${f(8.5 * 0.0254)});
  chalk = max(chalk, boxEdge(q, vec2(${f((8.5 + 6 + 24) * 0.0254)}, 0.0), vec2(${f(2 * FT)}, ${f(3 * FT)}), 0.051) * step(roundBox(p.x > 0.0 ? vec2(q.x, -q.y) : vec2(q.x, q.y)), p.x > 0.0 ? careBoxes.x : careBoxes.y));
  float catcher = band(abs(p.x) - ${f(21.5 * 0.0254)}, 0.04, wx) * step(0.75, p.y) * step(p.y, 2.5);
  catcher = max(catcher, band(p.y - 2.5, 0.04, wy) * step(abs(p.x), ${f(23 * 0.0254)}));
  float runLane = band(b + ${f(3 * FT)}, 0.045, wb) * step(BP * 0.5, a) * step(a, BP) * step(careBoxes.z, a);
  chalk = max(chalk, runLane);
  chalk = max(chalk, catcher);
  vec2 c1 = vec2(a, -b); vec2 c3 = vec2(b, -a);
  vec2 coach = c1.y > c3.y ? c1 : c3;
  float w = max(wa, wb);
  float cb = band(coach.y - 4.6, 0.045, w) * step(18.6, coach.x) * step(coach.x, 24.7);
  cb = max(cb, (band(coach.x - 18.6, 0.045, w) + band(coach.x - 24.7, 0.045, w)) * step(4.6, coach.y) * step(coach.y, 6.4));
  chalk = max(chalk, cb);
  // Laid by hand with a cart: uneven, smudged where people walk, with dust drifted around it.
  float thin = texture2D(detailMap, p * 0.9 + 0.11).g;
  chalk *= clamp(0.55 + 0.75 * near.g + 0.5 * (thin - 0.5) - 0.55 * worn * near.b * 2.0 - 0.25 * dug, 0.0, 1.0);
  // The batters' feet rub out the inside of the boxes and drag the chalk through the dirt.
  vec2 stand_ = abs(vec2(abs(p.x) - 0.85, p.y + 0.1)) - vec2(0.55, 0.85);
  float trodden = 1.0 - smoothstep(-0.35, 0.45, max(stand_.x, stand_.y) + (mid.b - 0.5) * 0.9);
  #ifdef BULLPEN
  trodden *= marks;
  #else
  // What has been done to it since the first pitch: chalk rubbed off, and dirt dug up.
  vec2 wearSeen = (vec2(a, b) - wearArea.xy) * wearArea.zw;
  vec2 wear = texture2D(wearMap, wearSeen).rg * step(abs(wearSeen.x - 0.5), 0.5) * step(abs(wearSeen.y - 0.5), 0.5);
  // Shoes take it unevenly, grain by grain.
  float shoeGrain = smoothstep(0.25, 0.75, near.b * 0.6 + thin * 0.4);
  float shoeRubbed = clamp(wear.r * (0.45 + 1.1 * shoeGrain), 0.0, 1.0);
  chalk *= 1.0 - shoeRubbed * 0.96;
  // The chalk that came off lies dragged over the dirt behind the line, in streaks.
  vec2 drag = (vec2(mid.b - 0.5, mid.g * 0.4) * 0.3 + (near.rg - 0.5) * 0.16) * wearArea.zw;
  float dragged = max(shoeRubbed, texture2D(wearMap, wearSeen - drag).r);
  float streaks = 0.55 + 0.45 * texture2D(detailMap, p * vec2(1.3, 0.35)).g;
  color = mix(color, vec3(0.56, 0.50, 0.44), dirt * smoothstep(0.2, 1.0, dragged) * streaks * 0.18);
  // And all of it has lost its first white, trodden or not.
  // Paint on the grass fades much less than loose chalk on the dirt.
  float faded = clamp(0.2 + mid.g + 0.7 * thin + 0.5 * shoeGrain, 0.3, 2.1);
  chalk *= 1.0 - wearDull * mix(0.25, 1.0, dirt) * faded;
  color *= 1.0 - dirt * wear.g * (0.22 + 0.4 * shoeGrain);
  // A box that nobody has stood in yet is as the crew left it.
  trodden *= smoothstep(0.0, 0.5, wear.g);
  #endif
  chalk *= 1.0 - trodden * smoothstep(0.30, 0.62, near.b * 0.55 + thin * 0.45) * 0.95;
  float smear = trodden * smoothstep(0.52, 0.78, texture2D(detailMap, p * vec2(0.31, 0.62) + 0.4).b * 0.6 + near.g * 0.5);
  color = mix(color, vec3(0.50, 0.42, 0.36), smear * 0.42);
  float dust = max(band(b - 0.05, 0.05, 0.16), band(a - 0.05, 0.05, 0.16)) * laid * step(0.3, wall) * step(-0.1, min(a, b)) * outOfBox;
  color = mix(color, vec3(0.62, 0.58, 0.53), dust * 0.28 * thin);
  // Any whiter, and in the sun it burns out to one flat white without a grain in it.
  vec3 lime = vec3(0.68, 0.67, 0.64) * (0.84 + 0.2 * near.g + 0.2 * (thin - 0.5));
  color = mix(color, lime, clamp(chalk, 0.0, 0.94));

  gRough = mix(0.93, 0.97, bare) - 0.22 * max(damp * dirt, soaked) * (1.0 - clamp(chalk, 0.0, 1.0));
  gBump = mix(min(blade, 0.8) * 0.8, min(grit.g, 1.6) * 0.16 + near.g * 0.3 + grain * fine * 0.5 - worn * near.b * 0.8, bare) ;
  return color;
}
`;

/**
 * For the vertex shader of the blades in turf.ts: where groundColor paints grass and which color, by
 * the same rules, but for one place at a time.
 */
export const TURF_FLOOR = /* glsl */ `
${TRAIL_PRESS}uniform sampler2D detailMap;
uniform sampler2D wallMap;
uniform sampler2D logoMap;
uniform vec4 wallMapFrame;
uniform float mowing;
uniform float wetness;
float laidBy(float x, float width) { return sign(abs(fract(x / (width * 2.0)) - 0.5) - 0.25); }
float turfSquare(float a, float b) {
  float BP = ${f(BASE_PATH)};
  float corners = min(min(length(vec2(a - BP, b)), length(vec2(a, b - BP))), length(vec2(a - BP, b - BP)));
  return max(max(max(-a, -b), max(a - BP, b - BP)) + ${f(3 * FT)}, ${f(13 * FT)} - corners);
}
/** Metres to the nearest dirt or warning track, below 0 on it. */
float turfEdge(vec2 p) {
  vec4 near = textureLod(detailMap, p * 0.42, 0.0);
  vec4 mid = textureLod(detailMap, p * 0.083 + 0.31, 0.0);
  float ragged = (near.g - 0.5) * 0.16 + (mid.b - 0.5) * 0.22 + (near.r - 0.4) * 0.10;
  float a = (p.x - p.y) * 0.70710678, b = (-p.x - p.y) * 0.70710678;
  float arc = length(p - vec2(0.0, ${f(-RUBBER_DISTANCE)})) - ${f(95 * FT)} + ragged;
  float infield = max(max(arc, max(-a, -b) - 2.3 + ragged * 0.5), -turfSquare(a, b) - ragged * 0.6);
  infield = max(infield, 21.0 - max(a, b));
  float laneA = max(max(abs(b) - ${f(3.2 * FT)}, -a), a - 21.15) + ragged * 0.4;
  float laneB = max(max(abs(a) - ${f(3.2 * FT)}, -b), b - 21.15) + ragged * 0.4;
  float dirt = min(infield, min(laneA, laneB));
  dirt = min(dirt, length(p) - ${f(13 * FT)} + ragged * 0.6);
  dirt = min(dirt, length(p - vec2(0.0, ${f(MOUND_CENTRE_Z)})) - ${f(MOUND_RADIUS)} + ragged * 0.4);
  float wall = textureLod(wallMap, (p - wallMapFrame.xy) * wallMapFrame.zw, 0.0).r;
  return min(dirt, wall - 4.6 + ragged * 0.7);
}
/** Which way the mower laid the blades. */
vec2 turfLay(vec2 p) {
  float a = (p.x - p.y) * 0.70710678, b = (-p.x - p.y) * 0.70710678;
  if (turfSquare(a, b) < 0.0) return vec2(0.0, -laidBy(p.x, 1.9));
  if (mowing > 1.5) return -(laidBy(b, 4.6) * vec2(0.7071, -0.7071) + laidBy(a, 4.6) * vec2(-0.7071, -0.7071));
  return vec2(0.0, -laidBy(p.x, 4.6));
}
/** How pale that makes them, from -1 to 1. */
float turfLie(vec2 p, vec2 view) {
  float a = (p.x - p.y) * 0.70710678, b = (-p.x - p.y) * 0.70710678;
  float lie = -dot(turfLay(p), view);
  if (mowing > 0.5 && mowing < 1.5 && turfSquare(a, b) >= 0.0) lie = lie * 0.8 + laidBy(p.y, 4.6) * (0.45 + 0.55 * abs(view.x)) * 0.8;
  return lie;
}
vec3 turfColor(vec2 p, vec3 toEye) {
  vec4 near = textureLod(detailMap, p * 0.42, 0.0);
  vec4 mid = textureLod(detailMap, p * 0.083 + 0.31, 0.0);
  vec4 wide = textureLod(detailMap, p * 0.011 + 0.17, 0.0);
  float a = (p.x - p.y) * 0.70710678, b = (-p.x - p.y) * 0.70710678;
  vec2 view = normalize(toEye.xz + 1e-4);
  float lie = turfLie(p, view);
  vec3 grass = vec3(0.040, 0.084, 0.013);
  grass *= 1.0 + (near.g - 0.5) * 0.20 + (mid.g - 0.5) * 0.16 + (wide.b - 0.5) * 0.16;
  float dry = smoothstep(0.60, 0.82, mid.b * 0.55 + near.b * 0.5) * 0.22;
  float posts = min(min(length((p - vec2(0.0, -96.0)) * vec2(0.8, 1.2)), length((vec2(abs(p.x), p.y) - vec2(44.0, -73.0)) * vec2(0.8, 1.2))), 9.0);
  dry += (1.0 - smoothstep(0.4, 3.2, posts + (mid.b - 0.5) * 3.0)) * 0.55;
  dry += (1.0 - smoothstep(0.0, 0.7, turfEdge(p) + (near.g - 0.5) * 0.7)) * 0.4;
  grass = mix(grass, grass * vec3(1.75, 1.28, 0.95), clamp(dry, 0.0, 0.75));
  grass *= vec3(1.0) + lie * vec3(0.33, 0.27, 0.36);
  vec2 went;
  grass *= 1.0 + ${PALER} * trailPress(p, went) * clamp(near.g * 2.4 - 0.7, 0.1, 1.0);
  float side = p.x < 0.0 ? -1.0 : 1.0;
  vec2 at = vec2(side * (max(a, b) - ${f(FIELD_LOGO.along)}), min(a, b) + ${f(FIELD_LOGO.outside)}) / ${f(FIELD_LOGO.size)};
  if (max(abs(at.x), abs(at.y)) < 0.5) {
    vec4 logo = textureLod(logoMap, (at + vec2(1.0 + side * 0.5, 0.5)) * vec2(0.5, 1.0), 0.0);
    grass = mix(grass, logo.rgb * (1.0 + 0.22 * lie), logo.a * 0.75);
  }
  float soaked = clamp(pow(wetness, 0.6) * (0.74 + 0.5 * mid.b), 0.0, 1.0) * step(0.001, wetness);
  grass *= mix(vec3(1.0), vec3(0.72, 0.78, 0.7), soaked);
  // The foul lines go on over the grass, and the coaches' boxes are painted on it.
  float painted = max(step(abs(b - 0.051), 0.051) * step(0.0, a), step(abs(a - 0.051), 0.051) * step(0.0, b));
  vec2 coach = b < a ? vec2(a, -b) : vec2(b, -a);
  float across = max(step(abs(coach.x - 18.6), 0.045), step(abs(coach.x - 24.7), 0.045)) * step(4.6, coach.y) * step(coach.y, 6.4);
  painted = max(painted, max(across, step(abs(coach.y - 4.6), 0.045) * step(18.6, coach.x) * step(coach.x, 24.7)));
  return mix(grass, vec3(0.62, 0.61, 0.58), painted * 0.85);
}
`;
