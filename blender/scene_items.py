"""The smaller things on the desk: the phone, the tablet, the camera, the mug with its
tickets, the badge on its lanyard, the steel stencil, the sketchbook, the microphone, the
night light and the snake plant."""
import math
import random

import bmesh
from mathutils import Matrix

from dlib import *  # noqa: F401,F403,E402,E403

TOP = 0.75
# (x, y, z) -> (z, x, y): a profile drawn in XY then stands upright in the YZ plane
PERM = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def flat(w, h, M):
    """A textured quad (w across, h up): UVs over its own bounds, then placed by M."""
    bm = plane(w, h)
    uv_rect(bm, (0, 0, 1, 1))
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    return bm


def ring_uv(height):
    """UVs for a thing turned on a lathe: around, then up."""
    return lambda f, x, y, z: ((math.atan2(y, x) / math.tau + 0.75) % 1.0, z / height)


def underside(f):
    return 0.05 if f.normal.z < -0.3 else 1.0


# ------------------------------------------------------------------ phone ---
def build_phone():
    coll = collection("Desk")
    ph = pivot("desk_phone", loc=(-0.330, -0.270, 0.753), rot=(0, 0, math.radians(-35)))
    body = extrude(rounded_outline(0.0735, 0.1495, 0.0115, 8), 0.0090, bev=0.0032, seg=4)
    buttons = [box(-0.0385, -0.0365, 0.012, 0.030, 0.003, 0.0065, bev=0.0008),
               box(-0.0385, -0.0365, 0.036, 0.050, 0.003, 0.0065, bev=0.0008),
               box(0.0365, 0.0385, -0.036, -0.014, 0.003, 0.0065, bev=0.0008)]
    make("desk_phone_body", [Part(body, "soft", C(0x3B393A), prio=underside)] + [Part(b, "satin", C(0x8E8A86)) for b in buttons],
         "desk", coll=coll, frame=ph)
    screen("desk_phone_screen", 0.0655, 0.1415, T(0, 0, 0.00905), glow("EM_phone", 0xFFFFFF, 1.2, "phone_screen.png"), coll,
           props={"glow": "phone", "kind": "screen"}, frame=ph)


# ------------------------------------------------------------------- iPad ---
def build_ipad():
    coll = collection("Desk")
    ip = pivot("desk_ipad", loc=(-0.631, 0.045, TOP + 0.002), rot=(math.radians(-12), 0, math.radians(5)))
    body = box(-0.0685, 0.0685, -0.0031, 0.0031, 0.0, 0.182, bev=0.0038, seg=3)
    lens = cylinder(0.011, 0.0012, 24, M=T(0.0, 0.0033, 0.172) @ R(rx=-math.pi / 2))
    make("desk_ipad_body", [Part(body, "satin", C(0x2C2C2E)), Part(lens, "gloss", C(0x141416), uv="none")], "desk", coll=coll, frame=ip)
    screen("desk_ipad_screen", 0.124, 0.171, T(0, -0.0038, 0.0905) @ R(rx=math.pi / 2),        # 0.7 mm in front of the body's face
           glow("EM_ipad", 0xFFFFFF, 1.0, "ipad_still.png"), coll, props={"glow": "base", "kind": "screen"}, frame=ip)
    # the folded cover it leans on, and its rubber foot
    wedge = extrude([(0.004, 0.0), (0.062, 0.0), (0.004, 0.118)], 0.100, bev=0.002, M=T(-0.05, 0, 0) @ PERM)   # the shift comes after the turn
    make("desk_ipad_stand", [Part(wedge, "matte", C(0x55565A)),
                             Part(box(-0.050, 0.050, -0.020, 0.070, -0.002, 0.0, bev=0.001), "soft", C(0x1C1C1C))],
         "desk", coll=coll, frame=ip)


