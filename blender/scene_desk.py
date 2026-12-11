"""The desk itself and the machines on it: the table, the cutting mat, the retro keyboard,
the mouse, the monitor with its light bar, the laptop on its stand, the timer and the cables.

Positions were measured on the reference: the top is 1.6 x 0.8 m at 0.75 m, the monitor is
centred on x = -0.05, the keyboard's key field is 16 units of 18.9 mm.
"""
import json
import math
import os

import bmesh
from mathutils import Matrix, Vector

from dlib import *  # noqa: F401,F403,E402,E403

TOP = 0.75                    # the table's surface
MAT = 0.753                   # the cutting mat's surface
U = 0.0189                    # one key unit of the retro keyboard
LU = 0.288 / 14.5             # one key unit of the laptop
BUTTONS = (("brighter", 0.030, 0xE8967E), ("dimmer", 0.051, 0xD9D1C1), ("sound", 0.073, 0xE8967E), ("power", 0.096, 0xE8967E))
# Where a live HTML layer sits on a screen: a point, and the directions of the layer's right
# and up, in Blender's axes and in the frame of the screen's own node (the page turns the node's
# matrix on them). The monitor's screen is drawn in place, so its frame is the world's; the
# laptop's belongs to the lid.
OVERLAY_FLAT = {"center": [-0.05, 0.272 - 0.0004, 1.073], "right": [1.0, 0.0, 0.0], "up": [0.0, 0.0, 1.0]}
OVERLAY_LAPTOP = {"center": [0.0, -0.1065, -0.0036], "right": [1.0, 0.0, 0.0], "up": [0.0, -1.0, 0.0]}


def load_layout(name):
    """The key layout written next to the key textures by tools/textures.mjs."""
    with open(os.path.join(TEX, name)) as f:
        return json.load(f)


def c01(x):
    return 0.0 if x < 0 else 1.0 if x > 1 else x


def under(f):
    """Priority for faces on the underside of a thing that lies on a surface."""
    return 0.02 if f.normal.z < -0.3 else 1.0


# ------------------------------------------------------------------ table ---
def build_table():
    coll = collection("Desk")
    wood = textured("desk_wood.png", "satin")

    def grain(f, x, y, z):
        n = f.normal
        u = 0.01 + (x + 0.8) / 1.6 * 0.98
        v = 0.01 + (y + 0.4) / 0.8 * 0.98
        if n.z > 0.3:
            return (u, v)
        if n.z < -0.3:
            return (u, 0.003)                 # the underside is never seen
        if n.y < -0.3:
            return (u, 0.996)                 # the front edge
        if n.y > 0.3:
            return (u, 0.992)
        if n.x > 0.3:
            return (0.996, v)
        return (0.004, v)

    top = box(-0.8, 0.8, -0.4, 0.4, TOP - 0.034, TOP, bev=0.003, seg=3)
    uv_rect(top, (0, 0, 1, 1), project=grain)
    legs = []
    for x in (-0.75, 0.75):
        for y in (-0.33, 0.33):
            legs.append(box(x - 0.018, x + 0.018, y - 0.018, y + 0.018, 0.004, TOP - 0.034, bev=0.003))
            legs.append(box(x - 0.014, x + 0.014, y - 0.014, y + 0.014, 0.0, 0.004, bev=0.001))
    rail = box(-0.768, 0.768, 0.30, 0.318, 0.62, 0.70, bev=0.002)              # a rail at the back, out of sight
    make("desk_table", [Part(top, wood, uv="fixed", prio=under)]
         + [Part(b, "satin", C(0xE4E1DB), prio=under) for b in legs]
         + [Part(rail, "satin", C(0xE4E1DB), uv="none")], "desk", coll=coll)
    # a power strip on the floor by the back rail
    make("desk_power", [Part(box(0.21, 0.47, 0.392, 0.436, 0.0, 0.028, bev=0.004), "matte", C(0xF1EEE8), prio=under),
                        Part(box(0.225, 0.265, 0.386, 0.396, 0.006, 0.022, bev=0.001), "gloss", C(0xD9483A)),
                        Part(tube(catmull([(0.47, 0.414, 0.012), (0.6, 0.43, 0.006), (0.8, 0.44, 0.004), (1.0, 0.444, 0.004)]), 0.003, 8),
                             "soft", C(0x2A2A2A))], "desk", coll=coll, props={"kind": "power"})
    # the self-healing cutting mat
    x0, y0, w, d = -0.4725, -0.397, 0.781, 0.570
    mat = box(x0, x0 + w, y0, y0 + d, TOP, MAT, bev=0.0015, seg=2)
    uv_rect(mat, (0, 0, 1, 1), project=lambda f, x, y, z: (0.01 + (x - x0) / w * 0.98, 0.01 + (y - y0) / d * 0.98) if f.normal.z > 0.3 else (0.5, 0.5))
    make("desk_mat", [Part(mat, textured("cutting_mat.png", "matte"), uv="fixed", wh=(w, d), prio=under)], "desk", coll=coll)


