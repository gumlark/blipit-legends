"""Original shield and twin-lens sports frames. Coordinates in mm. GPL-3.0-only."""

import struct
import zlib
from copy import deepcopy

import numpy as np
from accessory import material, save
from hockey.gear import LEVELS, Mesh, grid, unit
from scipy.interpolate import PchipInterpolator
from scipy.spatial import ConvexHull


def tube(mesh, path, radii, sides, up, zone="cage", blade=False):
    """Rounded, tapering sections along the brow, rim or temple."""
    p = np.asarray(path, float)
    tangent = unit(np.gradient(p, axis=0))
    a = unit(np.cross(tangent, up))
    b = np.cross(tangent, a)
    angle = (np.arange(sides) + 0.5) * (2 * np.pi / sides)
    u = np.cos(angle)[:, None] * a[:, None]
    v = np.sin(angle)[:, None] * b[:, None]
    w, h = np.broadcast_to(radii, (len(p), 2)).T[:, :, None, None]
    if blade and sides > 3:
        # The temple has a broad flat face with a small radius at each edge.
        # Keep the outside dimensions of the old rounded section.
        size = np.cos(np.pi / sides) ** 0.45
        c, s = np.cos(angle), np.sin(angle)

        def axis(q, bevel):
            return np.sign(q)[:, None] * np.where(
                abs(q)[:, None] > 0.7, size, size - bevel
            )

        u = axis(c, 0.23) * a[:, None]
        v = axis(s, 0.48 / h) * b[:, None]
    points = p[:, None] + u * w + v * h
    shading = unit(u / w + v / h)
    if blade and sides > 3:
        # Wall and top have their own normals across the chamfer.
        shading = np.where(
            (abs(c) > 0.7)[:, None],
            np.sign(c)[:, None] * a[:, None],
            np.sign(s)[:, None] * b[:, None],
        )
        # Give the broad side a slight draft toward the top edge.
        shading = unit(shading + 0.13 * v)
        # Two stations on either side of a recessed joint just forward
        # of the hinge. Split the tip at the same ring on every fit.
        joint = points[1] + np.array([0.34, 0.44, 0.56, 0.66])[:, None, None] * (
            points[2] - points[1]
        )
        joint[1:3] = joint[1:3] * 0.87 + joint[1:3].mean(1, keepdims=True) * 0.13
        cap = len(p) - 4 if len(p) > 8 else len(p) - 3
        if len(p) == 8:
            # At middle distance the seam is a line, without a separate recess.
            joint = joint[[0, 3]]
        count = len(joint)
        points = np.concatenate([points[:2], joint, points[2:]])
        shading = np.concatenate(
            [shading[:2], np.repeat(shading[2:3], count, axis=0), shading[2:]]
        )
        sections = [
            (zone, 0, 1 + count // 2),
            ("lining", 1 + count // 2, 2 + count // 2),
            (zone, 2 + count // 2, cap + count),
            ("sole", cap + count, len(points) - 1),
        ]
    else:
        sections = [(zone, 0, len(points) - 1)]
    for finish, start, stop in sections:
        cells = grid(stop - start + 1, sides + 1)
        f = cells // (sides + 1) * sides + cells % (sides + 1) % sides
        mesh.add(
            finish,
            points[start : stop + 1].reshape(-1, 3),
            f,
            shading[start : stop + 1].reshape(-1, 3),
        )
    ends = np.array([[0, k, k + 1] for k in range(1, sides - 1)])
    for i, sign in [(0, -1), (-1, 1)]:
        mesh.add(
            "sole" if blade and sign > 0 else zone,
            points[i],
            ends[:, ::sign],
            np.tile(tangent[i] * sign, (sides, 1)),
        )


# Brow and cheek sections across the 35 near heads, from centre to hinge.
# At the pupil (x = 33), the lids are at z = 150 and the lens is at 163.
X = [0, 10, 20, 33, 45, 55, 60, 65, 69, 72]
BEND = {
    "wrap": PchipInterpolator(X, [174, 170, 165, 163, 158, 151, 146, 137, 126, 116]),
}


def surface(style, x, y):
    curve = BEND[style]
    # Cant the upper edge over the brow. Keep the optical axis level.
    h = (y - 1719) / 20
    z = curve(abs(x)) + 2 * h + 2.5 * h * h
    n = np.stack(
        [-np.sign(x) * curve(abs(x), 1), -0.1 - 0.25 * h, np.ones_like(x)], axis=-1
    )
    return np.stack([x, y, z], axis=-1), unit(n)


def shield(frame, lenses, lod, sides):
    stations = [0, 5, 10, 16, 22, 36, 53, 61, 66, 69, 71]
    top = [1740, 1740, 1740, 1740, 1740, 1740, 1738, 1735, 1732, 1730, 1729]
    bottom = [1723, 1722, 1716, 1704, 1698, 1696, 1697, 1700, 1706, 1712, 1721]
    half = [
        np.linspace(0, 71, 29),
        np.linspace(0, 71, 16),
        np.array([0, 7, 16, 23, 41, 57, 65, 71]),
    ][lod]
    x = np.r_[-half[:0:-1], half]
    heights = [PchipInterpolator(stations, edge)(abs(x)) for edge in [bottom, top]]
    rows = [6, 4, 2][lod]
    y = np.linspace(*heights, rows)
    p, n = surface("wrap", np.broadcast_to(x, y.shape), y)
    lenses.add("metal", p.reshape(-1, 3), grid(rows, len(x)), n.reshape(-1, 3))
    tube(frame, p[-1], (2.65, 2.3), sides, [0, 1, 0])
    bridge = np.array(
        [-20, -15, -9, -5, 0, 5, 9, 15, 20] if lod < 2 else [-20, -9, 0, 9, 20]
    )
    path = surface("wrap", bridge, PchipInterpolator(stations, bottom)(abs(bridge)))[0]
    tube(frame, path, (1.9, 2.25), sides, [0, 0, 1])


# Clockwise from the bridge, in mm above or below the eye line. The
# opening and the outside are independent, so the brow can carry more
# material than the edge over the cheek. Both halves meet at x = 0.
FLAT = [
    # inner x, y, outer x, y
    (13, 14, 0, 24),
    (18, 16.5, 16, 24),
    (26, 17, 26, 24),
    (40, 17, 40, 24),
    (54, 17, 55, 24),
    (59, 16, 60, 23.8),
    (62.5, 13, 65, 20),
    (64, 8, 68, 14),
    (64, 1, 69, 4),
    (62, -10, 67, -9),
    (59, -17, 64, -19),
    (54, -21, 58, -24.8),
    (45, -23, 46, -27.5),
    (33, -23.5, 32, -28),
    (24, -23, 22, -27),
    (18, -21, 14, -23),
    (15, -16, 10, -16),
    (12, -5, 7, -5),
    (10.5, 4, 5, 4),
    (11, 11, 0, 10),
]
PROTECTIVE = [
    (14, 12, 0, 19),
    (18, 15, 14, 21.5),
    (24, 17, 23, 23.5),
    (36, 18, 36, 24),
    (48, 17.5, 50, 23.8),
    (57, 16, 60, 22.5),
    (62, 13, 66, 19),
    (64, 8, 68, 13),
    (65, 1, 69.5, 2),
    (63, -7, 68, -8),
    (59, -13, 65, -16),
    (53, -18, 58, -21.5),
    (44, -21, 46, -26),
    (33, -22.5, 32, -28),
    (25, -22, 22, -27),
    (19, -19, 14, -23),
    (16, -14, 10, -16),
    (13, -5, 7, -6),
    (11.5, 3, 4, 3),
    (12, 8, 0, 6),
]


def contours(style, lod):
    outline = np.array(PROTECTIVE if style == "clear" else FLAT, float)
    outline[:, 1::2] += 1719
    if lod == 0:
        # Retain every corner and roll each transition into the next.
        knots = np.arange(len(outline))
        outline = PchipInterpolator(knots, outline)(np.arange(0, knots[-1] + 0.5, 0.5))
    elif lod == 2:
        outline = outline[[0, 2, 5, 6, 8, 10, 11, 13, 15, 16, 18, 19]]
    return outline[:, :2], outline[:, 2:]


def optic(style, x, y):
    """A convex pane, from the bridge over the pupil and around the temple.

    The vertex is just above the eye. Pitch the pane slightly instead of
    bending it in to clear the brow. Both principal curvatures face out.
    """
    u = x - 33
    v = y - 1719
    bridge = np.minimum(x - 14, 0)
    turn = np.maximum(x - 46, 0)
    end = np.maximum(x - 56, 0)
    wrap = 0.048 if style == "flat" else 0.036
    z = (
        163.88
        - 0.43 * u
        - 0.0015 * u**2
        - 0.01182 * bridge**2
        - 0.025 * turn**2
        - wrap * end**2
        + 0.097 * v
        - 0.0035 * v**2
    )
    return np.stack([x, y, z], axis=-1)


def rim_seat(style, x, y, t):
    # The rear land opens out slightly around high brows and nose roots.
    # Keep all this clearance in the plastic, outside the optical surface.
    p = optic(style, x, y)
    v = (y - 1719) / 24
    relief = np.clip((x - 8) / 12, 0, 1) * np.where(v > 0, 3.75, 4.45)
    relief += np.where(v < 0, 3.6 * np.exp(-(((x - 14) / 6) ** 2)), 0)
    p[:, 2] += t * v**2 * relief
    return p


def rim_normal(style, points, t):
    x, y = points[:, :2].T
    dx = rim_seat(style, x + 0.05, y, t) - rim_seat(style, x - 0.05, y, t)
    dy = rim_seat(style, x, y + 0.05, t) - rim_seat(style, x, y - 0.05, t)
    return unit(np.cross(dx, dy))


def twin(frame, lenses, lod, style):
    inner, outer = contours(style, lod)
    if lod == 0:
        # Leave the corner arcs dense. The straight lands need fewer stations.
        keep = np.delete(np.arange(len(inner)), [3, 5, 7, 15, 25, 27, 33])
        inner, outer = inner[keep], outer[keep]
    count = len(inner)
    # The optical surface meets the inner wall at depth 0. Ring and
    # lens share edge samples even in the far version.
    rings = [3, 2, 1][lod]
    centre = np.array([37, 1719])
    xy = centre + np.linspace(1 / rings, 1, rings)[:, None, None] * (inner - centre)
    points = np.vstack([centre, xy.reshape(-1, 2)])
    p = optic(style, *points.T)
    # Smooth optical normals across the relatively sparse lens facets.
    x, y = points.T
    n = unit(np.column_stack([(x - 23) / 76, (y - 1714) / 58, np.ones_like(x)]))
    # Connect the outward support planes. Splitting concentric quads
    # all one way can put an inward crease in an otherwise convex pane.
    hull = ConvexHull(p)
    faces = hull.simplices[hull.equations[:, 2] > 1e-6].copy()
    a, b, c = p[faces].transpose(1, 0, 2)
    backwards = np.cross(b - a, c - a)[:, 2] < 0
    faces[backwards] = faces[backwards, ::-1]
    faces = faces[np.argsort(faces.min(axis=1), kind="stable")]

    # Mill the lens recess and a broad, gently bevelled face into one
    # piece of plastic. Round the return toward the cheek.
    section = [
        [
            (0, -2),
            (0, 2.55),
            (0.065, 3.1),
            (0.935, 3.5),
            (1, 2.96),
            (1, -2),
            (0.92, -2.5),
            (0.08, -2.5),
        ],
        [(0, -1.9), (0, 2.55), (0.085, 3.2), (0.915, 3.2), (1, 2.55), (1, -2)],
        [(0, -1.7), (0, 3), (1, 3), (1, -1.7)],
    ][lod]
    rows = []
    for t, depth in section:
        xy = inner + (outer - inner) * t
        rim = rim_seat(style, *xy.T, t)
        # Broaden the wall where it turns back toward the hinge.
        depth_here = depth * (1 + 0.75 * np.clip((xy[:, 0] - 50) / 17, 0, 1))
        if depth < 0:
            depth_here *= 1 - 0.94 * np.clip((abs(xy[:, 1] - 1719) - 9) / 9, 0, 1)
        rim[:, 2] += depth_here
        rows.append(rim)
    rows = np.array(rows)
    cells = grid(len(rows) + 1, count + 1)
    cells = cells // (count + 1) % len(rows) * count + cells % (count + 1) % count
    # No internal wall across the join at the centre of the bridge.
    seam = next(i for i, (t, _) in enumerate(section) if t == 1)
    cells = np.delete(
        cells, [2 * ((seam + 1) * count - 1), 2 * (seam + 1) * count - 1], axis=0
    )
    normals = unit(
        np.cross(
            np.roll(rows, -1, 1) - np.roll(rows, 1, 1),
            np.roll(rows, -1, 0) - np.roll(rows, 1, 0),
        )
    )
    if lod < 2:
        # Keep the front land flat in section, with just a fine bevel
        # separating it from the inside and outside walls.
        for i in [2, 3]:
            normals[i] = rim_normal(style, rows[i], section[i][0])
        for a, b in [(0, 1), (4, 5)]:
            edge = np.roll(rows[a], -1, 0) - np.roll(rows[a], 1, 0)
            normals[a] = normals[b] = unit(np.cross(edge, rows[b] - rows[a]))
        if lod == 0:
            for i in [6, 7]:
                normals[i] = -rim_normal(style, rows[i], section[i][0])
    normals[seam, [0, -1]] = rim_normal(style, rows[seam, [0, -1]], 1)
    normals[seam : seam + 2, [0, -1], 0] = 0
    normals = unit(normals)
    for side in [-1, 1]:
        sign = [side, 1, 1]
        frame.add(
            "cage",
            rows.reshape(-1, 3) * sign,
            cells[:, ::side],
            normals.reshape(-1, 3) * sign,
        )
        lenses.add("metal", p * sign, faces[:, ::side], n * sign)
        if lod == 0:
            # Rolled lens edge just inside the slot, with a separate normal
            # so the cut perimeter catches a different part of the park.
            lip = p[-count:].copy()
            lip[:, :2] += 0.43 * unit(centre - inner)
            lip[:, 2] += 0.48
            seat = p[-count:]
            edge = unit(
                np.cross(np.roll(seat, -1, 0) - np.roll(seat, 1, 0), seat - lip)
            )
            strip = grid(2, count + 1)
            strip = strip // (count + 1) * count + strip % (count + 1) % count
            frame.add(
                "guard",
                np.vstack([lip, seat]) * sign,
                strip[:, ::side],
                np.vstack([edge, edge]) * sign,
            )


def shade(mesh, style, side):
    """Feathered contact occlusion, bound to the near frame.

    A field shadow texel spans several millimetres. Follow the brow,
    cheek and nose at the envelope of the 35 faces so the depth test
    won't cut a hard edge through the fade. The centre row carries
    coverage, both edges and both ends are transparent.
    """
    inner, outer = contours(style, 1)
    for span, heights, clearance in [
        (slice(0, 7), [2, -1, -12], [173, 172, 169, 166, 160, 150, 142]),
        (slice(15, 8, -1), [5, -1.5, -10], [173, 168, 162, 158, 151, 147, 138]),
    ]:
        x, y = ((outer[span] + inner[span]) * 0.5).T
        if span.start == 15:
            x[0] = 19  # fade before the nose rises away from the cheek
        rows = [np.column_stack([x, y + offset, clearance]) for offset in heights]
        mesh.add(
            "skin",
            np.vstack(rows) * [side, 1, 1],
            grid(3, len(x))[:, ::side],
            np.tile([0, 0, 1], (3 * len(x), 1)),
        )
    # At the pads the falloff goes across the bridge instead of down.
    pad = np.array([[10, 1729, 170], [10, 1720, 168], [12, 1712, 166], [16, 1703, 167]])
    rows = [pad + [-4, 0, 5], pad, pad + [7, 0, -3]]
    mesh.add(
        "skin",
        np.vstack(rows) * [side, 1, 1],
        grid(3, len(pad))[:, ::side],
        np.tile([0, 0, 1], (3 * len(pad), 1)),
    )


def saddle(frame, lod, sides):
    # One padded bridge with its ends rolling down each side of the
    # nose. The rear contacts use the same seat as the sunglasses.
    half = np.array(
        [
            [5, 1724, 169],
            [8, 1721, 165],
            [9.7, 1715, 158],
            [9.6, 1711, 154.2],
            [10.2, 1709, 154.8],
        ]
    )
    if lod == 2:
        half = half[[0, 2, 4]]
    path = np.vstack([half[::-1] * [-1, 1, 1], [0, 1727, 173], half])
    tube(frame, path, (3.15, 3.25), sides, [0, 0, 1], zone="pad")


def rests(frame, lod, sides, style):
    # Small integral pads. Start inside the rim and turn in alongside the
    # nasal bridge, with a wider contact patch and a rolled-off end.
    for s in [-1, 1]:
        start = [9, 1717, 171] if style == "wrap" else [8, 1718, 174]
        path = [
            start,
            [11, 1717, 164],
            [9.7, 1715, 158],
            [9.6, 1711, 154.2],
            [10.2, 1709, 154.8],
        ]
        section = [(1.45, 1.5), (1.4, 1.4), (2.7, 1.6), (2.5, 1.7), (1.1, 1.15)]
        if lod == 2:
            path, section = path[::2], section[::2]
        tube(frame, np.array(path) * [s, 1, 1], section, sides, [1, 0, 0], zone="pad")


def arms(frame, lod, sides, style, fit):
    # Start in the actual lens rim, then arch above the ear and hook inward.
    turn = {
        "wrap": [70, 1729, 122],
        "flat": [66.8, 1726, 128],
        "clear": [66.8, 1726, 130],
    }[style]
    path = np.array(
        [
            turn,
            [70, 1729, 121],
            [72, 1729, 109],
            [74, 1729, 98],
            [77, 1729, 84],
            [79, 1729, 70],
            [80, 1728, 56],
            [80, 1726, 44],
            [79, 1721, 33],
            [77, 1712, 24],
            [76, 1706, 19],
            [75, 1705, 17],
        ],
        float,
    )
    if style == "wrap":
        path[1] = [71, 1728, 117]
        path[2] = [72, 1727, 106]
    blade = style != "wrap"
    if blade:
        path[:6, 1] = [1726, 1726, 1726, 1726, 1727, 1728]
    if fit == "wide":
        path[1:, 0] += [1, 3, 5, 6, 6, 6, 6, 6, 6, 6, 6]
    elif fit == "under_helmet":
        path[1:, 0] = [68, 69, 70, 72, 74, 76, 77, 76, 74, 73, 72]
        if blade:
            path[:4, 1] -= [1.8, 2.8, 1.8, 0.5]
        if lod == 2:
            path[7:, 0] -= [3, 5, 7, 8, 9]
    elif fit == "on_brim":
        path[1:, 0] = [74, 77, 79, 81, 82, 83, 83, 83, 82, 82, 82]
    widths = [3.5, 4.4, 4.5, 4, 3.4, 3, 2.8, 2.9, 3.2, 3.2, 2.7, 1.25]
    if blade:
        widths = [7.6, 9.3, 8.6, 7.9, 6.4, 5.4, 4.9, 4.8, 4.6, 4.3, 3.1, 1.7]
    keep = [range(len(path)), [0, 1, 2, 4, 6, 8, 10, 11], [0, 2, 5, 7, 11]][lod]
    for side in [-1, 1]:
        line = path[list(keep)] * [side, 1, 1]
        dims = [(2.1 if blade else 1.75, widths[i]) for i in keep]
        if blade:
            dims[0] = (0.95, widths[0])
        tube(
            frame,
            line,
            dims,
            8 if blade and lod == 1 else sides,
            [0, 1, 0],
            blade=blade,
        )
        if blade and lod == 0:
            hinge = line[2]
            tube(
                frame,
                hinge + np.array([[side * x, 0, 0] for x in [1.15, 2.28, 2.65]]),
                [(2, 2), (2, 2), (1.47, 1.47)],
                10,
                [0, 1, 0],
                zone="metal",
            )
        elif lod < 2:
            hinge = line[2]
            tube(
                frame,
                [hinge, hinge + [side * (2.65 if blade else 2.2), 0, 0]],
                (1.75, 1.75) if blade else (1.45, 1.45),
                sides,
                [0, 1, 0],
                zone="metal",
            )


def palette(pixels):
    """One row of RGB or RGBA swatches authored here in the model."""

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data))
        )

    header = struct.pack(
        ">IIBBBBB", len(pixels), 1, 8, 6 if len(pixels[0]) == 4 else 2, 0, 0, 0
    )
    data = b"\0" + bytes(np.asarray(pixels, np.uint8))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(data))
        + chunk(b"IEND", b"")
    )


