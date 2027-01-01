"""A batter as bones, joints, muscles, fingers and a bat, for MuJoCo.

Trial for `_bmad-output/planning-artifacts/one-physics-world/the-swing.md`, story 18.68. Always a
right-handed hitter: a left-handed one is the same body in a mirror.

Frame of the drawn batter: facing home plate along +z, the pitcher toward +x, y up, metres.
"""

import json
import math
from pathlib import Path

import mujoco
import numpy as np
from hitter_anatomy import BLADE, MUSCLE, REFERENCE, segment_shares

DEG = math.pi / 180
REST = json.loads(
    (
        Path(__file__).parents[3] / "packages/scene3d/src/motion/skeletonRest.json"
    ).read_text()
)["bones"]

# Limb centers and inertia radii retain the rounded trial values for the fitted model.
ALONG = {"upper": 0.577, "fore": 0.457, "thigh": 0.41, "shank": 0.446}
ROUND = {
    "upper": (0.28, 0.158), "fore": (0.27, 0.121), "thigh": (0.33, 0.149), "shank": (0.25, 0.103),
}  # fmt: skip

# The game's own bat (packages/engine/src/physics/impact.ts).
BAT = {"length": 0.86, "mass": 0.88, "balance": 0.58, "knobInertia": 0.346}
SWEET = BAT["length"] - 6 * 0.0254
BAT_ACROSS = BAT["knobInertia"] - BAT["mass"] * BAT["balance"] ** 2
BAT_ALONG = BAT["mass"] * 0.0231**2
HANDLE = 0.0125
# Batting gloves on a taped or tarred handle.
GRIP_FRICTION = 0.9

# Newton metres a strong 95 kg athlete gives at most (toward plus, toward minus of the joint), and
# radians a second at which nothing is left. Trunk: elite athletes hold 4.2 to 5.2 newton metres a
# kilogram bending back and 2.2 forward. The rest are estimates from strength tests of men; the
# sums that can be compared (ground forces, turning speeds) are checked against measured hitters.
# The shared moment references and the extra swing joints are mapped in hitter_anatomy.py.
# How far healthy joints go (AAOS). Beyond that bone and ligament push back.
RANGE = {
    "waist_turn": (-55, 55), "waist_bend": (-35, 70), "waist_side": (-45, 45),
    "neck_turn": (-85, 85), "neck_bend": (-55, 55), "neck_side": (-45, 45),
    "hip_flex": (-25, 120), "hip_out": (-30, 55), "hip_turn": (-45, 50),
    "knee": (0, 140), "ankle": (-50, 25), "ankle_roll": (-35, 20), "toe": (-25, 70),
    "blade_fwd": (-28, 32), "blade_up": (-12, 40),
    "lead_plane": (-40, 140), "lead_lift": (0, 160), "lead_turn": (-110, 110),
    "rear_plane": (-55, 130), "rear_lift": (0, 150), "rear_turn": (-125, 110),
    "elbow": (2, 145), "forearm": (0, 165), "wrist": (-70, 80), "wrist_side": (-20, 35),
}  # fmt: skip
# Newton metres a radian and a radian a second with which a tensed joint keeps its place.
FIRM = {
    "waist": (2200, 60), "neck": (120, 5), "hip": (1600, 45), "knee": (1300, 32), "ankle": (700, 14),
    "toe": (80, 2), "blade": (1500, 30), "lead": (700, 12), "rear": (700, 12), "elbow": (500, 7),
    "forearm": (70, 0.8), "wrist": (110, 1.2),
}  # fmt: skip

