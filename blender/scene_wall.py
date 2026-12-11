"""What hangs on the walls and stands around the desk: the pegboard and the things on it,
the cork board, the shelf with its books, print, lamp and plants, the arc floor lamp, the
headphones on their stand, the guitar in the corner, the chair and the cat asleep on it.

The left wall is x = -0.85 and the back wall y = 0.45. Pictures on the left wall face +X
and read with +Y to the right; pictures on the back wall face the room (-Y).
"""
import json
import math
import os
import random

import bpy
import bmesh
from mathutils import Matrix, Vector

from dlib import *  # noqa: F401,F403,E402,E403

TOP, BACK = 0.75, 0.45
WALNUT, OAK = C(0x4E3320), C(0xC79B6A)
CHROME, STEEL = C(0xD3D0C8), C(0xB9B6AE)
PEG_X = -0.8225                                                  # the face of the pegboard


def basis(x, y, z, o=(0.0, 0.0, 0.0)):
    """A frame from three orthogonal axes and an origin."""
    return Matrix(((x[0], y[0], z[0], o[0]), (x[1], y[1], z[1], o[1]), (x[2], y[2], z[2], o[2]), (0, 0, 0, 1)))


LEFT_WALL = basis((0, 1, 0), (0, 0, 1), (1, 0, 0))                # across = +Y, up = +Z, face = +X
BACK_WALL = basis((1, 0, 0), (0, 0, 1), (0, -1, 0))               # across = +X, up = +Z, face = -Y


def picture(w, h, M, cell=(0.0, 0.0, 1.0, 1.0)):
    """A flat textured quad (w across, h up) showing `cell` of its image, placed by M."""
    bm = plane(w, h)
    uv_rect(bm, cell)
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    return bm


