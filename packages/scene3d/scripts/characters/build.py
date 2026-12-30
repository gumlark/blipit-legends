"""Turns the cached equipment parts into the shipped textures and models.

Faces, arms and hats come from people.py, which also writes the rig description.

Run: python build.py <anny data dir> <work dir> <folder of scans>
"""

import json
import pickle
import sys
from pathlib import Path

import clothing
import leather
import numpy as np
import occlusion
import paint_kit
import scans
from athlete import MORPHS, REST, Athlete
from equipment import Hand
from glb import Writer
from lod import LEVELS, STANDOFF, budget, ordered, simplify
from mitt import mitts
from PIL import Image
from rig import full_weights, helpers, top_four
from unwrap import pack

ROOT = REST.parents[2]
OUT = ROOT / "public/broadcast/characters"
KIT = 2048
CLOTH = 2048
# Texels per metre. The simpler models depend on it a little, so a change to one garment moves none of the others.
CLOTH_SCALE = 855.0737023353577
# Everything on the gear atlas, then everything on the cloth atlas.
GEAR = ("belt", "sock", "shoe", "catcher_helmet", "mask", "glove", "mitt", "first", "chest_protector", "shin_guard", "bat")
GARMENTS = ("jersey", "pants", "pants_high")


def save(name, image, quality=90):
    pixels = np.round(np.clip(image, 0, 1) * 255).astype(np.uint8)[::-1]
    path = OUT / f"{name}.webp"
    Image.fromarray(pixels).save(path, quality=quality, method=6)
    print(f"{path.name:18} {path.stat().st_size / 1024:7.0f} KB")


def normal_image(n):
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
    return n * 0.5 + 0.5


if __name__ == "__main__":
    if sys.argv[1] == "--mitts-only":
        from mitts.repack import rebuild

        rebuild(Path(sys.argv[2]), OUT)
        sys.exit(0)
    athlete, work = Athlete(sys.argv[1]), Path(sys.argv[2])
    parts = pickle.loads((work / "parts.pickle").read_bytes())
    OUT.mkdir(parents=True, exist_ok=True)
    shaded = work / "ao.npz"
    baked = dict(np.load(shaded)) if shaded.exists() else {}
    if baked.keys() == parts.keys() and all(len(v) == len(parts[k].v) for k, v in baked.items()):
        for k, v in baked.items():
            parts[k].ao = v
    else:
        occlusion.bake(parts)
        np.savez(shaded, **{k: p.ao for k, p in parts.items()})

    bones = helpers(athlete, athlete.vertices)
    contract = list(athlete.joints)
    names = contract + [b[0] for b in bones]
    # Gloves hang on the single fingers, which come after those bones in the rig.
    names += [f"{joint}_{side}" for side in "lr" for joint in leather.JOINTS]
    known = [h["name"] for h in json.loads(leather.RIG.read_text())["helpers"]]
    assert names == contract + known, "the rig has other bones, or another order"
    hand = Hand(athlete)
    parts["glove"] = scans.glove(sys.argv[3], hand, names, len(MORPHS))
    parts.update({part.name: part for part in mitts(hand, names, len(MORPHS))})
    # Fitting leather must preserve the game's recorded joint track.
    if "--refit" in sys.argv or not leather.OUT.exists():
        leather.write(hand, {"field": parts["glove"], "mitt": parts["mitt"], "first": parts["first"]}, names)
    parts["shoe"] = scans.cleat(sys.argv[3], parts["shoe"], len(MORPHS))
    gear, cloth = ([parts[name] for name in names] for names in (GEAR, GARMENTS))
    pack(gear, KIT)
    density = max(r[4] for r in pack(cloth, CLOTH, CLOTH_SCALE).values())
    print("cloth texture is", round(CLOTH / density, 3), "m wide")
    # kitMaterial.ts spaces its pinstripes and threads by this.
    assert abs(CLOTH / density - 2.5) < 0.15, "change PINSTRIPES and THREADS in kitMaterial.ts to match"
    clothing.over_shoes(parts["pants"], parts["shoe"])
    weights = {
        p.name: full_weights(names, np.pad(p.w, ((0, 0), (0, len(names) - p.w.shape[1]))), p.v, athlete) for p in gear + cloth
    }
    levels = {
        level: {p.name: simplify(p, budget(p, level), weights[p.name], names) for p in gear + cloth}
        for level in LEVELS
    }

    normal, mask, _ = paint_kit.paint(athlete, gear, levels["near"], KIT)
    save("kit-normal", normal_image(normal)), save("kit-mask", mask, 88)
    normal, mask, _ = paint_kit.paint(athlete, cloth, levels["near"], CLOTH)
    save("cloth-normal", normal_image(normal), 86), save("cloth", mask[..., :1].repeat(3, -1), 84)
    for level, faces in levels.items():
        writer = Writer("GPL-3.0; glove and shoe CC BY 4.0, see docs/broadcast/assets.md")
        for part in gear + cloth:
            keep, f = ordered(faces[part.name], len(part.v))
            joints, share = top_four(weights[part.name][keep])
            v = part.v + (part.n if part.out is None else part.out) * STANDOFF.get(level, {}).get(part.name, 0)
            writer.mesh(part.name, f, v[keep], part.n[keep], part.uv[keep], joints, share, part.z[keep], part.m[keep], MORPHS)
        size = writer.save(OUT / f"equipment-{level}.glb")
        print(f"equipment-{level}.glb {size / 1024:7.0f} KB ", {k: len(f) for k, f in faces.items()})