# --------------------------------------------------------------- keyboard ---
def keycap(w, d, h, tilt, cell):
    """A sculpted cap: a rounded base, sloped sides and a dished top. Its UVs fill its cell of the key atlas."""
    bm = bmesh.new()
    lay = bm.loops.layers.uv.new("UVMap")
    cu0, cv0, cw, ch = cell
    uv_of, rings = {}, []
    for hw, hd, dz, inset in ((w / 2, d / 2, 0.0, 0.985), (w / 2 - 0.0004, d / 2 - 0.0004, h * 0.5, 0.90),
                              (w / 2 - 0.0028, d / 2 - 0.0028, h, 0.76), (w / 2 - 0.0042, d / 2 - 0.0042, h - 0.0003, 0.64),
                              ((w / 2 - 0.0042) * 0.45, (d / 2 - 0.0042) * 0.45, h - 0.0008, 0.34)):
        ring = []
        for x, y in rounded_outline(2 * hw, 2 * hd, min(hw, hd) * 0.22, 3):
            v = bm.verts.new((x, y, dz + math.tan(tilt) * y))
            uv_of[v] = (cu0 + (0.5 + inset * x / hw * 0.5) * cw, cv0 + (0.5 + inset * y / hd * 0.5) * ch)
            ring.append(v)
        rings.append(ring)
    centre = bm.verts.new((0.0, 0.0, h - 0.0011))
    uv_of[centre] = (cu0 + cw / 2, cv0 + ch / 2)
    for a, b in zip(rings, rings[1:]):
        for k in range(len(a)):
            bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
    top = rings[-1]
    for k in range(len(top)):
        bm.faces.new((top[k], top[(k + 1) % len(top)], centre))
    for f in bm.faces:
        for l in f.loops:
            l[lay].uv = uv_of[l.vert]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_keyboard():
    coll = collection("Desk")
    kb = pivot("desk_keyboard", loc=(-0.013, -0.037, MAT), rot=(math.radians(4.5), 0, 0))
    keys_tex = textured("kb_keys.png", "satin")
    heights = (0.0135, 0.0118, 0.0098, 0.0086, 0.0096, 0.0110)
    tilts = (9.0, 6.0, 2.5, 0.0, -3.5, -6.0)
    parts, codes = [], []
    for k in load_layout("kb_layout.json"):
        row, x, w = k["row"], k["x"], k["w"]
        cx = (x + w / 2) * U - 8 * U
        cy = 0.0395 - (row + 0.5) * U
        cell = (x / 16.0, 1.0 - (row + 1) / 6.0, w / 16.0, 1.0 / 6.0)
        parts.append(Part(keycap(w * U - 0.0016, U - 0.0016, heights[row], math.radians(tilts[row]), cell), keys_tex,
                          uv="fixed", M=T(cx, cy, 0.0165)))         # the cap's top gets its own chart in the light map
        codes.append(k["code"])
    make("desk_keyboard_keys", parts, "desk", coll=coll, frame=kb, props={"codes": codes})

    cream = C(0xE9E0CC)
    case = [box(-0.1485, 0.1485, -0.083, 0.083, 0.0, 0.0165, bev=0.003),
            box(-0.1485, 0.1485, 0.0385, 0.083, 0.0165, 0.031, bev=0.0025),
            box(-0.1485, -0.1395, -0.083, 0.0385, 0.0165, 0.0255, bev=0.002),
            box(0.1395, 0.1485, -0.083, 0.0385, 0.0165, 0.0255, bev=0.002),
            box(-0.1485, 0.1485, -0.083, -0.0765, 0.0165, 0.0225, bev=0.002)]
    screws = [cylinder(0.0022, 0.0008, 12, M=T(x, y, 0.0165)) for x in (-0.1435, 0.1435) for y in (-0.079, 0.079)]
    screws.append(cylinder(0.0022, 0.0008, 12, M=T(-0.089, 0.043, 0.031)))
    make("desk_keyboard_case", [Part(b, "satin", cream, prio=under) for b in case] + [Part(s, "steel", C(0x3A3A3A)) for s in screws]
         + [Part(box(-0.128, -0.050, 0.0505, 0.0735, 0.031, 0.0326, bev=0.001), "gloss", C(0x3A2A1E))],
         "desk", coll=coll, frame=kb)
    screen("desk_keyboard_lcd", 0.068, 0.017, T(-0.089, 0.062, 0.03275), glow("EM_lcd", 0xFFB02E, 2.0, "kb_lcd.png"), coll,
           props={"glow": "base", "kind": "screen"}, frame=kb)
    for i, (name, col, power) in enumerate((("green", 0x7CFFAA, 3.0), ("amber", 0xFFCB59, 3.0), ("off", 0x89FFAA, 0.0))):
        make("desk_keyboard_led_%d" % i, [Part(cylinder(0.0014, 0.0012, 12, M=T(-0.045 + 0.0075 * i, 0.062, 0.0316)),
                                                glow("EM_led_%s" % name, col, power), uv="none", smooth=0)],
             None, coll=coll, frame=kb)
    knob = pivot("desk_keyboard_knob", loc=(-0.012, 0.062, 0.031), parent=kb)
    make("desk_keyboard_knob_body", [Part(cylinder(0.0125, 0.0115, 40, bev=0.0015, M=T(0, 0, 0.006)), "gloss", C(0x3B2B20)),
                                     Part(box(-0.0008, 0.0008, -0.001, 0.0095, 0.0116, 0.0119), "satin", C(0xE6DCC6))],
         "desk", coll=coll, frame=knob)
    icons = textured("kb_icons.png", "satin")
    for i, (name, x, col) in enumerate(BUTTONS):
        btn = pivot("desk_keyboard_btn_%s" % name, loc=(x, 0.062, 0.031), parent=kb, props={"action": name})
        b = box(-0.0073, 0.0073, -0.0073, 0.0073, 0.0, 0.0062, bev=0.0018, seg=3)
        cell = (i / 4.0, 0.0, 0.25, 1.0)
        uv_rect(b, cell, select=lambda f: f.normal.z > 0.9, project=lambda f, px, py, pz: (0.5 + px / 0.0146 * 0.9, 0.5 + py / 0.0146 * 0.9))
        uv_rect(b, cell, select=lambda f: f.normal.z <= 0.9, project=lambda f, px, py, pz: (0.5, 0.03))
        make("desk_keyboard_btn_%s_body" % name, [Part(b, icons, uv="fixed", wh=(0.0146, 0.0146))], "desk", coll=coll, frame=btn)
    # the coiled cable: out of the keyboard's back corner, two loops on the mat, then up behind the monitor
    c0 = WM["desk_keyboard"] @ Vector((0.10, 0.083, 0.006))
    coil = [(0.215 + 0.044 * math.cos(math.radians(150 + i * 27)), -0.125 + 0.044 * math.sin(math.radians(150 + i * 27)),
             MAT + 0.0022 + 0.0008 * (i % 2)) for i in range(26)]
    pts = [tuple(c0), (0.17, 0.03, 0.7575), (0.205, -0.04, 0.7565)] + coil \
        + [(0.27, -0.075, 0.7565), (0.305, 0.05, 0.7565), (0.315, 0.25, 0.76), (0.30, 0.36, 0.80), (0.285, 0.40, 0.84)]
    make("desk_cable_keyboard", [Part(tube(catmull(pts, 6), 0.0022, 9), "satin", C(0xEDEAE2))], "desk", coll=coll)