def finishes(parts, clear, lod):
    lens = material(
        "lens",
        (0.78, 0.91, 0.99) if clear else (0.098, 0.14, 0.183),
        0.155 if clear else 0.049,
        0.46 if clear else 0.99,
        0.12 if clear else 1,
    )
    if lod == 2:
        return [material("frame", (0.006, 0.006, 0.006), 0.24), lens], {}
    # One frame slot. Each swatch is sRGB with coverage, then linear
    # roughness and metalness. The optical slot keeps its own tint.
    swatches = {
        "metal": ((167, 172, 177, 255), 62, 201),
        "cage": ((16, 16, 17, 255), 58, 0),
        "pad": ((52, 51, 50, 255), 209, 0),
        "sole": ((52, 51, 50, 255), 209, 0),
        "lining": ((4, 4, 5, 255), 125, 0),
        "guard": ((95, 107, 119, 255), 40, 95),
        "lens": ((255, 255, 255, 165 if clear else 249), 0, 0),
        "edge": ((0, 0, 0, 0), 255, 255),
        "shade": ((0, 0, 0, 70), 255, 255),
    }
    color = palette([rgba for rgba, _, _ in swatches.values()])
    finish = palette([(0, r, m) for _, r, m in swatches.values()])

    def address(name):
        return (list(swatches).index(name) + 0.5) / len(swatches)

    def patch(name, count):
        return np.tile([address(name), 0.5], (count, 1))

    uv = {
        "glasses_frame": np.vstack(
            [patch(zone, len(p)) for zone, p, _ in parts["glasses_frame"].parts]
        ),
        "glasses_lens": np.vstack(
            [patch("lens", len(p)) for _, p, _ in parts["glasses_lens"].parts]
        ),
    }
    frame = material("frame", (1, 1, 1), 1, 1)
    frame["pbrMetallicRoughness"]["metallicRoughnessTexture"] = {"index": 1}
    lens["alphaMode"] = "BLEND"
    materials = [frame, lens]
    options = {"uv": uv, "textures": (color, finish)}
    if lod == 0:
        # Own transparent surface so the plastic can still write depth.
        contact = material("contact", (0, 0, 0), 1, 1)
        contact["alphaMode"] = "BLEND"
        materials.append(contact)
        fades = []
        for _, pts, _ in parts["glasses_shade"].parts:
            ramp = patch("edge", len(pts))
            ramp.reshape(3, -1, 2)[1, 1:-1, 0] = address("shade")
            fades.append(ramp)
        uv["glasses_shade"] = np.vstack(fades)
        options["child_of"] = {"glasses_shade": "glasses_frame"}
    for mat in materials:
        mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}
    return materials, options