# ----------------------------------------------------------------- camera ---
def build_camera():
    coll = collection("Desk")
    cam = pivot("desk_camera", loc=(-0.601, -0.199, TOP + 0.003), rot=(0, 0, math.radians(128)))
    turn = pivot("desk_camera_turn", parent=cam, props={"shown": [0.0, 0.0, 50.0]})   # a click turns it to face the visitor
    olive, dark = C(0x7E7F72), C(0x272421)
    body = [box(-0.0605, 0.0605, -0.035, 0.035, 0.004, 0.060, bev=0.006, seg=4),
            box(-0.0605, 0.0605, -0.035, 0.035, 0.058, 0.071, bev=0.004, seg=3),
            box(-0.0625, -0.0605, -0.030, 0.030, 0.012, 0.050, bev=0.002),       # the leather band
            box(-0.022, 0.022, -0.030, -0.002, 0.070, 0.080, bev=0.002)]        # the viewfinder bump
    dials = [cylinder(0.011, 0.009, 32, bev=0.0012, M=T(x, 0.012, 0.0755)) for x in (-0.040, 0.0, 0.040)]
    lens = [cylinder(0.0245, 0.030, 48, bev=0.0015, M=T(0.012, 0.050, 0.036) @ R(rx=-math.pi / 2)),
            cylinder(0.0215, 0.005, 48, M=T(0.012, 0.0665, 0.036) @ R(rx=-math.pi / 2)),
            cylinder(0.0185, 0.0012, 48, M=T(0.012, 0.0694, 0.036) @ R(rx=-math.pi / 2))]
    parts = [Part(b, "gloss", olive, prio=underside) for b in body[:2]] + [Part(body[2], "soft", dark), Part(body[3], "gloss", dark)]
    parts += [Part(d, "gloss", dark) for d in dials]
    parts += [Part(lens[0], "gloss", dark), Part(lens[1], "chrome", C(0xD8D5CC), uv="none"), Part(lens[2], "gloss", C(0x0C1020), uv="none"),
              Part(cylinder(0.0045, 0.0012, 16, M=T(-0.052, -0.012, 0.0716)), "gloss", C(0xCB2727), uv="none"),
              Part(torus(0.006, 0.0016, 20, 8, M=T(-0.064, -0.020, 0.052) @ R(ry=math.pi / 2)), "chrome", C(0xD8D5CC)),
              Part(torus(0.006, 0.0016, 20, 8, M=T(0.064, -0.020, 0.052) @ R(ry=math.pi / 2)), "chrome", C(0xD8D5CC))]
    make("desk_camera_body", parts, "desk", coll=coll, frame=turn)
    # the screen folded flat against the left end; the clip swings it out and tilts it up
    hinge = pivot("desk_camera_screen", loc=(-0.0645, 0.024, 0.031), rot=(0, 0, math.radians(90)), parent=turn,
                  props={"shown": [38.0, 0.0, 44.0], "shut": [0.0, 0.0, 90.0]})
    make("desk_camera_screen_body", [Part(box(-0.054, 0.0, -0.0032, 0.0032, -0.0215, 0.0215, bev=0.0022, seg=3), "gloss", dark)],
         "desk", coll=coll, frame=hinge)
    screen("desk_camera_display", 0.046, 0.037, T(-0.028, 0.0040, 0.0) @ R(ry=math.pi) @ R(rx=-math.pi / 2),     # out of the screen's box: faces +Y, its top at +Z
           glow("EM_camera_display", 0xFFFFFF, 1.5, "camera_display.png"), coll, props={"kind": "screen"}, frame=hinge)
    # the orange rope strap, looped on the desk in front of the camera
    pts = [(0.062, -0.020, 0.052), (0.085, -0.045, 0.020), (0.100, -0.085, 0.0045), (0.070, -0.135, 0.0045), (0.000, -0.160, 0.0045),
           (-0.070, -0.150, 0.0045), (-0.125, -0.110, 0.0045), (-0.150, -0.055, 0.0045), (-0.140, -0.010, 0.0045),
           (-0.110, 0.004, 0.0045), (-0.085, -0.005, 0.020), (-0.062, -0.020, 0.052)]
    make("desk_camera_strap", [Part(tube(catmull(pts, 9), 0.0055, 12), "soft", C(0xCC6A46))], "desk", coll=coll, frame=turn)