# ------------------------------------------------------------------ mouse ---
MA, MB = 0.0405, 0.0635


def _rho(x, y):
    a = MA * (1.0 - 0.16 * c01(-y / MB))
    return ((abs(x) / a) ** 2.6 + (abs(y + 0.008) / 0.060) ** 2.6) ** (1 / 2.6)


def _mz(x, y):
    r = _rho(x, y)
    if r >= 1.0:
        return 0.0
    return 0.040 * (1.0 - 0.30 * c01(-y / MB + 0.2)) * (1.0 - r ** 2.1) ** 0.62


def build_mouse():
    """A low pebble of a mouse; its shell is split into two buttons and a body, each its own mesh."""
    coll = collection("Desk")
    ms = pivot("desk_mouse", loc=(0.221, -0.100, MAT))
    split, gap = -0.012, 0.0007
    shells = {"left": [], "right": [], "body": []}
    n, m, verts, inside = 40, 56, {}, {}
    for j in range(m + 1):
        for i in range(n + 1):
            x, y = -MA + 2 * MA * i / n, -MB + 2 * MB * j / m
            inside[(i, j)] = _rho(x, y) < 1.0
            if inside[(i, j)]:
                verts[(i, j)] = (x, y, _mz(x, y))
    for j in range(m):
        for i in range(n):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if not all(inside[p] for p in q):
                continue
            cx = sum(verts[p][0] for p in q) / 4
            cy = sum(verts[p][1] for p in q) / 4
            shells["left" if cy < split and cx < -gap else "right" if cy < split and cx > gap else "body"].append(q)
    for name, faces in shells.items():
        bm, cache, rim = bmesh.new(), {}, {}
        for q in faces:
            bm.faces.new([cache.setdefault(p, bm.verts.new(verts[p])) for p in q])
            for a, b in zip(q, q[1:] + q[:1]):
                rim[frozenset((a, b))] = rim.get(frozenset((a, b)), 0) + 1
        if name != "body":                       # a skirt, so a pressed button leaves no gap
            for e, count in rim.items():
                if count == 1:
                    a, b = sorted(e)
                    bm.faces.new([cache[a], cache[b], bm.verts.new((verts[b][0], verts[b][1], -0.0016)),
                                  bm.verts.new((verts[a][0], verts[a][1], -0.0016))])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        make("desk_mouse_%s" % name, [Part(bm, "satin", C(0xDDD7CB) if name == "body" else C(0xE2DCD0))], "desk", coll=coll, frame=ms)
    make("desk_mouse_trim", [Part(cube((0.024, 0.013, 0.004), bev=0.0015, M=T(0.0, 0.036, 0.0345)), "gloss", C(0x55524E)),
                             Part(cylinder(0.0016, 0.0006, 12, M=T(0.0, 0.022, 0.0389)), "chrome", C(0xCFCBC4), uv="none"),
                             Part(box(-0.0006, 0.0006, 0.012, 0.020, 0.0376, 0.0382), "gloss", C(0x3A3835))],
         "desk", coll=coll, frame=ms)
    wheel = pivot("desk_mouse_wheel", loc=(0.0, -0.020, 0.0305), parent=ms)
    make("desk_mouse_wheel_body", [Part(cylinder(0.0062, 0.0075, 24, bev=0.0008, M=R(ry=math.pi / 2)), "soft", C(0x3A3835))],
         "desk", coll=coll, frame=wheel)


