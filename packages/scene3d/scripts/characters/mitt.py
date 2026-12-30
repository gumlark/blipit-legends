"""Bullpen and Crossbar. One sewn left-hand shell per part, reflected in game.

Use the same pocket, joint order and turns as leather.py. The padded piping,
heel, wrist lining and threaded first-base web are all part of the surface.
Only dye and the fine saddle stitches and flat returns are painted.
"""

import sys
from pathlib import Path

import numpy as np
from leather import on_bones
from part import Part
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent / "mitts"))
from distance_mesh import distance_faces
from finish import lace_offset, paint
from patterns import STYLES
from poses import broken_in, mounts
from shell import Shell


class Panels:
    """Authored flat patterns keep each seam on the same line after folding."""

    def __init__(self, pattern, mesh, shell):
        self.pattern = pattern
        # Split by surface only at the UV seams. Three small swatches along
        # the bottom of the sheet cover rawhide, binding and the dark lining.
        parts = mesh.face_attributes["part"]
        chart = np.select(
            [
                parts == "back",
                parts == "lace",
                parts == "binding",
                np.isin(parts, ["strap", "lining"]),
                parts == "roll",
            ],
            [1, 2, 3, 4, 5],
            0,
        )
        # A chart seam duplicates the UV, never the shape or its joint weights.
        # Trimesh compacted the unused draft points in original-index order.
        used = np.unique(shell.faces)
        charts = [mesh.faces * 6 + chart[:, None]]
        for far in (False, True):
            f, tile = distance_faces(shell, far)
            compact = np.searchsorted(used, f)
            assert np.array_equal(used[compact], f)
            charts.append(compact * 6 + tile[:, None])
        keys = np.unique(np.concatenate(charts))
        self.faces, self.middle, self.far = [np.searchsorted(keys, rows) for rows in charts]
        self.ids, tile = np.divmod(keys, 6)
        uv = mesh.vertex_attributes["uv"][self.ids]
        uv[:, 0] += tile
        for j in range(3):
            uv[tile == j + 2] = [(j + 0.5) * 2 / 3, 1.102]
        edge = tile == 5
        uv[edge] = mesh.vertex_attributes["roll"][self.ids[edge]] * [2, 0.056] + [0, 1.012]
        self.layout = uv * 0.285

    def paint(self, uv, mask, filled):
        # Map the two physical charts to this part's reserved atlas rectangle.
        # All the lining vertices use the dark swatch, including at distance.
        size = len(mask)
        span = np.ptp(uv[:, 0]) / np.ptp(self.layout[:, 0])
        origin = np.round((uv[0] - span * self.layout[0]) * size - 0.5).astype(int)
        tile = span * 0.285 * size
        x, y = origin
        w, h = round(2 * tile), round(1.125 * tile)
        pixels = np.empty((576, 1024, 3))
        for j in range(2):
            pixels[:512, j * 512 : (j + 1) * 512] = paint(self.pattern, bool(j), 512)
        for j, color in enumerate(((0.88, 1, 0.65), (0.48, 0.02, 0.69), (0.16, 0, 0.82))):
            pixels[512:, j * 1024 // 3 : (j + 1) * 1024 // 3] = color
        # Continue the lacing over the curved piping from palm to back.
        v, u = np.mgrid[:42, :1024]
        at = 35.0 + 34 * u / 1023
        dist = abs(lace_offset(at, np.clip((v - 6) / 29, 0, 1) - 0.5))
        leather = 0.50 + 0.08 * np.cos(v * 0.44) - 0.11 * np.exp(-(((dist - 0.12) / 0.027) ** 2))
        pixels[512:554] = np.stack(
            [np.where(dist < 0.10, 0.94, leather), np.clip((0.105 - dist) * 38, 0, 1), 0.65 + 0 * dist], 2
        )
        image = Image.fromarray(np.rint(np.clip(pixels, 0, 1) * 255).astype(np.uint8))
        mask[y : y + h, x : x + w] = np.asarray(image.resize((w, h), Image.Resampling.LANCZOS)) / 255
        filled[y : y + h, x : x + w] = True


def mitt(pattern, hand, names, shapes):
    shell = Shell(pattern)
    surface = shell.mesh()
    shares = mounts(pattern, surface.vertices)
    surface.vertices = broken_in(pattern, surface.vertices, shares)
    panels = Panels(pattern, surface, shell)
    ids = panels.ids
    return Part(
        pattern.role,
        surface.vertices[ids] @ hand.axes + hand.origin,
        panels.faces,
        on_bones(shares[ids], names),
        np.zeros((len(ids), shapes, 3)),
        "glove",
        n=surface.vertex_normals[ids] @ hand.axes,
        density=1.15,
        scan=panels,
    )


def mitts(hand, names, shapes):
    return [mitt(p, hand, names, shapes) for p in STYLES]