DIGITS = ["index", "middle", "ring", "pinky"]
# Shares of the hand's length, right hand, from the middle of the palm: packages/engine hand.ts.
FINGERS = {
    "index": ((-0.137, 0.24, 0), (0.215, 0.121, 0.106), 0.045),
    "middle": ((-0.016, 0.25, 0), (0.24, 0.142, 0.115), 0.046),
    "ring": ((0.097, 0.23, 0), (0.223, 0.139, 0.115), 0.043),
    "pinky": ((0.2, 0.18, 0), (0.176, 0.098, 0.106), 0.037),
}
THUMB = ((-0.13, -0.18, -0.06), (0.249, 0.17, 0.137), 0.055)
# Shares of the grip that each finger gives, and how a finger's pull goes over its three joints.
SHARE = {"index": 0.25, "middle": 0.34, "ring": 0.24, "pinky": 0.17}
WRIST_AT = -0.253
# Newtons a strong ballplayer's hand squeezes with: 65 kg on the dynamometer (213 pitchers, 2022).
GRIP = 640


def num(*v):
    return " ".join(f"{x:.6g}" for x in v)


def at(name, scale):
    return np.array(REST[name]["position"]) * scale


class Hitter:
    """One hitter: how tall and heavy, and how strong for his weight."""

    def __init__(
        self,
        cm=186,
        kg=95,
        strong=1.0,
        fingers=True,
        step=0.0005,
        *,
        bulk=0.0,
        softness=0.0,
    ):
        self.cm, self.kg, self.strong, self.fingers = cm, kg, strong, fingers
        self.bulk, self.softness = bulk, softness
        self.mass = segment_shares(bulk, softness)
        # Keep the XML of existing neutral fits reproducible. Rounding redistributed
        # masses separately can add weight, especially across two thighs and arms.
        self._mass_text = num if bulk == 0 else str
        self.scale = cm / REFERENCE["heightCm"]
        self.hand = cm / 100 * 0.108
        self.muscles = []
        self.step = step
        self.xml = self.build()
        self.model = mujoco.MjModel.from_xml_string(self.xml)

    def without_fingers(self):
        """Use the same player for the joint chain, which omits the finger joints."""
        if not self.fingers:
            return self
        return Hitter(
            self.cm,
            self.kg,
            self.strong,
            fingers=False,
            bulk=self.bulk,
            softness=self.softness,
        )

    # Strength grows with weight, and with the length of the levers.
    def torque(self, kind):
        k = self.strong * (self.kg / REFERENCE["torqueKg"]) * (self.cm / 186)
        plus, minus, fades = MUSCLE[kind]
        return plus * k, minus * k, fades

    def joint(self, kind, axis, side="", armature=0.004):
        name = f"{kind}{side}"
        lo, hi = RANGE[kind]
        self.muscles.append((name, kind))
        return (
            f'<joint name="{name}" type="hinge" axis="{num(*axis)}" range="{lo} {hi}" '
            f'armature="{armature}" damping="0.1"/>'
        )

    def limb(self, part, long, down=True):
        m = self.kg * self.mass[part]
        across, along = ROUND[part]
        i, a = m * (long * across) ** 2, m * (long * along) ** 2
        y = -long * ALONG[part]
        return (
            f'<inertial pos="0 {num(y)} 0" mass="{self._mass_text(m)}" diaginertia="{num(i, a, i)}"/>'
            f'<geom type="capsule" fromto="0 0 0 0 {num(-long)} 0" size="{0.05 if part in ("thigh",) else 0.035}" '
            'class="bone"/>'
        )

    def digit(self, name, side, x):
        """A finger: three hinges, and the pull of one tendon over all of them."""
        root, long, thick = FINGERS[name] if name != "thumb" else THUMB
        L = self.hand
        root = (x * root[0] * L, (root[1] - WRIST_AT) * L, root[2] * L)
        r = thick * L * 0.92
        m = self.kg * self.mass["hand"] * 0.02
        out, end = "", ""
        limits = [(-10, 95), (0, 110), (0, 80)]
        for n, share in enumerate(long):
            l = share * L
            pos = num(*root) if n == 0 else f"0 {num(long[n - 1] * L)} 0"
            turn = ""
            axis = "-1 0 0"
            if n == 0:
                # Round a slanting handle the fingers lean to the little finger's side.
                turn = f' euler="0 0 {num(-15 * x)}"'
            if name == "thumb":
                # It points to the side and forward of the palm, and bends across it.
                limits = [(-20, 15), (0, 45), (0, 55)]
                if n == 0:
                    d = np.array([-0.3 * x, 0.65, -0.7])
                    d /= np.linalg.norm(d)
                    b = np.array([1.0, 0, 0]) - d * d[0]
                    b /= np.linalg.norm(b)
                    # x axis: what it bends about; y axis: along the bone.
                    turn = f' xyaxes="{num(*b, *d)}"'
                axis = "1 0 0"
            lo, hi = limits[n]
            i = m * l * l / 6
            out += (
                f'<body name="{name}{n}{side}" pos="{pos}"{turn}>'
                f'<joint name="{name}{n}{side}" type="hinge" axis="{axis}" range="{lo} {hi}" '
                'armature="0.00004" damping="0.012" stiffness="0.02" class="finger"/>'
                f'<inertial pos="0 {num(l / 2)} 0" mass="{self._mass_text(m)}" diaginertia="{num(i, i / 3, i)}"/>'
                f'<geom name="{name}{n}{side}" type="capsule" fromto="0 0 0 0 {num(l)} 0" '
                f'size="{num(r)}" class="skin"/>'
            )
            end += "</body>"
        return out + end

    def arm(self, side):
        s, x = self.scale, 1 if side == "_l" else -1
        up = np.linalg.norm(at(f"lowerarm{side}", s) - at(f"upperarm{side}", s))
        fo = np.linalg.norm(at(f"hand{side}", s) - at(f"lowerarm{side}", s))
        neck = at("spine_02", s)
        collar = at(f"clavicle{side}", s) - neck
        shoulder = at(f"upperarm{side}", s) - at(f"clavicle{side}", s)
        lead = side == "_l"
        if lead:
            joints = (
                self.joint("lead_plane", (0, -1, 0))
                + self.joint("lead_lift", (0, 0, 1))
                + self.joint("lead_turn", (0, 1, 0))
            )
        else:
            joints = (
                self.joint("rear_plane", (0, 1, 0))
                + self.joint("rear_lift", (0, 0, -1))
                + self.joint("rear_turn", (0, 1, 0))
            )
        hm = self.kg * self.mass["hand"] * (0.7 if self.fingers else 1)
        L = self.hand
        digits = ""
        if self.fingers:
            digits = "".join(self.digit(d, side, -x) for d in [*DIGITS, "thumb"])
        # In the hand's own frame: fingers along +y, the palm looks to -z, a right thumb is at -x.
        palm_y = -WRIST_AT * L
        hand = (
            f'<body name="hand{side}" pos="0 {num(-fo)} 0" quat="0 1 0 0">'
            + self.joint("wrist", (-1, 0, 0), side, 0.001).replace(
                'axis="-1 0 0"', 'axis="-1 0 0"'
            )
            + self.joint("wrist_side", (0, 0, x), side, 0.001)
            + f'<inertial pos="0 {num(0.4 * L)} {num(-0.05 * L)}" mass="{self._mass_text(hm)}" '
            f'diaginertia="{num(hm * 0.0025, hm * 0.0010, hm * 0.0030)}"/>'
            f'<geom name="palm{side}" type="box" pos="0 {num(palm_y)} 0" '
            f'size="{num(0.2 * L, 0.24 * L, 0.07 * L)}" class="skin"/>'
            f'<site name="wrist{side}" pos="0 0 0"/><site name="knuckles{side}" pos="0 0.1 0"/>'
            f'<site name="palmside{side}" pos="0 0 -0.1"/>'
            f'<site name="hold{side}" pos="0 0.088 -0.03"/>' + digits + "</body>"
        )
        return (
            f'<body name="blade{side}" pos="{num(*collar)}">'
            + self.joint("blade_fwd", (0, -x, 0), side)
            + self.joint("blade_up", (0, 0, x), side)
            + f'<inertial pos="{num(*(shoulder * 0.7))}" mass="{self._mass_text(self.kg * BLADE)}" '
            'diaginertia="0.006 0.006 0.006"/>'
            f'<geom type="capsule" fromto="0 0 0 {num(*shoulder)}" size="0.02" class="bone"/>'
            f'<body name="upper{side}" pos="{num(*shoulder)}">'
            + joints
            + f'<site name="shoulder{side}"/>'
            + self.limb("upper", up)
            + f'<body name="fore{side}" pos="0 {num(-up)} 0">'
            + self.joint("elbow", (-1, 0, 0), side)
            + f'<site name="elbow{side}"/>'
            + f'<inertial pos="0 {num(-fo * 0.3)} 0" mass="{self._mass_text(self.kg * self.mass["fore"] * 0.6)}" '
            f'diaginertia="{num(0.0035 * s, 0.0008, 0.0035 * s)}"/>'
            f'<geom type="capsule" fromto="0 0 0 0 {num(-fo)} 0" size="0.032" class="bone"/>'
            f'<body name="roll{side}">'
            + self.joint("forearm", (0, -x, 0), side, 0.002)
            + f'<inertial pos="0 {num(-fo * 0.68)} 0" mass="{self._mass_text(self.kg * self.mass["fore"] * 0.4)}" '
            f'diaginertia="{num(0.0022 * s, 0.0005, 0.0022 * s)}"/>'
            + hand
            + "</body></body></body></body>"
        )

    def leg(self, side):
        s, x = self.scale, 1 if side == "_l" else -1
        th = np.linalg.norm(at(f"calf{side}", s) - at(f"thigh{side}", s))
        sh = np.linalg.norm(at(f"foot{side}", s) - at(f"calf{side}", s))
        hip = at(f"thigh{side}", s) - at("pelvis", s)
        fm = self.kg * self.mass["foot"]
        up, ball = 0.093 * s, 0.1316 * s
        low = 0.0267 * s
        pad = lambda n, px, pz, py: (
            f'<geom name="{n}{side}" type="sphere" pos="{num(px, py, pz)}" size="{num(0.02)}" class="sole"/>'
        )
        sole = -up + 0.02
        return (
            f'<body name="thigh{side}" pos="{num(*hip)}">'
            + self.joint("hip_flex", (-1, 0, 0), side)
            + self.joint("hip_out", (0, 0, x), side)
            + self.joint("hip_turn", (0, x, 0), side)
            + f'<site name="hip{side}"/>'
            + self.limb("thigh", th)
            + f'<body name="shank{side}" pos="0 {num(-th)} 0">'
            + self.joint("knee", (1, 0, 0), side)
            + f'<site name="knee{side}"/>'
            + self.limb("shank", sh)
            + f'<body name="foot{side}" pos="0 {num(-sh)} 0">'
            + self.joint("ankle", (-1, 0, 0), side)
            + self.joint("ankle_roll", (0, 0, x), side)
            + f'<site name="ankle{side}"/>'
            + f'<inertial pos="0 {num(-0.045 * s)} {num(0.04 * s)}" mass="{self._mass_text(fm * 0.8)}" '
            'diaginertia="0.004 0.0045 0.0012"/>'
            + f'<geom type="capsule" fromto="0 {num(-0.04)} {num(-0.03)} 0 {num(low - up)} {num(ball)}" size="0.025" class="bone"/>'
            + pad("heelin", -0.02 * x, -0.045, sole)
            + pad("heelout", 0.025 * x, -0.045, sole)
            + pad("ballin", -0.035 * x, ball, sole)
            + pad("ballout", 0.045 * x, ball - 0.02, sole)
            + f'<body name="toes{side}" pos="0 {num(low - up)} {num(ball)}">'
            + self.joint("toe", (-1, 0, 0), side, 0.002)
            + f'<site name="ball{side}"/><inertial pos="0 0 0.03" mass="{self._mass_text(fm * 0.2)}" diaginertia="0.0003 0.0003 0.0002"/>'
            + f'<geom name="tiptoe{side}" type="capsule" fromto="{num(-0.03)} {num(0.018 - low)} 0.06 {num(0.03)} {num(0.018 - low)} 0.055" size="0.018" class="sole"/>'
            + "</body></body></body></body>"
        )

    def build(self):
        s, kg = self.scale, self.kg
        waist = at("spine_02", s) - at("pelvis", s)
        neck = at("neck_01", s) - at("spine_02", s)
        chest_m, waist_m = (
            kg * (self.mass["chest"] - 2 * BLADE),
            kg * self.mass["waist"],
        )
        r = kg / 95 * s * s
        torso = (
            f'<body name="chest" pos="{num(*waist)}">'
            + self.joint("waist_turn", (0, 1, 0), armature=0.01)
            + self.joint("waist_bend", (1, 0, 0), armature=0.01)
            + self.joint("waist_side", (0, 0, 1), armature=0.01)
            + f'<inertial pos="0 {num(0.2 * s)} 0" mass="{self._mass_text(chest_m + waist_m * 0.6)}" '
            f'diaginertia="{num(0.62 * r, 0.34 * r, 0.7 * r)}"/>'
            f'<geom type="ellipsoid" pos="0 {num(0.2 * s)} 0" size="0.17 0.24 0.115" class="bone"/>'
            f'<site name="waist"/><site name="neck" pos="{num(*neck)}"/>'
            f'<body name="head" pos="{num(*neck)}">'
            + self.joint("neck_turn", (0, 1, 0))
            + self.joint("neck_bend", (1, 0, 0))
            + self.joint("neck_side", (0, 0, 1))
            + f'<inertial pos="0 {num(0.13 * s)} 0.03" mass="{self._mass_text(kg * self.mass["head"])}" diaginertia="{num(0.028 * r, 0.018 * r, 0.029 * r)}"/>'
            f'<geom type="ellipsoid" pos="0 {num(0.15 * s)} 0.03" size="0.08 0.12 0.1" class="bone"/></body>'
            + self.arm("_l")
            + self.arm("_r")
            + "</body>"
        )
        pelvis = (
            '<body name="pelvis"><freejoint name="root"/>'
            f'<inertial pos="0 {num(0.0 * s)} 0" mass="{self._mass_text(kg * self.mass["pelvis"] + waist_m * 0.4)}" '
            f'diaginertia="{num(0.16 * r, 0.17 * r, 0.18 * r)}"/><site name="pelvis"/>'
            f'<geom type="ellipsoid" pos="0 0.02 0" size="0.16 0.1 0.11" class="bone"/>'
            + torso
            + self.leg("_l")
            + self.leg("_r")
            + "</body>"
        )
        b = BAT
        c = b["balance"]
        # The knob end is at y = 0 of the bat's own frame, the barrel along +y.
        bat = (
            '<body name="bat"><freejoint name="bat"/>'
            f'<inertial pos="0 {c} 0" mass="{b["mass"]}" diaginertia="{num(BAT_ACROSS, BAT_ALONG, BAT_ACROSS)}"/>'
            f'<geom name="handle" type="capsule" fromto="0 0.012 0 0 0.36 0" size="{HANDLE}" class="wood"/>'
            '<geom name="knob" type="cylinder" fromto="0 0 0 0 0.016 0" size="0.0245" class="wood"/>'
            '<geom type="capsule" fromto="0 0.36 0 0 0.56 0" size="0.02" class="bone"/>'
            '<geom type="capsule" fromto="0 0.56 0 0 0.827 0" size="0.033" class="bone"/>'
            f'<site name="sweet" pos="0 {num(SWEET)} 0"/><site name="knob"/><site name="tip" pos="0 0.86 0"/>'
            '<site name="low" pos="0 0.07 0"/><site name="high" pos="0 0.16 0"/></body>'
        )
        tendons, pulls, pairs, holds = "", "", "", ""
        if self.fingers:
            for side in ("_l", "_r"):
                for d in [*DIGITS, "thumb"]:
                    coef = (1.0, 0.75, 0.42) if d != "thumb" else (1.0, 0.7, 0.4)
                    tendons += (
                        f'<fixed name="{d}{side}">'
                        + "".join(
                            f'<joint joint="{d}{n}{side}" coef="{k}"/>'
                            for n, k in enumerate(coef)
                        )
                        + "</fixed>"
                    )
                    pulls += f'<motor name="{d}{side}" tendon="{d}{side}" ctrllimited="true" ctrlrange="-2 40"/>'
                    for n in range(3):
                        for wood in ("handle", "knob"):
                            pairs += self.pair(f"{d}{n}{side}", wood)
                for wood in ("handle", "knob"):
                    pairs += self.pair(f"palm{side}", wood)
        else:
            for side, _ in (("_l", 0), ("_r", 0)):
                holds += (
                    f'<weld name="hold{side}" body1="hand{side}" body2="bat" active="false" '
                    'solref="0.004 1" solimp="0.95 0.99 0.001"/>'
                )
        moves = "".join(f'<motor name="{n}" joint="{n}"/>' for n, _ in self.muscles)
        return f"""<mujoco model="hitter">
<compiler angle="degree" autolimits="true" inertiafromgeom="false" balanceinertia="true"/>
<option timestep="{self.step}" gravity="0 -9.81 0" integrator="implicitfast" cone="elliptic" impratio="{100 if self.fingers else 10}" iterations="30"/>
<size memory="40M"/>
<visual><global offwidth="1920" offheight="1080"/></visual>
<default>
<joint solreflimit="0.008 1" solimplimit="0.8 0.98 0.05"/>
<default class="bone"><geom contype="0" conaffinity="0" rgba="0.85 0.83 0.78 1"/></default>
<default class="skin"><geom contype="0" conaffinity="0" rgba="0.9 0.7 0.6 1"/></default>
<default class="wood"><geom contype="0" conaffinity="0" rgba="0.72 0.5 0.28 1"/></default>
<default class="sole"><geom contype="1" conaffinity="2" condim="4" friction="1.1 0.02 0.001" solref="0.006 1" rgba="0.2 0.2 0.25 1"/></default>
<default class="finger"><joint solreflimit="0.006 1" solimplimit="0.9 0.99 0.02"/></default>
</default>
<worldbody>
<geom name="ground" type="plane" zaxis="0 1 0" size="60 60 0.1" contype="2" conaffinity="1" rgba="0.5 0.42 0.33 1"/>
{pelvis}{bat}
</worldbody>
<contact>{pairs}</contact>
<equality>{holds}</equality>
<tendon>{tendons}</tendon>
<actuator>{moves}{pulls}</actuator>
</mujoco>"""

    @staticmethod
    def pair(a, b):
        return (
            f'<pair geom1="{a}" geom2="{b}" condim="4" friction="{GRIP_FRICTION} {GRIP_FRICTION} 0.004 0.0001 0.0001" '
            'solref="0.003 1" solimp="0.85 0.97 0.002"/>'
        )


if __name__ == "__main__":
    h = Hitter()
    m = h.model
    print(
        "nv", m.nv, "nu", m.nu, "kg", m.body_mass.sum() - BAT["mass"], "pairs", m.npair
    )
    d = mujoco.MjData(m)
    import time

    d.qpos[1] = 1.0
    t = time.time()
    mujoco.mj_step(m, d, 500)
    print("us a step", (time.time() - t) / 500 * 1e6)