# ---------------------------------------------------------------- monitor ---
def build_monitor():
    coll = collection("Desk")
    dark, cx, fz, bz = C(0x1C1C1E), -0.05, 0.272, 0.304
    panel = [box(cx - 0.31, cx + 0.31, fz + 0.006, bz, 0.88, 1.25, bev=0.004, seg=3),
             box(cx - 0.29, cx + 0.29, fz, fz + 0.006, 0.89, 1.24, bev=0.0015)]
    stand = [box(cx - 0.13, cx + 0.13, 0.195, 0.385, TOP, TOP + 0.014, bev=0.006, seg=4),
             box(cx - 0.045, cx + 0.035, 0.30, 0.336, TOP + 0.014, 1.0, bev=0.004),
             box(cx - 0.05, cx + 0.04, bz - 0.002, bz + 0.022, 0.98, 1.06, bev=0.003)]
    mon = pivot("desk_monitor")                      # what a click on any part of it works on
    make("desk_monitor_body", [Part(p, "matte", dark) for p in panel] + [Part(s, "satin", C(0x232325)) for s in stand],
         "desk", coll=coll, frame=mon)
    make("desk_monitor_led", [Part(cylinder(0.0012, 0.0006, 10, M=T(cx + 0.27, fz - 0.0002, 0.895) @ R(rx=math.pi / 2)), "chrome", C(0xFFFFFF), uv="none")],
         None, coll=coll, frame=mon, props={"kind": "led"})
    screen("desk_monitor_screen", 0.600, 0.338, T(cx, fz - 0.0004, 1.073) @ R(rx=math.pi / 2),
           glow("EM_monitor", 0xFFFFFF, 1.0, "monitor_wallpaper.png"), coll, props={"glow": "base", "kind": "screen", "overlay": OVERLAY_FLAT}, frame=mon)
    # the light bar clipped on top of the panel
    bar = [box(cx - 0.231, cx + 0.231, 0.262, 0.312, 1.252, 1.274, bev=0.004, seg=3),
           box(cx - 0.045, cx + 0.045, bz, bz + 0.012, 1.12, 1.27, bev=0.002),
           box(cx - 0.03, cx + 0.03, 0.30, 0.312, 1.25, 1.292, bev=0.003)]
    make("desk_monitor_bar", [Part(b, "matte", C(0x2A2A2C)) for b in bar], "desk", coll=coll)
    led = quad((cx - 0.215, 0.2645, 1.2525), (cx + 0.215, 0.2645, 1.2525), (cx + 0.215, 0.276, 1.2565), (cx - 0.215, 0.276, 1.2565), (0, -0.2, -1))
    uv_rect(led, (0, 0, 1, 1))
    make("desk_monitor_bar_led", [Part(led, glow("EM_screenbar", 0xFFDDB3, 4.0), uv="fixed", smooth=0)], None, coll=coll, props={"glow": "screenbar"})


