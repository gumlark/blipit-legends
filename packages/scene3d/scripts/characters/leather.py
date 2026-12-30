"""Soft leather: how a glove hangs on the jointed fingers inside it, and how far they open and shut it.

A glove is worn on the same joints as a bare hand (`thumb_1` to `pinky_3` in rig.json). Everything is
in the frame of the left hand (see `equipment.Hand`), in metres and degrees. `gloves.json` hands the
joints' turns to the renderer, from wide open to shut around a ball. A glove as modeled lies between.
"""

import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from athlete import REST
from part import ZONES
from scipy.cluster.vq import kmeans2
from scipy.spatial.transform import Rotation

RIG = REST.parents[1] / "renderer/characters/rig.json"
OUT = RIG.with_name("gloves.json")
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
JOINTS = [f"{finger}_{k}" for finger in FINGERS for k in (1, 2, 3)]
# The line that a pocket folds along, from the heel up to the web. The thumb and the fingers turn
# around it from either side, and the fingers also curl.
FOLD = np.array([-0.25, 0.95, 0.20]) / np.linalg.norm([-0.25, 0.95, 0.20])
CURL = np.array([1.0, 0.0, 0.0])
# Where along a finger of leather each joint takes over: 0 at its root, 1 at its tip.
KNUCKLES = 0.22, 0.50, 0.75
WEB = 0.5  # how much of the web's middle stays with the palm


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def along(p, line):
    """How far each point is from a line of straight pieces, and how far along it that is, 0 to 1."""
    line = np.asarray(line, float)
    best, at, run = np.full(len(p), np.inf), np.zeros(len(p)), 0.0
    for a, b in zip(line[:-1], line[1:]):
        size = np.linalg.norm(b - a)
        t = np.clip((p - a) @ (b - a) / size**2, 0, 1)
        d = np.linalg.norm(p - (a + t[:, None] * (b - a)), axis=1)
        nearer = d < best
        best[nearer], at[nearer] = d[nearer], (run + t * size)[nearer]
        run += size
    return best, at / run


def hang(p, stalls, power, soft):
    """Share of the palm and of each joint in every point. `stalls` are the leather fingers' middles."""
    ways = [along(p, stalls[finger]) for finger in FINGERS]
    share = np.stack([1 / (d + soft) ** power for d, _ in ways], 1)
    share /= share.sum(1, keepdims=True)
    w = np.zeros((len(p), 1 + len(JOINTS)))
    for i, (_, at) in enumerate(ways):
        first = step(at, KNUCKLES[0] - 0.20, KNUCKLES[0] + 0.20)
        second, third = (step(at, k - 0.15, k + 0.15) for k in KNUCKLES[1:])
        w[:, 1 + 3 * i] = share[:, i] * first * (1 - second)
        w[:, 2 + 3 * i] = share[:, i] * second * (1 - third)
        w[:, 3 + 3 * i] = share[:, i] * third
    # The middle of the web is where a glove folds: it stays behind while both sides come together.
    web = 4 * w[:, 1:4].sum(1) * w[:, 4:].sum(1)
    w *= 1 - WEB * web[:, None]
    w[:, 0] = 1 - w.sum(1)
    return w


def turns(thumb, curls, folds):
    """Each joint's turn as a rotation vector: the thumb around the fold, fingers curled and folded."""
    out = np.zeros((len(FINGERS), 3, 3))
    out[0] = FOLD * np.array(thumb, float)[:, None]
    out[1:] = CURL * np.array(curls, float)[..., None] - FOLD * np.array(folds, float)[..., None]
    return out


def joints(hand):
    """Places of the finger joints in the frame of the hand."""
    at = {h["name"]: h["position"] for h in json.loads(RIG.read_text())["helpers"]}
    return np.array([(np.array(at[f"{name}_l"]) - hand.origin) @ hand.axes.T for name in JOINTS])


def fold(p, w, at, turned):
    """Moves leather as the renderer does: every joint carries its share."""
    out = w[:, :1] * p
    for i in range(len(FINGERS)):
        whole, shift = np.eye(3), np.zeros(3)
        for k in range(3):
            j = 3 * i + k
            own = Rotation.from_rotvec(np.radians(turned[i, k])).as_matrix()
            shift, whole = whole @ (at[j] - own @ at[j]) + shift, whole @ own
            out += w[:, 1 + j : 2 + j] * (p @ whole.T + shift)
    return out


def on_bones(w, names):
    """The same shares, in columns for all bones of the rig."""
    out = np.zeros((len(w), len(names)))
    for k, name in enumerate(["hand", *JOINTS]):
        out[:, names.index(f"{name}_l")] = w[:, k]
    return out