# ------------------------------------------------------------ mug & tickets ---
def build_mug():
    coll = collection("Desk")
    cx, cy, z0 = -0.361, 0.0, TOP + 0.0025
    prof = [(0, 0), (0.044, 0), (0.050, 0.004), (0.052, 0.03), (0.052, 0.088), (0.050, 0.094), (0.046, 0.094), (0.047, 0.088), (0.047, 0.012), (0.044, 0.008), (0, 0.008)]
    mug = lathe(prof, 56)
    uv_rect(mug, (0, 0, 1, 1), project=ring_uv(0.094), wrap=True)
    handle = [(cx + 0.050 + 0.030 * math.cos(math.radians(a)), cy, z0 + 0.050 + 0.030 * math.sin(math.radians(a))) for a in range(-78, 79, 6)]
    make("desk_mug", [Part(mug, textured("mug_glaze.png", "satin"), uv="fixed", wh=(0.33, 0.21),
                           lm=lathe_uv([(r, z + z0) for r, z in prof], at=(cx, cy, 0.0)), M=T(cx, cy, z0)),
                      Part(tube(handle, 0.006, 12), "satin", C(0xC7963F))], "desk", coll=coll)
    # two printed tickets stand in the mug; the first of them lifts out
    for name, loc, rot in (("desk_ticket_a", (-0.366, -0.004, TOP + 0.030), (8.0, -11.0, 4.0)),
                           ("desk_ticket_b", (-0.356, 0.006, TOP + 0.026), (-5.0, 13.0, -6.0))):
        tk = pivot(name, loc=loc, rot=tuple(math.radians(a) for a in rot), props={"shown": [0.0, 0.0, 0.036, 14.0]})
        front = flat(0.056, 0.165, T(0, -0.00015, 0.0825) @ R(rx=math.pi / 2))
        back = flat(0.056, 0.165, T(0, 0.00015, 0.0825) @ R(rx=math.pi / 2))
        flip(back)
        make(name + "_body", [Part(front, textured("ticket_front.png", "paper"), uv="fixed", wh=(0.056, 0.165), smooth=0),
                              Part(back, textured("ticket_back.png", "paper"), uv="fixed", smooth=0)],
             "desk", coll=coll, frame=tk)


# ------------------------------------------------------------------ badge ---
def build_badge():
    coll = collection("Desk")
    loop = [(0.086, -0.243), (0.030, -0.234), (-0.060, -0.226), (-0.135, -0.240), (-0.166, -0.285), (-0.140, -0.350),
            (-0.070, -0.392), (0.020, -0.394), (0.095, -0.352), (0.126, -0.292), (0.104, -0.248), (0.092, -0.244)]
    make("desk_badge_lanyard", [Part(ribbon(catmull([(x, y, 0.7542) for x, y in loop], 10), 0.015), "strap", C(0xE39A8A))],
         "desk", coll=coll)
    make("desk_badge_clip", [Part(box(0.082, 0.100, -0.258, -0.240, 0.7545, 0.7605, bev=0.0015), "chrome", C(0xD6D3CC)),
                             Part(torus(0.0055, 0.0012, 20, 8, M=T(0.091, -0.250, 0.7645) @ R(rx=math.pi / 2)), "chrome", C(0xD6D3CC))],
         "desk", coll=coll)
    # the card hangs from the clip, its plain side up; a click turns it over about its long axis,
    # and the printed side (with the button) comes up
    card = pivot("desk_badge_card", loc=(0.0905, -0.249, 0.7545 + 0.0009), rot=(0, math.radians(180.0), math.radians(26.6)))
    # the printed faces sit 0.3 mm outside the card's rim (its caps are at +-0.0004): two faces that share a depth
    # flicker against each other on the page. The lower cap is kept: dropping it would change the rim's chart in
    # the light map and re-lay the whole atlas, which the baked maps on disk were not laid out for.
    front = flat(0.085, 0.125, T(0, -0.0625, 0.0007))
    back = flat(0.085, 0.125, T(0, -0.0625, -0.0007))
    flip(back)
    # the underside reads the right way round once the card has been turned over about its long axis
    uv_rect(back, (0, 0, 1, 1), project=lambda f, x, y, z: ((0.0425 - x) / 0.085, (y + 0.125) / 0.125))
    edge = box(-0.0425, 0.0425, -0.125, 0.0, -0.0004, 0.0004)
    rim(edge)
    make("desk_badge_card_body", [Part(front, textured("badge_front.png", "satin"), uv="fixed", wh=(0.085, 0.125), smooth=0),
                                  Part(back, textured("badge_back.png", "satin"), uv="fixed", prio=lambda f: 1.0, smooth=0),   # face up once flipped
                                  Part(edge, "paper", C(0xF2EFE8))],
         "desk", coll=coll, frame=card)