# ----------------------------------------------------------------- laptop ---
def build_laptop():
    coll = collection("Desk")
    lp = pivot("desk_laptop", loc=(0.5, 0.17, 0.823), rot=(math.radians(11.7), 0, 0))
    alu, black = C(0x4C4C50), C(0x1C1C1E)          # a dark grey machine
    base = [box(-0.159, 0.159, -0.113, 0.113, 0.0, 0.0112, bev=0.0035, seg=3),
            box(-0.147, 0.147, -0.092, 0.036, 0.0112, 0.0116, bev=0.002),
            box(-0.088, 0.088, -0.106, -0.046, 0.0112, 0.0115, bev=0.001)]
    tray = [box(-0.19, 0.19, -0.16, 0.15, -0.006, 0.0, bev=0.002),
            box(-0.19, 0.19, -0.166, -0.152, 0.0, 0.011, bev=0.002)]
    make("desk_laptop_base", [Part(b, "satin", alu, prio=under) for b in base] + [Part(t, "satin", black, prio=under) for t in tray],
         "desk", coll=coll, frame=lp)
    keys_tex, parts = textured("laptop_keys.png", "satin"), []
    for k in load_layout("laptop_layout.json"):
        w, x, row = k["w"], k["x"], k["row"]
        cx, cy = (x + w / 2) * LU - 7.25 * LU, 0.0305 - (row + 0.5) * (0.118 / 6)
        b = box(-w * LU / 2 + 0.0008, w * LU / 2 - 0.0008, -0.0083, 0.0083, 0.0, 0.0016, bev=0.0004, seg=1)
        cell = (x / 14.5, 1.0 - (row + 1) / 6.0, w / 14.5, 1.0 / 6.0)
        uv_rect(b, cell, select=lambda f: f.normal.z > 0.5, project=lambda f, px, py, pz: (0.5 + px / (w * LU) * 0.9, 0.5 + py / 0.0166 * 0.9))
        uv_rect(b, cell, select=lambda f: f.normal.z <= 0.5, project=lambda f, px, py, pz: (0.5, 0.03))
        parts.append(Part(b, keys_tex, uv="fixed", wh=(w * LU, LU), M=T(cx, cy, 0.0116)))
    make("desk_laptop_keys", parts, "desk", coll=coll, frame=lp)
    lid = pivot("desk_laptop_lid", loc=(0.0, 0.108, 0.0075), rot=(math.radians(-97.0), 0, 0), parent=lp)
    shell = box(-0.1485, 0.1485, -0.225, 0.0, -0.0035, 0.002, bev=0.0025, seg=3)
    make("desk_laptop_lid_shell", [Part(shell, "satin", alu)], "desk", coll=coll, frame=lid)
    # a millimetre proud of the lid's face (at -0.0035): two faces closer than that flicker against each other on the page
    scr = quad((-0.1435, -0.197, -0.0045), (0.1435, -0.197, -0.0045), (0.1435, -0.016, -0.0045), (-0.1435, -0.016, -0.0045), (0, 0, -1))
    # the lid's free edge is the top of the screen once it stands open, so the image's up is -Y
    uv_rect(scr, (0, 0, 1, 1), project=lambda f, x, y, z: ((x + 0.1435) / 0.287, (-0.016 - y) / 0.181))
    make("desk_laptop_screen", [Part(scr, glow("EM_laptop", 0xFFFFFF, 1.0, "laptop_screen.png"), uv="fixed", smooth=0)],
         None, coll=coll, frame=lid, props={"glow": "base", "kind": "screen", "overlay": OVERLAY_LAPTOP})
    # the black metal stand under the laptop
    stand = [box(0.31, 0.69, 0.0, 0.34, TOP + 0.0025, TOP + 0.007, bev=0.003),
             box(0.33, 0.352, 0.29, 0.33, TOP + 0.007, 0.85, bev=0.003), box(0.648, 0.67, 0.29, 0.33, TOP + 0.007, 0.85, bev=0.003),
             box(0.33, 0.352, 0.02, 0.05, TOP + 0.007, 0.795, bev=0.003), box(0.648, 0.67, 0.02, 0.05, TOP + 0.007, 0.795, bev=0.003),
             box(0.335, 0.345, 0.03, 0.32, TOP + 0.007, 0.77, bev=0.002), box(0.655, 0.665, 0.03, 0.32, TOP + 0.007, 0.77, bev=0.002)]
    make("desk_laptop_stand", [Part(s, "satin", black) for s in stand], "desk", coll=coll)
    make("desk_cable_laptop", [Part(tube(catmull([(0.345, 0.21, 0.836), (0.31, 0.27, 0.80), (0.295, 0.33, 0.7565), (0.26, 0.395, 0.7555),
                                                 (0.20, 0.43, 0.76), (0.12, 0.44, 0.78)]), 0.0024, 9), "satin", C(0xEDEAE2)),
                                Part(tube(catmull([(-0.05, 0.345, 0.80), (-0.03, 0.39, 0.7565), (0.06, 0.42, 0.756), (0.19, 0.415, 0.78)]), 0.0025, 9),
                                     "soft", C(0x232323))], "desk", coll=coll)