def orient(bm, out=True):
    """Make a surface of revolution face outwards (or inwards)."""
    bm.faces.ensure_lookup_table()
    f = bm.faces[len(bm.faces) // 3]
    c = f.calc_center_median()
    if (f.normal.x * c.x + f.normal.y * c.y > 0.0) != out:
        flip(bm)


# --------------------------------------------------------------- pegboard ---
def build_pegboard():
    coll = collection("Wall")
    root = pivot("wall_pegboard", loc=(PEG_X, -0.04, 1.30))
    y0, y1, z0, z1 = -0.34, 0.26, 1.05, 1.55
    board = box(PEG_X - 0.0155, PEG_X - 0.0005, y0, y1, z0, z1, bev=0.002)
    uv_rect(board, (0, 0, 1, 1), select=lambda f: f.normal.x > 0.5, project=lambda f, x, y, z: ((y - y0) / (y1 - y0), (z - z0) / (z1 - z0)))
    xf = PEG_X - 0.0165                                            # the steel lips sit a little in front
    frame = [box(xf - 0.002, xf + 0.002, y0 - 0.004, y1 + 0.004, z1 - 0.004, z1 + 0.004, bev=0.0015),
             box(xf - 0.002, xf + 0.002, y0 - 0.004, y1 + 0.004, z0 - 0.004, z0 + 0.004, bev=0.0015),
             box(xf - 0.002, xf + 0.002, y0 - 0.004, y0 + 0.004, z0, z1, bev=0.0015),
             box(xf - 0.002, xf + 0.002, y1 - 0.004, y1 + 0.004, z0, z1, bev=0.0015),
             box(xf - 0.002, PEG_X + 0.075, -0.045, 0.165, 1.072, 1.0775, bev=0.0015),      # the awards' little shelf
             box(PEG_X + 0.070, PEG_X + 0.075, -0.045, 0.165, 1.072, 1.090, bev=0.0015)]
    make("wall_pegboard_board", [Part(board, textured("pegboard.png", "matte"), uv="fixed", wh=(0.6, 0.5))]
         + [Part(f, "steel", STEEL) for f in frame], "decor", coll=coll, at=root)

    paper = textured("pegboard_papers.png", "paper")

    def pinned(name, w, h, y, z, cell, tilt=0.0):
        """A print pinned to the board: its own pivot, so the visitor can drag it about."""
        p = pivot(name, loc=(0.0, y, z), parent=root)
        turn = R(rx=math.radians(tilt))
        magnet = cylinder(0.0075, 0.004, 20, bev=0.0012, M=turn @ T(0.004, 0.0, h / 2 - 0.012) @ R(ry=math.pi / 2))
        make(name + "_body", [Part(picture(w, h, turn @ LEFT_WALL, cell), paper, uv="fixed", wh=(w, h), smooth=0),
                              Part(magnet, "gloss", C(0xC94436))], "decor", coll=coll, frame=p)

    pinned("wall_pegboard_poster", 0.146, 0.246, -0.115, 0.148, (0.0, 0.0, 0.5, 1.0), -2.0)
    pinned("wall_pegboard_polaroid_1", 0.095, 0.113, 0.058, 0.180, (0.5, 0.667, 0.25, 0.333), 5.0)     # a cell each: 256 × 341 px
    pinned("wall_pegboard_polaroid_2", 0.099, 0.116, 0.155, 0.135, (0.75, 0.667, 0.25, 0.333), -7.0)
    pinned("wall_pegboard_polaroid_3", 0.092, 0.110, 0.075, 0.065, (0.5, 0.333, 0.25, 0.333), 3.0)
    build_keys(coll, root)
    build_gamepad(coll, root)
    build_awards(coll, root)


def build_keys(coll, root):
    """A bunch of keys on a carabiner, hanging from a hook in the board."""
    hook = pivot("wall_keys", loc=(0.0, -0.022, -0.011), parent=root)
    make("wall_keys_hook", [Part(tube([(0, 0, 0), (0.03, 0, 0), (0.034, 0, 0.012)], 0.0022, 10), "chrome", CHROME)], "decor", coll=coll, frame=hook)
    swing = pivot("wall_keys_swing", loc=(0.016, -0.020, -0.024), parent=hook)
    ring = [(0.0, 0.012 * math.cos(math.radians(a)), -0.030 + 0.030 * math.sin(math.radians(a))) for a in range(0, 361, 15)]
    make("wall_keys_carabiner", [Part(tube(ring, 0.0022, 10), "chrome", CHROME),
                                 Part(tube([(0, 0.012, -0.014), (0, 0.012, -0.046)], 0.0032, 10), "satin", C(0xE0702A))],
         "decor", coll=coll, frame=swing)
    bunch = pivot("wall_keys_bunch", loc=(0, 0, -0.058), parent=swing)
    parts = [Part(torus(0.015, 0.0016, 28, 8, M=R(ry=math.pi / 2)), "chrome", CHROME),
             Part(picture(0.022, 0.068, T(0.006, -0.008, -0.092) @ R(rx=math.radians(9)) @ LEFT_WALL), textured("key_tag.png", "paper"),
                  uv="fixed", wh=(0.022, 0.068), smooth=0),
             Part(cube((0.005, 0.020, 0.017), bev=0.0025, M=T(0.009, 0.020, -0.028)), "gloss", C(0xC23A33))]
    for k, (dy, ang, length) in enumerate(((-0.004, 20.0, 0.046), (0.006, -14.0, 0.040), (0.014, 44.0, 0.034))):
        M = T(0.003 * k - 0.003, dy, -0.012) @ R(rx=math.radians(ang)) @ R(ry=math.radians(-12 + 12 * k))
        head = box(-0.0008, 0.0008, -0.0055, 0.0055, -0.011, 0.0, bev=0.0008)
        blade = [box(-0.0008, 0.0008, -0.0024, 0.0024, -0.011 - length, -0.010),
                 box(-0.0008, 0.0008, 0.0024, 0.0042, -0.011 - length, -0.011 - length * 0.45)]
        parts.append(Part(head, "metal", C(0xD9B86A), M=M))
        parts.append(Part(blade[0], "metal", C(0xD3D0C8) if k == 1 else C(0xD9B86A), M=M))
        parts.append(Part(blade[1], "metal", C(0xD9B86A), M=M))
    make("wall_keys_bunch_body", parts, "decor", coll=coll, frame=bunch)


def pad_outline():
    """A gamepad seen from above, centred: 0.152 wide, its grips hanging below the bar."""
    right = [(0.0, 0.040), (0.040, 0.040), (0.056, 0.036), (0.068, 0.024), (0.076, 0.004), (0.077, -0.020), (0.072, -0.044),
             (0.060, -0.060), (0.044, -0.066), (0.028, -0.060), (0.016, -0.040), (0.0, -0.030)]
    return right + [(-x, y) for x, y in right[-2::-1]]


def build_gamepad(coll, root):
    """The pad hangs on two pegs, its face to the room: drawn flat, then stood up (x across -> +Y)."""
    y, z = -0.138, -0.140                                     # in the pegboard's frame
    pad = pivot("wall_gamepad", loc=(0.0, y, z), parent=root)           # what a click on any part of it works on
    make("wall_gamepad_prongs", [Part(cylinder(0.0032, 0.034, 14, M=T(-0.017, dy, 0.0) @ R(ry=math.pi / 2)), "chrome", CHROME) for dy in (-0.040, 0.040)],
         "decor", coll=coll, frame=pad)
    swing = pivot("wall_gamepad_swing", loc=(0.016, 0.0, -0.009), parent=pad)
    face = basis((0, 1, 0), (0, 0, 1), (1, 0, 0))             # the pad's own frame: x across, y up, face = +X
    body = [Part(extrude(pad_outline(), 0.024, bev=0.009, seg=4, M=face @ T(0, 0, -0.012)), "satin", C(0x45438F))]
    body.append(Part(box(0.012, 0.0155, -0.047, -0.025, -0.006, 0.002, bev=0.0012), "satin", C(0xD8D6D2)))        # D-pad
    body.append(Part(box(0.012, 0.0155, -0.041, -0.031, -0.012, 0.008, bev=0.0012), "satin", C(0xD8D6D2)))
    for dy, dz in ((-0.017, -0.036), (0.017, -0.036)):
        body.append(Part(cylinder(0.0085, 0.005, 24, bev=0.0015, M=T(0.014, dy, dz) @ R(ry=math.pi / 2)), "soft", C(0x26262A)))
    body.append(Part(box(0.012, 0.015, -0.005, 0.005, 0.020, 0.026, bev=0.0015), "satin", C(0x2A2A2E)))
    make("wall_gamepad_body", body, "decor", coll=coll, frame=swing)
    letters = textured("gamepad_buttons.png", "satin")
    for i, (name, dy, dz) in enumerate((("a", 0.049, -0.002), ("b", 0.036, -0.015), ("x", 0.036, 0.011), ("y", 0.023, -0.002))):
        btn = pivot("wall_gamepad_btn_%s" % name, loc=(0, dy, dz), parent=swing)
        b = cylinder(0.0062, 0.0045, 24, bev=0.001)
        cell = (i / 4.0, 0.0, 0.25, 1.0)
        uv_rect(b, cell, select=lambda f: f.normal.z > 0.5, project=lambda f, x, yy, zz: (0.125 + x * 72.0, 0.5 + yy * 72.0))
        uv_rect(b, cell, select=lambda f: f.normal.z <= 0.5, project=lambda f, x, yy, zz: (0.125, 0.04))
        make("wall_gamepad_btn_%s_body" % name, [Part(b, letters, uv="fixed", wh=(0.0124, 0.0124), M=T(0.0135, 0, 0) @ R(ry=math.pi / 2))],
             "decor", coll=coll, frame=btn)
    make("wall_gamepad_led", [Part(cylinder(0.0016, 0.0012, 12, M=T(0.0125, 0.0, -0.014) @ R(ry=math.pi / 2)), glow("EM_gamepad", 0x59FF89, 3.0), uv="none", smooth=0)],
         None, coll=coll, frame=swing)


def build_awards(coll, root):
    """Two winged figurines, gold and silver, on the pegboard's little shelf."""
    for name, y, metal in (("gold", 0.049, C(0xE2B53C)), ("silver", 0.153, C(0xDADCDE))):
        aw = pivot("wall_award_%s" % name, loc=(0.050, y, -0.2225), parent=root)
        base = [box(-0.019, 0.019, -0.023, 0.023, 0.0, 0.020, bev=0.0025),
                box(0.0190, 0.0196, -0.015, 0.015, 0.0035, 0.0155)]          # the plaque, facing the room
        make("wall_award_%s_base" % name, [Part(base[0], "matte", C(0x4A2E1E)), Part(base[1], "gloss", C(0xF1EEE6))], "decor", coll=coll, frame=aw)
        stem = lathe([(0.0, 0.020), (0.011, 0.020), (0.007, 0.030), (0.0055, 0.060), (0.009, 0.080), (0.014, 0.092), (0.008, 0.096), (0.0, 0.0965)], 32)
        wings = []
        for side in (-1, 1):
            outline = [(0.0, 0.0), (0.032, 0.010), (0.044, 0.042), (0.030, 0.050), (0.008, 0.032)]
            wings.append(Part(extrude([(side * a, b) for a, b in outline], 0.003, bev=0.001, M=face_of_yz @ T(-0.0015, 0, 0.052)), "metal", metal))
        make("wall_award_%s_figure" % name, [Part(stem, "metal", metal, smooth=50.0)] + wings, "decor", coll=coll, frame=aw)


face_of_yz = basis((0, 1, 0), (0, 0, 1), (1, 0, 0))             # an outline drawn in XY stands up, facing +X


# -------------------------------------------------------------- corkboard ---
def build_corkboard():
    coll = collection("Wall")
    cb = pivot("wall_corkboard", loc=(-0.60, BACK - 0.008, 1.10))
    x0, x1, z0, z1, w = -0.20, 0.20, -0.15, 0.15, 0.028
    frame = [box(x0, x1, -0.012, 0.006, z1 - w, z1, bev=0.003), box(x0, x1, -0.012, 0.006, z0, z0 + w, bev=0.003),
             box(x0, x0 + w, -0.012, 0.006, z0, z1, bev=0.003), box(x1 - w, x1, -0.012, 0.006, z0, z1, bev=0.003)]
    cork = box(x0 + 0.012, x1 - 0.012, -0.006, 0.0, z0 + 0.012, z1 - 0.012)
    uv_rect(cork, (0, 0, 1, 1), select=lambda f: f.normal.y < -0.5, project=lambda f, x, y, z: ((x - x0) / 0.4, (z - z0) / 0.3))
    make("wall_corkboard_frame", [Part(b, "satin", OAK) for b in frame], "decor", coll=coll, frame=cb)
    make("wall_corkboard_cork", [Part(cork, textured("cork.png", "matte"), uv="fixed", wh=(0.4, 0.3))], "decor", coll=coll, frame=cb)
    make("wall_corkboard_sheet", [Part(picture(0.190, 0.247, T(-0.060, -0.0066, -0.002) @ BACK_WALL), textured("calendar_sheet.png", "paper"),
                                       uv="fixed", wh=(0.19, 0.247), smooth=0)], "decor", coll=coll, frame=cb)
    make("wall_corkboard_sticky", [Part(picture(0.077, 0.077, T(0.097, -0.0074, 0.035) @ R(ry=math.radians(-4.0)) @ BACK_WALL),
                                        textured("sticky_note.png", "paper"), uv="fixed", wh=(0.077, 0.077), smooth=0)], "decor", coll=coll, frame=cb)
    make("wall_corkboard_pins", [Part(sphere(0.0055, 20, 12, M=T(-0.060 + dx, -0.0105, 0.098)), "gloss", C(0x7A2E46)) for dx in (-0.072, 0.072)],
         "decor", coll=coll, frame=cb)


# ------------------------------------------------------------------ shelf ---
def build_shelf():
    coll = collection("Wall")
    sh = pivot("wall_shelf", loc=(-0.225, 0.35, 1.435))
    board = box(-0.475, 0.475, -0.10, 0.10, -0.015, 0.015, bev=0.003, seg=3)
    uv_rect(board, (0, 0, 1, 1), project=lambda f, x, y, z: ((x + 0.475) / 0.95, 0.5 + y * 1.6 if abs(f.normal.z) > 0.5 else (0.5 + f.normal.y * 0.3)))
    make("wall_shelf_board", [Part(board, textured("shelf_walnut.png", "satin"), uv="fixed", wh=(0.95, 0.20))]
         + [Part(box(dx - 0.006, dx + 0.006, 0.02, 0.10, -0.075, -0.015, bev=0.002), "satin", C(0x1E1E1E)) for dx in (-0.42, 0.42)],
         "decor", coll=coll, frame=sh)
    build_books(coll, sh)
    # a framed print leaning on the wall
    fr = pivot("wall_shelf_print", loc=(-0.030, 0.055, 0.047), rot=(math.radians(-7.0), 0, 0), parent=sh)
    make("wall_shelf_print_frame", [Part(box(-0.102, 0.102, -0.009, 0.009, 0.0, 0.150, bev=0.002), "satin", C(0xD8B78A)),
                                    Part(box(-0.089, 0.089, -0.0098, -0.0088, 0.013, 0.137), "paper", C(0xF3EEE2))], "decor", coll=coll, frame=fr)
    make("wall_shelf_print_art", [Part(picture(0.178, 0.124, T(0, -0.0100, 0.075) @ BACK_WALL), textured("shelf_print.png", "matte"), uv="fixed", wh=(0.178, 0.124), smooth=0)],
         "decor", coll=coll, frame=fr)
    # two flat books under the mushroom lamp
    make("wall_shelf_stack", [Part(box(-0.335, -0.165, -0.060, 0.075, 0.015, 0.033, bev=0.002), "paper", C(0x2E3A4A)),
                              Part(box(-0.345, -0.160, -0.060, 0.070, 0.033, 0.046, bev=0.002), "paper", C(0xB9A98C))], "decor", coll=coll, frame=sh)
    build_shelf_lamp(coll, pivot("lamp_shelf", loc=(-0.265, -0.005, 0.061), parent=sh))
    build_pothos(coll, sh)


def build_books(coll, sh):
    """A row of upright books; their spines are slices of one atlas written by tools/textures.mjs
    (positions are world x; the shelf's own origin is at x = -0.225)."""
    try:
        with open(os.path.join(TEX, "books_layout.json")) as f:
            layout = json.load(f)
    except OSError:
        layout = []
    parts = []
    spines = textured("book_spines.png", "matte")
    for i, b in enumerate(layout):
        w, h, d = b["w"], b["h"], b["d"]
        bm = box(-w / 2 + 0.0005, w / 2 - 0.0005, 0.0, d, 0.0, h - 0.0015 * (i % 2), bev=0.0012, seg=1)
        uv_rect(bm, (b["u0"], 0.0, b["u1"] - b["u0"], 1.0), select=lambda f: f.normal.y < -0.5 or f.normal.z > 0.5,
                project=lambda f, x, y, z: ((x + w / 2) / w, z / 0.245))
        uv_rect(bm, (b["u0"], 0.0, b["u1"] - b["u0"], 0.004), select=lambda f: not (f.normal.y < -0.5 or f.normal.z > 0.5),
                project=lambda f, x, y, z: ((x + w / 2) / w, 0.002))
        parts.append(Part(bm, spines, uv="fixed", wh=(w, h), M=T(b["x"] + 0.225, 0.095 - d, 0.015) @ R(ry=math.radians(b.get("lean", 0.0)))))
    make("wall_shelf_books", parts, "decor", coll=coll, frame=sh)


def build_shelf_lamp(coll, lamp):
    """A mushroom lamp: a chrome stem under an opal dome that glows."""
    make("lamp_shelf_base", [Part(cylinder(0.050, 0.010, 48, bev=0.003), "chrome", CHROME), Part(cylinder(0.013, 0.062, 32, M=T(0, 0, 0.040)), "chrome", CHROME)],
         "decor", coll=coll, frame=lamp)
    dome = lathe([(0.0, 0.062), (0.014, 0.066), (0.046, 0.074), (0.068, 0.086), (0.077, 0.104), (0.0775, 0.120), (0.072, 0.140),
                  (0.058, 0.155), (0.036, 0.165), (0.0, 0.169)], 72)
    make("lamp_shelf_opal", [Part(dome, glow("EM_shelf", 0xFFDAA6, 1.75), smooth=60.0)], None, coll=coll, frame=lamp,
         props={"glow": "shelf", "kind": "shade"})


def build_pothos(coll, sh):
    """Two pots of pothos at the ends of the shelf, with vines trailing down the wall."""
    random.seed(11)
    green, pale = C(0x4C7D36), C(0x8CAE4C)

    def leafy(p, az, pitch, size):
        M = T(*p) @ R(rz=az) @ R(rx=math.radians(pitch))
        return Part(leaf(random.uniform(0.7, 1.0) * size, random.uniform(0.55, 0.8) * size, M, curl=0.35, fold=0.25, c_mid=pale, c_edge=green), "leaf", green)

    pots, leaves, stems = [], [], []
    for px in (-0.42, 0.47):
        py = 0.0
        pots.append(Part(cylinder(0.054, 0.100, 40, r2=0.043, bev=0.004, M=T(px, py, 0.065)), "matte", C(0xB86A45)))
        pots.append(Part(disc(0.049, 32, M=T(px, py, 0.112)), "matte", C(0x2A211A)))
        for k in range(13):                                   # a crown of leaves over the pot
            leaves.append(leafy((px + 0.025 * math.cos(k * 0.5), py + 0.025 * math.sin(k * 0.5), 0.118), k * 0.5, random.uniform(-55, 5), 0.095))
        side, n_vines = (-1 if px < 0 else 1), (4 if px < 0 else 3)
        for v in range(n_vines):
            drop = random.uniform(0.16, 0.30)
            ctrl = [(px + random.uniform(-0.03, 0.03), py + random.uniform(-0.02, 0.02), 0.11),
                    (px + side * 0.06, py - 0.045, 0.13 + random.uniform(0, 0.05)),
                    (px + side * 0.11, py - 0.085, 0.03 - drop * 0.25),
                    (px + side * 0.14, py - 0.095, -0.02 - drop * 0.6),
                    (px + side * 0.15 + random.uniform(-0.02, 0.02), py - 0.09, -0.02 - drop)]
            pts = catmull(ctrl, 10)
            stems.append(Part(tube(pts, 0.0016, 6), "leaf", C(0x6B7A3A)))
            for i in range(4, len(pts) - 2, 3):
                leaves.append(leafy(pts[i], random.uniform(-1.1, 1.1), random.uniform(-125, -45), 0.095))
    make("wall_shelf_pots", pots, "decor", coll=coll, frame=sh)
    make("wall_shelf_vines", stems + leaves, "decor", coll=coll, frame=sh)


# -------------------------------------------------------------- floor lamp ---
def build_floor_lamp():
    """An arc floor lamp: a marble foot by the right wall, a steel arc over the desk and a
    big amber dome that hangs from it."""
    coll = collection("Wall")
    fl = pivot("lamp_floor", loc=(1.258, 0.117, 0.0))
    arc = catmull([(0.0, 0.0, 0.035), (0.0, 0.0, 0.9), (0.0, 0.0, 1.55), (-0.03, 0.0, 1.86), (-0.14, 0.0, 2.02), (-0.36, 0.0, 2.07),
                   (-0.58, 0.0, 1.99), (-0.72, 0.0, 1.84), (-0.79, 0.0, 1.66)], 10)
    make("lamp_floor_arc", [Part(cylinder(0.150, 0.035, 72, bev=0.010, M=T(0, 0, 0.0175)), "gloss", C(0xEDE9E0)),
                            Part(tube(arc, 0.011, 20), "steel", STEEL),
                            Part(tube(catmull([(0.04, -0.03, 0.012), (0.08, -0.12, 0.004), (0.03, -0.2, 0.004), (-0.06, -0.19, 0.004)], 8), 0.0026, 8), "soft", C(0x2A2A2A))],
         "decor", coll=coll, frame=fl)
    sp = pivot("lamp_floor_shade", loc=(-0.80, 0.0, 1.60), parent=fl)
    outside = [(0.18 * math.cos(t * math.pi / 48) ** 0.78, -0.267 + 0.243 * math.sin(t * math.pi / 48) ** 0.92) for t in range(25)]
    inside = [(0.177 * math.cos(t * math.pi / 48) ** 0.78, -0.2665 + 0.239 * math.sin(t * math.pi / 48) ** 0.92) for t in range(24, -1, -1)]
    outer, inner = lathe(outside + [(0.0, -0.024)], 96), lathe([(0.0, -0.0205)] + inside, 96)
    orient(outer, True)
    orient(inner, False)
    make("lamp_floor_shade_shell", [Part(outer, glow("EM_floor_out", 0xAA5712, 0.5, base=0x954516), smooth=60.0),
                                    Part(inner, glow("EM_floor_in", 0xFFF0DC, 2.2), smooth=60.0)],
         None, coll=coll, frame=sp, props={"glow": "floor", "kind": "shade"})
    make("lamp_floor_cap", [Part(cylinder(0.022, 0.030, 32, bev=0.004), "steel", STEEL)], "decor", coll=coll, frame=sp)
    make("lamp_floor_bulb", [Part(sphere(0.030, 24, 16, M=T(0, 0, -0.183)), glow("EM_floor_bulb", 0xFFE9C0, 9.0), uv="none")], None, coll=coll,
         frame=sp, props={"glow": "floor"})


# -------------------------------------------------------------- headphones ---
def build_headphones():
    """Over-ear headphones resting on a stand: the cups face front and back."""
    coll = collection("Desk")
    hp = pivot("desk_headphones", loc=(0.745, 0.25, TOP + 0.0025), rot=(0, 0, math.radians(7.0)))
    black, fabric, leather = C(0x1C1C1E), C(0xDCDAD4), C(0xE6DDCB)         # black band and cups, pale cushions
    band = catmull([(0, -0.104, 0.150), (0, -0.108, 0.205), (0, -0.06, 0.248), (0, 0.0, 0.256), (0, 0.06, 0.248), (0, 0.108, 0.205), (0, 0.104, 0.150)], 10)
    pad = catmull([(0, -0.062, 0.236), (0, 0.0, 0.244), (0, 0.062, 0.236)], 10)
    make("desk_headphones_band", [Part(tube(band, 0.0065, 14), "gloss", black),
                                  Part(tube(pad, 0.007, 12, radii=[0.0045 + 0.0035 * math.sin(math.pi * i / (len(pad) - 1)) for i in range(len(pad))]), "soft", leather)],
         "desk", coll=coll, frame=hp)
    cups = []
    for s in (-1, 1):
        cy = s * 0.112
        cups.append(Part(cylinder(0.043, 0.020, 56, bev=0.007, M=T(0, cy + s * 0.004, 0.150) @ R(rx=math.pi / 2)), "gloss", black))
        cups.append(Part(torus(0.034, 0.0115, 56, 16, M=T(0, cy - s * 0.012, 0.150) @ R(rx=math.pi / 2)), "soft", fabric))
        cups.append(Part(cylinder(0.029, 0.0012, 40, M=T(0, cy - s * 0.010, 0.150) @ R(rx=math.pi / 2)), "soft", C(0x2A2826), uv="none"))
        cups.append(Part(box(-0.007, 0.007, cy + s * 0.012 - 0.004, cy + s * 0.012 + 0.004, 0.176, 0.214, bev=0.002), "satin", black))
    cradle = catmull([(-0.044, 0.0, 0.252), (-0.028, 0.0, 0.240), (0.0, 0.0, 0.2365), (0.028, 0.0, 0.240), (0.044, 0.0, 0.252)], 8)
    stand = [Part(cylinder(0.050, 0.008, 56, bev=0.003), "satin", black), Part(cylinder(0.008, 0.228, 32, M=T(0, 0, 0.120)), "satin", black),
             Part(tube(cradle, 0.0055, 14), "satin", black), Part(box(-0.020, 0.020, -0.006, 0.006, 0.228, 0.244, bev=0.003), "satin", black)]
    make("desk_headphones_cups", cups, "desk", coll=coll, frame=hp)
    make("desk_headphones_stand", stand, "desk", coll=coll, frame=hp)


# ------------------------------------------------------------------ guitar ---
def build_guitar():
    """An acoustic guitar leaning in the right corner, its top towards the desk."""
    coll = collection("Wall")
    centre = Vector((1.009, 0.243, 0.267))
    up = Vector((0.016, 0.214, 0.977)).normalized()              # along the neck, bottom to head
    front = Vector((-0.45, -0.85, 0.25))
    front = (front - up * front.dot(up)).normalized()            # the soundboard, towards the room
    side = up.cross(front).normalized()
    gt = pivot("guitar", matrix=basis(side, up, front, centre), coll=coll, props={"kind": "guitar"})
    stations = [(-0.2475, 0.0), (-0.24, 0.09), (-0.21, 0.165), (-0.15, 0.193), (-0.07, 0.175), (0.0, 0.125), (0.04, 0.115),
                (0.10, 0.135), (0.16, 0.150), (0.21, 0.135), (0.24, 0.090), (0.2475, 0.0)]
    half = catmull([(w, y, 0.0) for y, w in stations], 6)
    outline = [(p.x, p.y) for p in half] + [(-p.x, p.y) for p in half[-2:0:-1]]
    rosewood, spruce, bone = C(0x35241B), C(0xDAB37C), C(0xE9DFC6)
    saddle, nut = -0.165, 0.6125                                   # the string runs from here to here
    scale = nut - saddle
    parts = [Part(extrude(outline, 0.100, bev=0.006, seg=3, M=T(0, 0, -0.100)), "gloss", rosewood, prio=lambda f: 0.15 if f.normal.z < -0.3 else 1.0),
             Part(extrude([(x * 0.992, y * 0.992) for x, y in outline], 0.0022, bev=0.0008, M=T(0, 0, -0.0002)), "gloss", spruce),
             Part(disc(0.041, 48, M=T(0, -0.015, 0.0023)), "matte", C(0x0A0806)),
             Part(torus(0.050, 0.0045, 56, 4, M=T(0, -0.015, 0.0022)), "gloss", C(0x3A2517)),
             Part(box(-0.070, 0.070, -0.182, -0.154, 0.002, 0.010, bev=0.002), "gloss", C(0x2E1D13)),
             Part(box(-0.052, 0.052, saddle - 0.0012, saddle + 0.0012, 0.010, 0.0135, bev=0.0006), "satin", bone),
             Part(box(-0.027, 0.027, 0.2475, nut, -0.024, -0.001), "gloss", C(0x7C4829)),                       # the neck
             Part(box(-0.026, 0.026, 0.090, nut, -0.001, 0.0035), "gloss", rosewood),                          # the fretboard
             Part(box(-0.031, 0.031, nut - 0.002, nut + 0.002, -0.024, 0.0060, bev=0.001), "satin", bone),
             Part(extrude([(-0.034, 0.0), (0.034, 0.0), (0.044, 0.0855), (0.0, 0.1030), (-0.044, 0.0855)], 0.014, bev=0.003,
                          M=T(0, nut, -0.018) @ R(rx=math.radians(-13.0))), "gloss", rosewood),                # the headstock
             Part(extrude([(-0.004, -0.078), (0.006, -0.070), (0.032, -0.050), (0.054, -0.072), (0.052, -0.152), (0.0, -0.156), (-0.030, -0.132)],
                          0.0008, bev=0.0004, M=T(0, 0, 0.0022)), "gloss", C(0x1A1210))]                       # the pickguard
    for n in range(1, 20):                                        # frets, closer together towards the body
        y = nut - scale * (1.0 - 2.0 ** (-n / 12.0))
        parts.append(Part(box(-0.0255, 0.0255, y - 0.0007, y + 0.0007, 0.0035, 0.0042), "chrome", CHROME))
    for s in (-1, 1):                                             # tuners, three a side
        for k in range(3):
            y = nut + 0.030 + k * 0.030
            parts.append(Part(cylinder(0.0075, 0.024, 20, bev=0.003, M=T(s * 0.052, y, -0.050) @ R(ry=math.pi / 2)), "satin", C(0xEDE3CC)))
            parts.append(Part(cylinder(0.0028, 0.018, 12, M=T(s * 0.024, y, -0.008)), "chrome", CHROME))
    for i in range(6):
        parts.append(Part(cylinder(0.0022, 0.003, 12, M=T(-0.0275 + i * 0.011, -0.172, 0.0105)), "gloss", C(0xF1EEE6)))
    make("guitar_body", parts, "decor", coll=coll, frame=gt)
    for i in range(6):                                            # each string is its own object: it shivers when plucked
        a, b = (-0.0275 + i * 0.011, saddle, 0.0145), (-0.018 + i * 0.0072, nut, 0.0095)   # from the saddle to the nut
        line = [[a[k] + (b[k] - a[k]) * j / 16 for k in range(3)] for j in range(17)]      # rings along its length, so that it can bow
        make("guitar_string_%d" % i, [Part(tube(line, 0.00105 - 0.00008 * i, 8),
                                          "chrome", C(0xE5BC8B) if i < 4 else C(0xEDEDEF))], "decor", coll=coll, frame=gt)


# ------------------------------------------------------------------- chair ---
def build_chair():
    """A swivel shell chair, turned a little to the right of the desk: a walnut shell with leather
    inside (a seat, a back that leans, a bar up each side), a pale cushion, and the plate and link
    of its pedestal. Nothing is modelled below the plate: no shot looks under the seat."""
    coll = collection("Desk")
    turn = math.radians(-18.0)                 # measured on the reference: the seat's front points 18 degrees right of the desk
    ch = pivot("chair", loc=(-0.08, -0.62, 0.0), rot=(0, 0, turn))
    leather, iron = C(0x6E4A36), C(0x2A2826)
    seat = [Part(extrude(rounded_outline(0.470, 0.440, 0.070, 8), 0.028, bev=0.009, seg=3, M=T(0, 0, 0.492)), "gloss", WALNUT),
            Part(extrude(rounded_outline(0.440, 0.400, 0.075, 8), 0.047, bev=0.016, seg=4, M=T(0, 0, 0.518)), "soft", leather)]
    shell = T(0.0, -0.225, 0.735) @ R(rx=math.radians(98.0))      # the back, leaning 8 degrees, its face towards the desk
    back = [Part(extrude(rounded_outline(0.460, 0.300, 0.070, 8), 0.022, bev=0.008, seg=3, M=shell), "gloss", WALNUT),
            Part(extrude(rounded_outline(0.420, 0.260, 0.065, 8), 0.034, bev=0.012, seg=4, M=shell @ T(0, 0, 0.020)), "soft", leather)]

    def bar(a, b, width=0.030, thick=0.011):
        """A flat bar from a to b (the chair's own frame), its wide face turned outwards."""
        a, b = Vector(a), Vector(b)
        along = (b - a).normalized()
        wide = along.cross(Vector((1, 0, 0))).normalized()
        return extrude(rounded_outline((b - a).length, width, 0.010, 4), thick, bev=0.003, seg=2,
                       M=basis(along, wide, Vector((1, 0, 0)), (a + b) / 2) @ T(0, 0, -thick / 2))
    back.append(Part(bar((-0.232, 0.185, 0.535), (-0.228, -0.205, 0.850)), "gloss", WALNUT))     # the left bar runs on up to the back's top
    back.append(Part(bar((0.232, 0.150, 0.535), (0.226, -0.170, 0.700)), "gloss", WALNUT))
    plate = extrude(rounded_outline(0.380, 0.220, 0.050, 6), 0.030, bev=0.006, seg=2, M=T(0, 0.210, 0.440))
    link = bar((0.0, 0.205, 0.480), (0.0, 0.030, 0.495), width=0.070, thick=0.022)   # the plate meets the seat by a short link
    make("chair_seat", seat + [Part(plate, "satin", iron), Part(link, "satin", iron)], "desk", coll=coll, frame=ch)
    make("chair_back", back, "desk", coll=coll, frame=ch)


# --------------------------------------------------------------------- cat ---
def blob_mesh(elements, voxel=0.006, fluff=0.0035):
    """Metaballs -> a smooth solid -> one mesh, roughened a little for fur."""
    mb = bpy.data.metaballs.new("cat_meta")
    mb.resolution = mb.render_resolution = 0.010
    for co, size in elements:
        e = mb.elements.new()
        e.co, e.type, e.radius, e.stiffness = co, "ELLIPSOID", 1.0, 2.0
        e.size_x, e.size_y, e.size_z = size
    src = bpy.data.objects.new("cat_meta", mb)
    bpy.context.scene.collection.objects.link(src)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(src.evaluated_get(dg))
    bpy.data.objects.remove(src)
    bpy.data.metaballs.remove(mb)
    tmp = bpy.data.objects.new("cat_tmp", me)
    bpy.context.scene.collection.objects.link(tmp)
    rm = tmp.modifiers.new("remesh", "REMESH")
    rm.mode, rm.voxel_size = "VOXEL", voxel
    sm = tmp.modifiers.new("smooth", "SMOOTH")
    sm.factor, sm.iterations = 1.0, 7
    if fluff > 0:
        tex = bpy.data.textures.new("cat_fur", "CLOUDS")
        tex.noise_scale, tex.noise_depth = 0.022, 3
        dp = tmp.modifiers.new("fluff", "DISPLACE")
        dp.texture, dp.strength, dp.mid_level = tex, fluff, 0.5
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    bpy.data.meshes.remove(me)
    bm = bmesh.new()
    bm.from_mesh(me2)
    bpy.data.meshes.remove(me2)
    return bm


def build_cat():
    """A white cat curled up asleep on the chair: the head low on its paws to the left, the tail
    round its flank. The body is a few lobes melted into one; the face and the tail are built."""
    coll = collection("Desk")
    root = pivot("cat", loc=(-0.07, -0.562, 0.0), rot=(0, 0, math.radians(-18.0)))   # it lies square with the chair
    body = pivot("cat_body", loc=(0.0, 0.0, 0.697), parent=root)      # it breathes: scaled about its own back
    fur, pale, pink, dark = C(0xEFEAE2), C(0xF6F2EB), C(0xD98F88), C(0x5A4A44)
    up = Vector((0, 0, 1))
    el = [((0.010, 0.000, -0.010), (0.135, 0.105, 0.080)), ((-0.060, 0.010, -0.015), (0.100, 0.095, 0.075)),
          ((0.085, 0.000, -0.025), (0.070, 0.075, 0.062)), ((-0.105, -0.005, -0.020), (0.065, 0.060, 0.052))]
    parts = [Part(blob_mesh(el), "soft", fur, smooth=60.0)]
    head = Vector((-0.090, -0.035, -0.012))
    facing = Vector((-0.62, -0.74, -0.25)).normalized()               # where the cat looks: front-left, down at its paws
    side = facing.cross(up).normalized()
    ahead = (facing - up * facing.z).normalized()
    face = T(*head) @ basis(side, ahead, up)                           # the head's own frame: x across, y towards the nose, z up
    parts.append(Part(sphere(0.052, 40, 24, M=face @ S(1.0, 1.06, 0.88)), "soft", fur, smooth=60.0))
    parts.append(Part(sphere(0.026, 28, 16, M=face @ T(0, 0.044, -0.014) @ S(1.1, 1.0, 0.82)), "soft", pale, smooth=60.0))   # the muzzle
    for s in (-1, 1):                                                  # whisker pads
        parts.append(Part(sphere(0.019, 24, 14, M=face @ T(0.019 * s, 0.030, -0.012) @ S(1.0, 1.0, 0.9)), "soft", fur, smooth=60.0))
    parts.append(Part(sphere(0.0058, 16, 10, M=face @ T(0, 0.066, -0.005) @ S(1.5, 1.0, 0.8)), "gloss", pink))
    for s in (-1, 1):                                                  # eyes shut: a dark line each
        parts.append(Part(sphere(0.0075, 20, 12, M=face @ T(0.023 * s, 0.041, 0.009) @ S(1.7, 0.45, 0.7) @ R(rz=math.radians(-14 * s))), "soft", dark, smooth=60.0))
        wide = (side * (0.85 * s) - facing * 0.35).normalized()        # ears: a thin triangle, its base from front-inner to back-outer
        tip = (up + side * (0.36 * s) - facing * 0.16).normalized()
        normal = wide.cross(tip).normalized()
        if normal.dot(facing) < 0:
            normal = -normal
        at = head + up * 0.036 + side * (0.031 * s) - facing * 0.004
        ear = basis(wide, tip, normal, at)
        parts.append(Part(extrude([(-0.020, 0.0), (0.020, 0.0), (0.004, 0.040)], 0.008, bev=0.0028, seg=2, M=ear @ T(0, 0, -0.004)), "soft", fur, smooth=50.0))
        parts.append(Part(extrude([(-0.013, 0.006), (0.012, 0.006), (0.003, 0.030)], 0.0006, bev=0.0002, seg=1, M=ear @ T(0, 0, 0.0042)), "soft", C(0xE6B4AC), smooth=0.0))
    for s in (-1, 1):                                                  # two paws tucked under the chin
        parts.append(Part(sphere(0.024, 24, 14, M=face @ T(0.021 * s, 0.062, -0.036) @ S(1.0, 1.3, 0.72)), "soft", pale, smooth=60.0))
        for k in (-1, 0, 1):                                           # whiskers
            parts.append(Part(tube([tuple(face @ Vector((0.021 * s, 0.060, -0.012 + 0.005 * k))),
                                    tuple(face @ Vector((0.075 * s, 0.105 + 0.012 * k, -0.020 + 0.012 * k)))], 0.00035, 5), "soft", C(0xE4DED4), uv="none"))
    parts.append(Part(tube(catmull([(0.105, 0.085, -0.028), (0.172, 0.030, -0.046), (0.168, -0.050, -0.052), (0.125, -0.108, -0.058), (0.060, -0.135, -0.063), (-0.010, -0.122, -0.066)], 8),
                                0.020, 14, radii=[0.021 - 0.006 * i / 47 for i in range(48)]), "soft", fur, smooth=60.0))   # the tail, round the flank
    make("cat_body_fur", parts, "desk", coll=coll, frame=body, props={"kind": "cat"})     # the parts are drawn in the body's own frame
    make("cat_cushion", [Part(extrude(rounded_outline(0.473, 0.396, 0.060, 6), 0.045, bev=0.014, seg=3, M=T(0, 0, 0.566)), "soft", C(0xE9E3D6))],
         "desk", coll=coll, frame=root)


def build():
    build_pegboard()
    build_corkboard()
    build_shelf()
    build_floor_lamp()
    build_headphones()
    build_guitar()
    build_chair()
    build_cat()