def build():
    for name in ["sunglasses-wrap", "sunglasses-flat", "glasses-clear"]:
        style = name.split("-")[-1]
        clear = style == "clear"
        for lod, level in enumerate(LEVELS):
            base, lenses = Mesh(), Mesh()
            sides = [8, 6, 3][lod]
            if style == "wrap":
                shield(base, lenses, lod, sides)
            else:
                twin(base, lenses, lod, style)
            if clear:
                saddle(base, lod, sides)
            else:
                rests(base, lod, sides, style)
            variants = {}
            for fit in ["default", "wide", "under_helmet", "on_brim"]:
                frame = deepcopy(base)
                arms(frame, lod, sides, style, fit)
                parts = {"glasses_frame": frame, "glasses_lens": lenses}
                if style != "wrap" and lod == 0:
                    shadow = Mesh()
                    for side in [-1, 1]:
                        shade(shadow, style, side)
                    parts["glasses_shade"] = shadow
                if fit == "on_brim":
                    parts["glasses_lens"] = deepcopy(lenses)
                    lift = {"wrap": 69.8, "flat": 75.2, "clear": 75.2}[style]
                    for part in parts.values():
                        for zone, points, _ in part.parts:
                            if zone == "skin":
                                # Collapse the shade to a point when perched.
                                points[:] = points[0]
                            points += [0, lift, 24]
                variants[fit] = parts
            parts = variants.pop("default")
            if style == "wrap":
                materials = [
                    material("frame", (0.024, 0.034, 0.055), 0.36),
                    material("lens", (0.009, 0.127, 0.21), 0.115, 0.69),
                ]
                options = {}
            else:
                materials, options = finishes(parts, clear, lod)
            save(name, level, parts, materials, variants, **options)