# How wide each joint opens, compared with the leather as modeled, and where the fingers would pull it
# if no leather and no ball were in the way. They never get there: `fold.mjs` has Rapier stop them.
POSES = {
    "field": {
        "open": turns((-20, -6, -2), [(-9, -5, -4), (-8, -5, -4), (-8, -5, -4), (-6, -5, -4)], [(0, 0, 0), (-4, 0, 0), (-9, -3, 0), (-17, -6, 0)]),
        "pull": turns((24, 10, 6), [(14, 20, 20), (17, 24, 24), (17, 24, 24), (10, 17, 20)], [(10, 7, 7), (24, 14, 10), (41, 17, 14), (54, 20, 14)]),
    },
    "mitt": {
        "open": turns((-20, -6, -2), [(-6, -5, -5), (-6, -5, -5), (-6, -5, -5), (-4, -5, -5)], [(0, 0, 0), (-5, -2, 0), (-10, -4, -2), (-16, -6, -3)]),
        "pull": turns((21, 12, 9), [(8, 20, 22), (2, 22, 24), (4, 20, 22), (0, 14, 10)], [(14, 10, 12), (26, 20, 18), (42, 22, 16), (54, 16, 6)]),
    },
    "first": {
        "open": turns((-26, -8, -3), [(-7, -5, -5), (-7, -5, -5), (-7, -5, -5), (-5, -5, -5)], [(-2, 0, 0), (-9, -3, 0), (-15, -5, -2), (-22, -7, -3)]),
        "pull": turns((39, 16, 8), [(8, 8, 6), (10, 10, 8), (10, 10, 8), (8, 8, 6)], [(21, 13, 8), (32, 16, 10), (43, 19, 11), (54, 22, 13)]),
    },
}
# Middle of the ball in the pocket: `GLOVE_POCKET` in skeleton.ts.
POCKET = np.array([-0.031, 0.100, 0.044])


def plates(part, hand, names):
    """The leather in thick, stiff pieces, each on the joint that moves it."""
    on = [names.index(f"{name}_l") for name in ["hand", *JOINTS]]
    v, w = part.v - hand.origin, part.w[:, on][part.f].mean(1)
    middles, own, out = v[part.f].mean(1), w.argmax(1), []
    # The loose ends of laces get out of the way.
    loose = (part.z == ZONES.index("lace"))[part.f].all(1)
    # The web ties both sides together, so it holds neither off.
    web = np.minimum(w[:, 1:4].sum(1), w[:, 4:].sum(1)) > 0.18
    for bone in range(len(on)):
        for tied in (False, True):
            mine = np.where((own == bone) & (web == tied) & ~loose)[0]
            count = max(1, round(len(mine) / 22))
            if len(mine) < 4:
                continue
            piece = kmeans2(middles[mine], count, seed=1, minit="++")[1] if count > 1 else np.zeros(len(mine), int)
            for i in range(count):
                points = v[np.unique(part.f[mine[piece == i]])]
                if len(points) > 3 and np.linalg.svd(points - points.mean(0))[1][2] > 1e-4:
                    out.append({"bone": bone, "web": tied, "points": points.round(5).ravel().tolist()})
    return out


def write(hand, parts, names):
    """`gloves.json`: each joint's turns as a glove closes, in the actor's frame, for the left hand."""
    at = {h["name"]: h["position"] for h in json.loads(RIG.read_text())["helpers"]}
    if parts.keys() != POSES.keys() and parts.keys() != {"mitt", "first"}:
        raise ValueError("Solve all gloves or both position mitts together.")
    gloves = {
        kind: {
            "apart": kind == "field",  # it alone has separate fingers
            "ball": (POCKET @ hand.axes).tolist(),
            "plates": plates(parts[kind], hand, names),
            "joints": [
                {"name": name, "at": (np.array(at[f"{name}_l"]) - hand.origin).tolist(), "open": a.tolist(), "pull": b.tolist()}
                for name, a, b in zip(JOINTS, *(np.radians(poses[way].reshape(-1, 3)) @ hand.axes for way in ("open", "pull")))
            ],
        }
        for kind, poses in POSES.items() if kind in parts
    }
    with tempfile.TemporaryDirectory() as folder:
        plan = Path(folder) / "gloves.json"
        plan.write_text(json.dumps(gloves))
        solved = Path(folder) / "solved.json"
        subprocess.run(["node", str(Path(__file__).with_name("fold.mjs")), str(plan), str(solved)], check=True)
        result = json.loads(solved.read_text())
    if gloves.keys() != POSES.keys():
        # Incremental builds don't have the scanned glove. Retain its own track.
        previous = json.loads(OUT.read_text())
        if previous["grips"] != result["grips"]:
            raise ValueError("Grip sampling changed. Rebuild all three gloves together.")
        previous["turns"].update(result["turns"])
        result = previous
    OUT.write_text(json.dumps(result, separators=(",", ":")) + "\n", newline="\n")
