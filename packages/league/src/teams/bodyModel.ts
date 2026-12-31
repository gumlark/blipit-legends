import anatomy from "./anatomy.json" with { type: "json" };

/** SI units except for roster heights (cm) and anatomical stops (degrees).
 * Each limb fraction is for one side. See docs/teams-and-stats.md for sources. */
export const ANATOMY = anatomy;
export type BodyJoint = keyof typeof anatomy.joints;

export interface BodyDimensions {
  heightCm: number;
  weightKg: number;
  bulk: number;
  softness: number;
}

const muscleBuild = (bulk: number, softness: number) => bulk - 2 * Math.max(0, bulk) * softness;

/** Inputs are the bounded, locked roster measurements, before equipment.
 * Preserve the order of operations used by the support solver. */
export function measureBody({ heightCm, weightKg, bulk, softness }: BodyDimensions) {
  const { reference, build, mass, frame } = anatomy;
  const size = heightCm / reference.heightCm;
  const width = Math.max(
    build.minWidth * size,
    Math.min(build.maxWidth * size, Math.sqrt(weightKg / reference.weightKg / size)),
  );
  const muscle = muscleBuild(bulk, softness);
  // Transfer up to two percent from the waist to both pairs of proximal limbs.
  const shift = build.shift * muscle;
  const limb = 1 + shift / (2 * (mass.thigh + mass.upper));
  const waist = mass.waist - shift;
  const breadth = size * (1 + build.frame * bulk);
  return {
    size,
    width,
    limb,
    waist,
    waistWidth: width * Math.sqrt(waist / mass.waist),
    frame: breadth,
    hipOffset: frame.hipM * breadth,
    shoulderOffset: frame.shoulderM * breadth,
  };
}

/** One half of the waist at each end. Hands and feet move with the distal links. */
export function fallSegments(body: BodyDimensions) {
  const { mass, fall } = anatomy;
  const { waist, limb } = measureBody(body);
  const kg = body.weightKg;
  return {
    pelvis: kg * (mass.pelvis + waist * fall.pelvisWaist),
    chest: kg * (mass.chest + waist * (1 - fall.pelvisWaist)),
    head: kg * mass.head,
    upperarm: kg * mass.upper * limb,
    forearm: kg * (mass.fore + mass.hand),
    thigh: kg * mass.thigh * limb,
    shin: kg * (mass.shank + mass.foot),
  };
}

const leanMass = ({ weightKg, softness }: BodyDimensions) =>
  weightKg * (anatomy.composition.leanAtZero - anatomy.composition.leanLoss * softness);

/** Estimated kilograms before equipment. Both sides share the figures
 * for one limb. The head includes the neck. See docs/teams-and-stats.md.
 * A solver may let only a fraction of each tissue move on its own. */
export function bodyComposition(body: BodyDimensions) {
  const { composition: c, mass } = anatomy;
  const { weightKg: kg, bulk, softness } = body;
  const { pelvis, chest, head, upperarm, thigh } = fallSegments(body);
  const lean = leanMass(body);
  const fat = kg - lean;
  const build = muscleBuild(bulk, softness);
  const muscle = lean * (c.muscleOfLean + c.buildAdjustment * build);
  const arm = (muscle * c.armsOfMuscle) / 2;
  const leg = (muscle * c.legsOfMuscle) / 2;
  const trunk = muscle - 2 * (arm + leg);

  // Spread each region's muscle in proportion to its parts. Spread fat
  // over what remains. The residual includes bone, organs and other tissue.
  const share = fat / (kg - muscle);
  const part = (total: number, fraction: number) => {
    const contractile = total * fraction;
    const adipose = (total - contractile) * share;
    return { total, muscle: contractile, fat: adipose, other: total - contractile - adipose };
  };
  const upper = arm / (upperarm + kg * (mass.fore + mass.hand));
  const lower = leg / (thigh + kg * (mass.shank + mass.foot));
  const middle = trunk / (pelvis + chest);
  return {
    total: kg,
    fat,
    muscle,
    other: lean - muscle,
    parts: {
      pelvis: part(pelvis, middle),
      chest: part(chest, middle),
      head: part(head, 0),
      upperarm: part(upperarm, upper),
      forearm: part(kg * mass.fore, upper),
      hand: part(kg * mass.hand, upper),
      thigh: part(thigh, lower),
      shin: part(kg * mass.shank, lower),
      foot: part(kg * mass.foot, lower),
    },
  };
}

/** Estimated moment relative to a 95 kg reference athlete. Muscle cross-section
 * scales with lean mass to the power of 2/3. The moment arm scales with height.
 * Applied only to the active resistance in a fall. */
export function braceStrength(body: BodyDimensions): number {
  const { heightCm } = body;
  const lean = leanMass(body);
  const { torqueKg, heightCm: referenceHeight } = anatomy.reference;
  return Math.cbrt(lean / (torqueKg * 0.88)) ** 2 * (heightCm / referenceHeight);
}

/** Limit active joint effort, in N m. Shortening reduces available torque.
 * During lengthening the fall can resist up to the holding capacity. Gains,
 * relaxation after impact and the pitcher's timing belong to each controller. */
export function braceTorque(
  name: BodyJoint,
  demandNm: number,
  relativeRadSec: number,
  strength: number,
): number {
  const { positiveNm, negativeNm, zeroRadSec } = anatomy.joints[name];
  const capacity = demandNm < 0 ? negativeNm : positiveNm;
  const fraction =
    demandNm * relativeRadSec > 0 ? Math.max(0, 1 - Math.abs(relativeRadSec) / zeroRadSec) : 1;
  return Math.sign(demandNm) * Math.min(Math.abs(demandNm), strength * capacity * fraction);
}