# ---------------------------------------------------------------- stencil ---
def build_stencil():
    coll = collection("Desk")
    plate = pivot("desk_stencil_plate", loc=(0.440, -0.0603, TOP + 0.0007), rot=(0, 0, math.radians(-29.5)),
                  props={"rest": [0.440, -0.0603, 0.0007, -29.5], "shown": [0.718, -0.085, 0.0015, 74.0]})
    make("desk_stencil_plate_body", [Part(flat(0.213, 0.137, T(0, 0, 0)), textured("stencil.png", "thin", alpha=True), uv="fixed", wh=(0.213, 0.137), smooth=0)],
         "desk", coll=coll, frame=plate)
    card = pivot("desk_stencil_card", loc=(0.718, -0.085, TOP + 0.0003), rot=(0, 0, math.radians(-16.0)))
    make("desk_stencil_card_body", [Part(flat(0.140, 0.240, T(0, 0, 0.0003)), textured("stencil_card.png", "paper"), uv="fixed", wh=(0.14, 0.24), smooth=0),
                                    Part(rim(box(-0.070, 0.070, -0.120, 0.120, 0.0, 0.0003)), "paper", C(0xEFE8D8))],   # its top is the printed face
         "desk", coll=coll, frame=card)


# ------------------------------------------------------------ sketchbook ---
PAGE_W, PAGE_H = 0.172, 0.222


def _page(side, tex, x0, z, over=False):
    """One page of the open sketchbook in the book's frame, from x0 to x0 + PAGE_W.
    A spread image holds the left page in its left half and the right page in its right half;
    the left page's spine edge is its right edge, the right page's its left edge.
    over: the underside of the turning leaf (the next spread's left page, read once it has turned)."""
    # s runs from the page's spine edge (0) to its outer edge (1)
    s = (lambda x: (x + PAGE_W / 2) / PAGE_W) if side == "right" else (lambda x: (x - PAGE_W / 2) / PAGE_W)
    bm = grid(PAGE_W, PAGE_H, 12, 1, fn=lambda x, y: -0.0013 * max(0.0, 1.0 - abs(s(x))) ** 1.6)   # the page dips into the gutter
    uv_rect(bm, (0, 0, 1, 1), project=lambda f, x, y, z: ((0.5 - 0.5 * s(x)) if over else (0.5 + 0.5 * s(x)), (y + PAGE_H / 2) / PAGE_H))
    if over:
        flip(bm)
    return Part(bm, tex, uv="fixed", wh=(PAGE_W, PAGE_H), prio=lambda f: 1.0, smooth=0, M=T(x0 + PAGE_W / 2, 0, z))


