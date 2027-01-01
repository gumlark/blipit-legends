"""Anatomy v1 in the powered hitter's joint frames and mass grouping."""

import json
from pathlib import Path

ANATOMY = json.loads(
    (
        Path(__file__).resolve().parents[3] / "packages/league/src/teams/anatomy.json"
    ).read_text()
)
if ANATOMY["version"] != 1:
    raise ValueError(
        "Check swing mass, joint axes and torque mappings for this anatomy version"
    )

REFERENCE = ANATOMY["reference"]
# Each shoulder blade moves independently. Its mass comes out of the chest.
BLADE = ANATOMY["throw"]["blade"]


def segment_shares(bulk, softness):
    """Apply the game's measureBody transfer to one pair of arms and one pair of legs."""
    if not (-1 <= bulk <= 1 and 0 <= softness <= 0.8):
        raise ValueError("Expected bulk in [-1, 1] and softness in [0, 0.8]")
    mass = ANATOMY["mass"]
    shift = ANATOMY["build"]["shift"] * (bulk - 2 * max(0, bulk) * softness)
    limb = 1 + shift / (2 * (mass["thigh"] + mass["upper"]))
    return {
        **mass,
        "waist": mass["waist"] - shift,
        "upper": mass["upper"] * limb,
        "thigh": mass["thigh"] * limb,
    }


def effort(name, reverse=False):
    """Positive and negative moments (N m) and the unloaded shortening speed (rad/s)."""
    ref = ANATOMY["joints"][name]
    plus, minus = ref["positiveNm"], ref["negativeNm"]
    if reverse:
        plus, minus = minus, plus
    return plus, minus, ref["zeroRadSec"]


# In the right-handed reference both upper arms turn on local +y. The rear arm
# therefore uses the opposite sign for internal rotation. Left hitters mirror once.
MUSCLE = {
    "waist_turn": effort("turn"),
    "waist_bend": effort("bend"),
    "waist_side": effort("side"),
    "neck_turn": effort("neckTurn"),
    "neck_bend": effort("neckBend"),
    "neck_side": effort("neckSide"),
    "hip_flex": effort("hip"),
    "hip_out": effort("hipOut"),
    "hip_turn": effort("hipTurn"),
    "knee": effort("knee"),
    "ankle": effort("ankle"),
    "lead_plane": effort("shoulder"),
    "lead_lift": effort("lift"),
    "lead_turn": effort("armTurn"),
    "rear_plane": effort("shoulder"),
    "rear_lift": effort("lift"),
    "rear_turn": effort("armTurn", reverse=True),
    "elbow": effort("elbow"),
    "wrist": effort("wrist"),
    # Additional degrees of freedom in this solver.
    "ankle_roll": (50, 50, 22),
    "toe": (40, 40, 30),
    "blade_fwd": (130, 130, 16),
    "blade_up": (130, 130, 16),
    "forearm": (18, 18, 50),
    "wrist_side": (26, 26, 40),
}