# ------------------------------------------------------------------ timer ---
def build_timer():
    coll = collection("Desk")
    tm = pivot("desk_timer", loc=(-0.041, 0.240, TOP + 0.008))
    # a wedge on its side: the profile lies in the YZ plane and is 11.8 cm wide
    wedge = extrude([(-0.046, 0.0), (0.046, 0.0), (0.046, 0.052), (0.030, 0.068), (-0.023, 0.064)], 0.118, bev=0.006, seg=3)
    perm = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))      # (x, y, z) -> (z, x, y)
    make("desk_timer_body", [Part(wedge, "soft", C(0x6E6B66), M=T(-0.059, 0, 0) @ perm, prio=under),   # centred: the shift comes after the turn
                             Part(box(-0.0505, 0.0505, -0.0375, 0.0375, -0.008, 0.0, bev=0.003), "soft", C(0x141414), prio=under)],
         "desk", coll=coll, frame=tm)
    tilt = math.radians(70.25)                       # the front face leans back 20 degrees: its screen looks up at the visitor
    face = T(0, -0.0345 - 0.0006 * 0.94, 0.032 + 0.0006 * 0.337) @ R(rx=tilt)
    make("desk_timer_panel", [Part(extrude(rounded_outline(0.092, 0.056, 0.009, 5), 0.0012, bev=0.0004, seg=1), "gloss", C(0x0C0C0D), M=face)],
         "desk", coll=coll, frame=tm)
    screen("desk_timer_screen", 0.082, 0.051, face @ T(0, 0, 0.0014), glow("EM_timer", 0xFFFFFF, 2.5, "timer_face.png"), coll,
           props={"glow": "base", "kind": "screen"}, frame=tm)
    kn = pivot("desk_timer_knob", loc=(0.059, 0.012, 0.030), parent=tm)
    make("desk_timer_knob_body", [Part(cylinder(0.0195, 0.020, 32, bev=0.002, M=T(0.010, 0, 0) @ R(ry=math.pi / 2)), "satin", C(0xC97B4A)),
                                  Part(cylinder(0.0155, 0.0006, 32, M=T(0.0202, 0, 0) @ R(ry=math.pi / 2)), "satin", C(0xD98D5B))],
         "desk", coll=coll, frame=kn)


def build():
    build_table()
    build_keyboard()
    build_mouse()
    build_monitor()
    build_laptop()
    build_timer()