def build_sketchbook():
    coll = collection("Desk")
    sk = pivot("desk_sketchbook", loc=(0.475, -0.265, TOP + 0.002), rot=(0, 0, math.radians(-7.7)))
    make("desk_sketchbook_cover", [Part(extrude(rounded_outline(0.351, 0.255, 0.006, 3), 0.0042, bev=0.0015), "soft", C(0x26221F),
                                        prio=lambda f: 0.03 if f.normal.z < -0.3 else 1.0),
                                   Part(box(-0.168, 0.168, -0.121, 0.121, 0.0042, 0.0090, bev=0.0006), "paper", C(0xEFE9DA))],   # its top stays under the pages' gutter
         "desk", coll=coll, frame=sk)
    first, second = textured("sketch_spread_1.png", "paper"), textured("sketch_spread_2.png", "paper")
    # the leaf turns about the spine: the right page lies on top of it, the left one is what it lands on
    # the stack, upwards: the block of paper (top at 0.0090), the pages (0.0106, dipping 1.3 mm into the
    # gutter), the back and the front of the turning leaf (0.01105, 0.01145). Nothing closer than 0.3 mm:
    # at a tenth of a millimetre two surfaces share one depth, and the page both lost the draw on screen
    # and was baked in the block's shadow
    make("desk_sketchbook_page_right", [_page("right", first, 0, 0.0106)], "desk", coll=coll, frame=sk)
    lf = pivot("desk_sketchbook_leaf", loc=(0, 0, 0.0112), parent=sk, props={"turn": -180.0})
    make("desk_sketchbook_leaf_front", [_page("right", first, 0, 0.00025)], "desk", coll=coll, frame=lf)
    make("desk_sketchbook_leaf_back", [_page("right", second, 0, -0.00015, over=True)], "desk", coll=coll, frame=lf)
    make("desk_sketchbook_page_left", [_page("left", first, -PAGE_W, 0.0106)], "desk", coll=coll, frame=sk)
    M = T(0.661, -0.311, TOP) @ R(rz=math.radians(-22.9))
    make("desk_sketchbook_pen", [Part(tube([(0, -0.062, 0.0046), (0, 0.060, 0.0046)], 0.0046, 20, M=M), "gloss", C(0x161616)),
                                 Part(cylinder(0.0046, 0.011, 20, r2=0.0012, M=M @ T(0, -0.0675, 0.0046) @ R(rx=math.pi / 2)), "steel", C(0xB9B7B2)),
                                 Part(box(-0.0008, 0.0008, 0.030, 0.062, 0.0086, 0.0094, bev=0.0003, M=M), "steel", C(0xB9B7B2))],
         "desk", coll=coll)


# -------------------------------------------------------------------- mic ---
def build_mic():
    coll = collection("Desk")
    mc = pivot("desk_mic", loc=(-0.440, 0.300, TOP + 0.0025))
    pink, chrome = C(0xE4879E), C(0xD9D6CF)
    make("desk_mic_base", [Part(cylinder(0.056, 0.012, 56, bev=0.004), "gloss", pink),
                           Part(cylinder(0.030, 0.012, 40, bev=0.003, M=T(0, 0, 0.016)), "chrome", chrome),
                           Part(cylinder(0.011, 0.040, 24, M=T(0, 0, 0.040)), "chrome", chrome)], "desk", coll=coll, frame=mc)
    yoke = [tube([(-0.046, 0.0, 0.048), (-0.052, 0.0, 0.095), (-0.040, 0.0, 0.132)], 0.0045, 12),
            tube([(0.046, 0.0, 0.048), (0.052, 0.0, 0.095), (0.040, 0.0, 0.132)], 0.0045, 12)]
    body = [cylinder(0.034, 0.060, 48, bev=0.006, M=T(0, 0, 0.118)), torus(0.0345, 0.0022, 48, 10, M=T(0, 0, 0.148))]
    make("desk_mic_body", [Part(y, "gloss", pink) for y in yoke] + [Part(b, "gloss", pink) for b in body]
         + [Part(cylinder(0.014, 0.010, 24, bev=0.0015, M=T(-0.038, -0.020, 0.084) @ R(ry=math.pi / 2)), "gloss", C(0x2A2A2A))],
         "desk", coll=coll, frame=mc)
    head = lathe([(0.0, 0.0), (0.0335, 0.0), (0.0365, 0.008), (0.037, 0.045), (0.034, 0.078), (0.024, 0.094), (0.0, 0.0985)], 56)
    uv_rect(head, (0, 0, 1, 1), project=ring_uv(0.0985), wrap=True)
    make("desk_mic_grille", [Part(head, textured("mic_grille.png", "steel"), uv="fixed", lm="keep", wh=(0.232, 0.0985), M=T(0, 0, 0.149))],
         "desk", coll=coll, frame=mc)
    make("desk_mic_led", [Part(cylinder(0.006, 0.001, 20, M=T(0.0, -0.0348, 0.124) @ R(rx=math.pi / 2)), glow("EM_mic_led", 0x59FF89, 3.0), uv="none", smooth=0)],
         None, coll=coll, frame=mc, props={"glow": "base"})


# -------------------------------------------------------------- nightlight ---
def build_nightlight():
    coll = collection("Desk")
    nl = pivot("lamp_nightlight", loc=(-0.608, 0.334, TOP + 0.0025))
    make("lamp_nightlight_base", [Part(box(-0.093, 0.093, -0.0655, 0.0655, 0.0, 0.019, bev=0.007, seg=3), "satin", C(0x4A3628), prio=underside),
                                  Part(cylinder(0.0085, 0.016, 28, bev=0.0015, M=T(0.080, -0.044, 0.012) @ R(ry=math.pi / 2)), "chrome", C(0xD9D6CF))],
         "desk", coll=coll, frame=nl)
    prof = [(0, 0.019), (0.044, 0.019), (0.051, 0.023), (0.0555, 0.045), (0.0565, 0.085), (0.052, 0.115), (0.040, 0.132), (0.022, 0.1375), (0, 0.139)]
    glass = lathe(prof, 144)
    for v in glass.verts:                                  # ribs around the glass
        k = 1.0 + 0.030 * math.sin(math.atan2(v.co.y, v.co.x) * 26)
        v.co.x *= 1.42 * k
        v.co.y *= 0.985 * k
    make("lamp_nightlight_glass", [Part(glass, glow("EM_nightlight", 0xFFC98A, 1.4, base=0xF2E6D2), smooth=60.0)], None, coll=coll, frame=nl,   # amber when lit, frosted white when not
         props={"glow": "nightlight", "kind": "shade"})
    make("lamp_nightlight_cable", [Part(tube(catmull([(-0.576, 0.395, 0.762), (-0.576, 0.43, 0.745), (-0.578, 0.445, 0.60), (-0.58, 0.44, 0.30), (-0.60, 0.42, 0.02)]), 0.0022, 8),
                                        "soft", C(0x2A2A2A))], "desk", coll=coll)


# ------------------------------------------------------------------ plant ---
def build_plant():
    coll = collection("Desk")
    pl = pivot("desk_plant", loc=(-0.590, 0.143, TOP + 0.0025))
    make("desk_plant_pot", [Part(cylinder(0.046, 0.070, 56, r2=0.050, bev=0.004), "gloss", C(0xF0EDE6)),
                            Part(cylinder(0.053, 0.006, 56, bev=0.002), "gloss", C(0xE6E2DA)),
                            Part(disc(0.046, 40, M=T(0, 0, 0.0685)), "matte", C(0x2A211A))], "desk", coll=coll, frame=pl)
    random.seed(7)
    parts = []
    for i in range(13):
        az, tilt = math.radians(i * 137.5 + random.uniform(-14, 14)), math.radians(random.uniform(6, 26))
        M = T(0.014 * math.cos(az * 2.3), 0.014 * math.sin(az * 1.7), 0.062) @ R(rz=az) @ R(rx=math.pi / 2 - tilt) @ R(rz=random.uniform(-0.6, 0.6))
        parts.append(Part(leaf(random.uniform(0.12, 0.215), random.uniform(0.026, 0.036), M, curl=0.24, fold=0.4, n=10, tip=0.75,
                               c_mid=C(0x9FB052), c_edge=C(0x2F5A35)), "leaf", C(0x4F7F44)))
    make("desk_plant_leaves", parts, "desk", coll=coll, frame=pl)


def build():
    build_phone()
    build_ipad()
    build_camera()
    build_mug()
    build_badge()
    build_stencil()
    build_sketchbook()
    build_mic()
    build_nightlight()
    build_plant()
