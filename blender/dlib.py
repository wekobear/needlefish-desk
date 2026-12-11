"""dlib — procedural modelling toolkit for the desk scene (Blender 5.x, background mode).

Metres, Z up. The back wall of the room is at +Y, the visitor stands towards -Y.
Geometry is modelled in world space. A mesh object sits at the origin unless it is
parented to a pivot (an Empty that an animation turns).

Shading is per-vertex colour ("Col") times a small palette of shared finishes, so one
mesh can hold many differently coloured parts and the glTF stays small. Every part that
takes a baked light map owns one rectangle of its group's atlas; the rectangles are
placed with MaxRects once everything is built, so pack_all() must run before the export.
"""
import math
import os

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

TAU = math.tau
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")
TEX = os.path.join(ROOT, "site", "models", "tex")

ITEMS = []      # atlas items: dict(uv (N,2) in [0,1], w, h, group, name)
PENDING = []    # (mesh, uv layer, [uv arrays in part order]) waiting for pack_all()
WM = {}         # pivot name -> world matrix
MAT = {}        # material key -> bpy material
GROUPS = {}     # light map group -> set of object names


# ------------------------------------------------------------------ math ---
def T(x, y, z):
    return Matrix.Translation((x, y, z))


def R(rx=0.0, ry=0.0, rz=0.0):
    """Euler XYZ, radians."""
    return Euler((rx, ry, rz), "XYZ").to_matrix().to_4x4()


def S(sx, sy=None, sz=None):
    if sy is None:
        sy = sz = sx
    elif sz is None:
        sz = sy
    return Matrix.Diagonal((sx, sy, sz, 1.0))


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else hi if x > hi else x


def smoothstep(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def sgnpow(v, e):
    return math.copysign(abs(v) ** e, v) if v else 0.0


def C(h, a=1.0):
    """sRGB hex (0xrrggbb) -> linear rgba."""
    def f(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f((h >> 16) & 255), f((h >> 8) & 255), f(h & 255), a)


def mixc(c1, c2, t):
    return tuple(a + (b - a) * t for a, b in zip(c1, c2))


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, 1.0)


def catmull(ctrl, per=8, closed=False):
    """Smooth polyline through the control points (Catmull-Rom)."""
    p = [Vector(c) for c in ctrl]
    n = len(p)
    out = []
    for i in range(n if closed else n - 1):
        p0 = p[(i - 1) % n] if closed else p[max(i - 1, 0)]
        p1, p2 = p[i], p[(i + 1) % n]
        p3 = p[(i + 2) % n] if closed else p[min(i + 2, n - 1)]
        for k in range(per):
            t = k / per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    if not closed:
        out.append(p[-1])
    return out


# ------------------------------------------------------------ primitives ---
def finish(bm, smooth=35.0):
    """Smooth shading; edges sharper than `smooth` degrees stay crisp (0 = faceted)."""
    for f in bm.faces:
        f.smooth = True
    if smooth <= 0:
        for e in bm.edges:
            e.smooth = False
    else:
        thr = math.radians(smooth)
        for e in bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0.0) <= thr
    bm.normal_update()


def bevel(bm, width, seg=3, edges=None):
    if width <= 0:
        return
    if edges is None:
        geom = list(bm.edges) + list(bm.verts)
    else:
        geom = list(edges) + list({v for e in edges for v in e.verts})
    bmesh.ops.bevel(bm, geom=geom, offset=width, offset_type="OFFSET", segments=seg,
                    profile=0.5, affect="EDGES", clamp_overlap=True)


def bevel_sharp(bm, width, seg=2, angle=50.0):
    thr = math.radians(angle)
    bevel(bm, width, seg, [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thr])


def place(bm, M):
    if M is not None:
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)


def tidy(bm, dist=1e-6):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def cube(size, bev=0.0, seg=3, M=None):
    """Axis aligned box of `size` (x, y, z), centred on the origin."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=S(*size))
    if bev > 0:
        bevel(bm, min(bev, min(size) * 0.49), seg)
    place(bm, M)
    return bm


def box(x0, x1, y0, y1, z0, z1, bev=0.0, seg=2, M=None):
    """Box from its bounds (in a frame that `M` then places)."""
    return cube((x1 - x0, y1 - y0, z1 - z0), bev, seg, (M or Matrix.Identity(4)) @ T((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))


def cylinder(r, h, n=48, r2=None, caps=True, bev=0.0, seg=2, M=None):
    """Cylinder / truncated cone along Z, centred on the origin."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=n, radius1=r,
                          radius2=r if r2 is None else r2, depth=h, matrix=Matrix.Identity(4))
    if bev > 0:
        bevel_sharp(bm, bev, seg, 60.0)
    place(bm, M)
    return bm


def sphere(r, nu=32, nv=16, M=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=nu, v_segments=nv, radius=r, matrix=M or Matrix.Identity(4))
    return bm


def superellipsoid(a, b, c, e=0.35, nu=48, nv=24, M=None, warp=None):
    """Rounded box / pill. warp(x, y, z) may move a point before it is placed."""
    bm = bmesh.new()
    rings = []
    for j in range(nv + 1):
        v = -math.pi / 2 + math.pi * j / nv
        cv, sv = sgnpow(math.cos(v), e), sgnpow(math.sin(v), e)
        ring = []
        for i in range(nu):
            u = TAU * i / nu
            p = Vector((a * cv * sgnpow(math.cos(u), e), b * cv * sgnpow(math.sin(u), e), c * sv))
            if warp:
                p = Vector(warp(*p))
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((rings[j][i], rings[j][(i + 1) % nu], rings[j + 1][(i + 1) % nu], rings[j + 1][i]))
    tidy(bm)
    place(bm, M)
    return bm


def lathe(profile, n=64, M=None):
    """Surface of revolution about Z. profile: [(radius, z), ...] bottom to top;
    a radius of 0 closes that end."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in profile]
    geom = verts + [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=geom, cent=(0, 0, 0), axis=(0, 0, 1), angle=TAU, steps=n, use_merge=True)
    tidy(bm)
    place(bm, M)
    return bm


def torus(R, r, nu=48, nv=12, M=None):
    prof = [(R + r * math.cos(TAU * k / nv), r * math.sin(TAU * k / nv)) for k in range(nv + 1)]
    return lathe(prof, nu, M)


def tube(points, r, n=10, caps=True, M=None, radii=None):
    """Tube of radius `r` (or per-point `radii`) along a polyline."""
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    t0 = (pts[1] - pts[0]).normalized()
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    nrm = (ref - t0 * ref.dot(t0)).normalized()
    prev_t, rings = t0, []
    for i, p in enumerate(pts):
        if i == 0:
            t = t0
        elif i == len(pts) - 1:
            t = prev_t
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
            axis = prev_t.cross(t)
            if axis.length > 1e-9:
                nrm = Matrix.Rotation(prev_t.angle(t), 4, axis.normalized()) @ nrm
            prev_t = t
        nrm = (nrm - t * nrm.dot(t)).normalized()
        b = t.cross(nrm).normalized()
        rr = r if radii is None else radii[i]
        rings.append([bm.verts.new(p + (nrm * math.cos(TAU * k / n) + b * math.sin(TAU * k / n)) * rr) for k in range(n)])
    for j in range(len(rings) - 1):
        for k in range(n):
            bm.faces.new((rings[j][k], rings[j][(k + 1) % n], rings[j + 1][(k + 1) % n], rings[j + 1][k]))
    if caps:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    tidy(bm)
    place(bm, M)
    return bm


def ribbon(points, width, up=(0, 0, 1), M=None):
    """Flat strip (a lanyard, a strap) along a polyline; needs a double sided finish."""
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    up = Vector(up)
    left, right = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(up)
        if side.length < 1e-6:
            side = t.cross(Vector((1, 0, 0)))
        side.normalize()
        left.append(bm.verts.new(p - side * width / 2))
        right.append(bm.verts.new(p + side * width / 2))
    for i in range(len(pts) - 1):
        bm.faces.new((left[i], right[i], right[i + 1], left[i + 1]))
    tidy(bm)
    place(bm, M)
    return bm


def extrude(outline, h, bev=0.0, seg=2, M=None):
    """Plate: closed 2D outline in XY (counter-clockwise) from z = 0 to z = h."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, y, 0.0)) for x, y in outline])
    for el in bmesh.ops.extrude_face_region(bm, geom=[face])["geom"]:
        if isinstance(el, bmesh.types.BMVert):
            el.co.z += h
    tidy(bm)
    if bev > 0:
        bevel_sharp(bm, bev, seg, 50.0)
    place(bm, M)
    return bm


def plane(w, h, M=None):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5,
                          matrix=S(w, h, 1.0) if M is None else M @ S(w, h, 1.0))
    return bm


def quad(a, b, c, d, out=(0, 0, 1)):
    """One face; its normal is made to point along `out`."""
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(p) for p in (a, b, c, d)])
    if f.normal.dot(Vector(out)) < 0:
        f.normal_flip()
    return bm


def screen(name, w, h, M, mat, coll=None, props=None, frame=None):
    """A flat emissive display: one quad (w across, h up) placed by M, facing +Z before M."""
    bm = plane(w, h)
    uv_rect(bm, (0, 0, 1, 1))
    place(bm, M)
    return make(name, [Part(bm, mat, uv="fixed", smooth=0)], None, coll=coll, props=props, frame=frame)


def disc(r, n=48, M=None):
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, cap_tris=False, segments=n, radius=r, matrix=M or Matrix.Identity(4))
    return bm


def grid(w, d, nx, ny, fn=None, M=None):
    """Subdivided plane in XY; fn(x, y) -> z lifts it (a cushion, a curling page)."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=0.5, matrix=S(w, d, 1.0))
    if fn:
        for v in bm.verts:
            v.co.z = fn(v.co.x, v.co.y)
    place(bm, M)
    return bm


def leaf(length, width, M=None, curl=0.3, fold=0.3, n=9, tip=0.6, c_mid=None, c_edge=None):
    """A leaf along +Y from the origin, curving down as it goes. With colours its midrib
    takes c_mid and its two edges c_edge (per-vertex, on the "Col" layer)."""
    bm = bmesh.new()
    left, right, mid = [], [], []
    for i in range(n + 1):
        s = i / n
        w = width / 2 * (math.sin(math.pi * s ** tip) ** 0.8) * (1.0 - 0.25 * s)
        z = -curl * length * s * s
        mid.append(bm.verts.new((0.0, length * s, z)))
        left.append(bm.verts.new((-w, length * s, z + fold * w)))
        right.append(bm.verts.new((w, length * s, z + fold * w)))
    for i in range(n):
        bm.faces.new((left[i], mid[i], mid[i + 1], left[i + 1]))
        bm.faces.new((mid[i], right[i], right[i + 1], mid[i + 1]))
    tidy(bm)
    if c_mid is not None:
        lay = bm.loops.layers.float_color.new("Col")
        mids = set(mid)
        for f in bm.faces:
            for l in f.loops:
                l[lay] = c_mid if l.vert in mids else c_edge
    place(bm, M)
    return bm


def rim(bm, top=True, bottom=False):
    """Drop the cap(s) of a slab: for the edge of a card whose faces are printed on quads
    that sit exactly level with them (two faces in one place flicker on the page).
    `top` drops the upper cap, `bottom` the lower."""
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.9 and ((f.normal.z > 0) == top if f.normal.z > 0 else bottom)], context="FACES")
    return bm


def flip(bm):
    """Turn every face around (a page's underside) without moving its vertices."""
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm


def rounded_outline(w, h, r, n=6):
    """Rounded rectangle outline (counter-clockwise)."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0.0), (-w / 2 + r, h / 2 - r, math.pi / 2),
                       (-w / 2 + r, -h / 2 + r, math.pi), (w / 2 - r, -h / 2 + r, 1.5 * math.pi)):
        for k in range(n + 1):
            a = a0 + math.pi / 2 * k / n
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def uv_rect(bm, rect, select=None, project=None, wrap=False):
    """Give faces of a part a fixed UV rectangle (u0, v0, w, h).
    select(face) picks the faces (default: all); project(face, x, y, z) -> (s, t) in [0, 1]
    (default: flat over the part's own XY bounds).
    wrap: the projection turns around a round thing; the face where u jumps from 1 back to 0
    is let run on past the edge instead of drawing a sliver across the cell."""
    lay = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    u0, v0, w, h = rect
    cos = [v.co for v in bm.verts] or [Vector((0, 0, 0))]
    x0, x1 = min(c.x for c in cos), max(c.x for c in cos)
    y0, y1 = min(c.y for c in cos), max(c.y for c in cos)
    for f in bm.faces:
        if select is not None and not select(f):
            continue
        for l in f.loops:
            if project:
                s, t = project(f, *l.vert.co)
            else:
                s, t = (l.vert.co.x - x0) / max(x1 - x0, 1e-9), (l.vert.co.y - y0) / max(y1 - y0, 1e-9)
            l[lay].uv = (u0 + s * w, v0 + t * h)
        us = [l[lay].uv[0] for l in f.loops]
        if wrap and max(us) - min(us) > 0.5 * w:
            for l in f.loops:
                if l[lay].uv[0] < u0 + w / 2:
                    l[lay].uv = (l[lay].uv[0] + w, l[lay].uv[1])
    if select is not None:
        # faces left out on purpose collapse into the cell's middle: a loop still at (0, 0) would
        # draw a sliver across the atlas that the baker happily fills in
        for f in bm.faces:
            if not select(f) and all(l[lay].uv.length_squared < 1e-12 for l in f.loops):
                for l in f.loops:
                    l[lay].uv = (u0 + w / 2, v0 + h / 2)


def lathe_uv(profile, at=(0.0, 0.0, 0.0), turn=0.75):
    """A light map projection for a hollow thing turned on a lathe: around, then along its
    profile. The outer wall, the rim and the inner wall each get their own stretch of the
    map (a plain height would lay the inner wall over the outer one). `at`: the lathe's origin."""
    pts = [Vector((r, z)) for r, z in profile]
    segs, run = [], 0.0
    for a, b in zip(pts, pts[1:]):
        segs.append((a, b, run))
        run += (b - a).length

    def project(f, x, y, z):
        p = Vector((math.hypot(x - at[0], y - at[1]), z - at[2]))
        best, along = 1e9, 0.0
        for a, b, start in segs:
            d = b - a
            t = clamp((p - a).dot(d) / max(d.length_squared, 1e-12))
            dist = (p - (a + d * t)).length_squared
            if dist < best:
                best, along = dist, (start + t * d.length) / max(run, 1e-9)
        return ((math.atan2(y - at[1], x - at[0]) / TAU + turn) % 1.0, 0.004 + 0.992 * along)
    return project


def unwrap(faces, project):
    """Light map UVs for `faces` from a projection project(face, x, y, z) -> (u, v) in [0, 1]."""
    uv = []
    for f in faces:
        pts = [project(f, *l.vert.co) for l in f.loops]
        if max(p[0] for p in pts) - min(p[0] for p in pts) > 0.5:        # it straddles the wrap of a round thing
            pts = [(u + 1.0 if u < 0.5 else u, v) for u, v in pts]
        uv += pts
    return np.array(uv, dtype=np.float32)


def top_face(bm):
    """The largest face of a part (its 'top') and its normal."""
    bm.faces.ensure_lookup_table()
    f = max(bm.faces, key=lambda q: q.calc_area())
    return f.normal.copy()


# --------------------------------------------------------------- materials ---
FINISH = {   # key: (roughness, metallic, coat, sheen, double sided)
    "matte":  (0.60, 0.0, 0.0, 0.0, False),
    "satin":  (0.38, 0.0, 0.0, 0.0, False),
    "gloss":  (0.20, 0.0, 0.5, 0.0, False),
    "soft":   (0.80, 0.0, 0.0, 0.3, False),
    "paper":  (0.85, 0.0, 0.0, 0.0, True),
    "steel":  (0.40, 1.0, 0.0, 0.0, False),
    "chrome": (0.06, 1.0, 0.0, 0.0, False),
    "metal":  (0.24, 1.0, 0.0, 0.0, False),
    "leaf":   (0.45, 0.0, 0.0, 0.0, True),
    "thin":   (0.60, 0.0, 0.0, 0.0, True),
    "strap":  (0.50, 0.0, 0.0, 0.0, True),
}


def _nodes(mat):
    if mat.node_tree is None:
        mat.use_nodes = True
    return mat.node_tree


def _bsdf(mat):
    nt = _nodes(mat)
    return nt, (nt.nodes.get("Principled BSDF") or nt.nodes.new("ShaderNodeBsdfPrincipled"))


def image(file, srgb=True):
    """An image from site/models/tex (or a placeholder until the texture exists)."""
    name = os.path.basename(file)
    if name in bpy.data.images:
        return bpy.data.images[name]
    path = file if os.path.isabs(file) else os.path.join(TEX, file)
    if os.path.exists(path):
        img = bpy.data.images.load(path, check_existing=True)
    else:
        img = bpy.data.images.new(name, 4, 4)
        img.generated_color = (0.5, 0.5, 0.5, 1.0)
        print("[tex] missing, placeholder:", name)
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    return img


def palette():
    """The shared finishes (vertex coloured, no texture)."""
    for key, (rough, metal, coat, sheen, double) in FINISH.items():
        name = "PAL_" + key
        if name in MAT:
            continue
        m = bpy.data.materials.new(name)
        nt, b = _bsdf(m)
        b.inputs["Base Color"].default_value = (1, 1, 1, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Sheen Weight"].default_value = sheen
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
        m.use_backface_culling = not double
        MAT[key] = m


def textured(file, finish="matte", normal=None, rough_map=None, tint=False, alpha=False):
    """Image (× vertex colour when tint) with one of the finishes. Returns the material key.
    alpha: the image's alpha cuts holes (a stencil)."""
    key = "TEX_%s_%s%s%s" % (os.path.splitext(os.path.basename(file))[0], finish, "_tint" if tint else "", "_a" if alpha else "")
    if key in MAT:
        return key
    rough, metal, coat, sheen, double = FINISH[finish]
    m = bpy.data.materials.new(key)
    nt, b = _bsdf(m)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Sheen Weight"].default_value = sheen
    tx = nt.nodes.new("ShaderNodeTexImage")
    tx.image = image(file)
    color_out = tx.outputs["Color"]
    if tint:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(vc.outputs["Color"], mix.inputs[6])
        nt.links.new(color_out, mix.inputs[7])
        color_out = mix.outputs[2]
    nt.links.new(color_out, b.inputs["Base Color"])
    if alpha:
        nt.links.new(tx.outputs["Alpha"], b.inputs["Alpha"])
        try:
            m.surface_render_method = "DITHERED"
        except AttributeError:
            m.blend_method = "CLIP"
    if normal:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = image(normal, srgb=False)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    m.use_backface_culling = not double
    MAT[key] = m
    return key


def glow(name, color, strength, file=None, base=0x000000):
    """An emissive material (a screen, a lamp's glowing part). Returns the material key."""
    if name in MAT:
        return name
    m = bpy.data.materials.new(name)
    nt, b = _bsdf(m)
    b.inputs["Base Color"].default_value = C(base)
    b.inputs["Roughness"].default_value = 0.2
    b.inputs["Emission Color"].default_value = C(color)
    b.inputs["Emission Strength"].default_value = strength
    if file:
        te = nt.nodes.new("ShaderNodeTexImage")
        te.image = image(file)
        nt.links.new(te.outputs["Color"], b.inputs["Emission Color"])
    m["emit_strength"] = strength
    MAT[name] = m
    return name


def set_emission(layers):
    """Light the emissive materials whose layer is in `layers` and darken all the others.
    Baking and stills keep the glowing parts dark (real lamps light the room); the glTF
    ships them lit and the page dims them with their lamp."""
    for key, m in MAT.items():
        if "emit_strength" in m.keys():
            _, b = _bsdf(m)
            b.inputs["Emission Strength"].default_value = m["emit_strength"] if m.get("layer", "off") in layers else 0.0


# --------------------------------------------------------------- assembly ---
class Part:
    """One piece of a mesh: geometry, material key, colour and its atlas plan."""

    def __init__(self, bm, mat, color=(1, 1, 1, 1), uv="cells", prio=None, smooth=35.0, wh=None, M=None, lm=None):
        """lm  how a part with fixed UVs is laid out in the light map: None = a box projection
        of its own (a texture's layout folds edges into lines and lays faces over each other),
        "keep" = the texture's layout, or a projection project(face, x, y, z) -> (u, v)."""
        place(bm, M)
        finish(bm, smooth)
        self.bm, self.mat, self.color, self.uv, self.prio, self.wh, self.lm = bm, mat, tuple(color), uv, prio, wh, lm


def _hidden_down(f):
    return 0.12 if f.normal.z < -0.35 else 1.0


def plan_cells(bm, faces, prio):
    """Box projection into up to six cells, by face direction: (uv per loop, box width, box height).
    The cells are laid into a unit square as large as they fit; the UVs then cover the box the
    laid cells occupy, whose width and height come back in the part's own units."""
    info, keys = {}, []
    for f in faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [i for i in range(3) if i != ax]
        key = (ax, n[ax] >= 0.0)
        rec = info.setdefault(key, [1e9, -1e9, 1e9, -1e9, 0.0])
        for v in f.verts:
            rec[0], rec[1] = min(rec[0], v.co[a]), max(rec[1], v.co[a])
            rec[2], rec[3] = min(rec[2], v.co[b]), max(rec[3], v.co[b])
        rec[4] += f.calc_area() * (prio or _hidden_down)(f)
        keys.append((key, a, b))
    order, sizes = sorted(info), []
    for key in order:
        a0, a1, b0, b1, ar = info[key]
        ea, eb = max(a1 - a0, 1e-5), max(b1 - b0, 1e-5)
        w = math.sqrt(max(ar, 1e-9) * ea / eb)
        sizes.append((w, max(ar, 1e-9) / w))
    total = sum(w * h for w, h in sizes)
    fill = 0.9 if len(order) <= 4 else 0.82
    pos, s = None, 1.0
    while pos is None:                                   # smaller and smaller, until the cells fit together
        s = math.sqrt(fill / total)
        pos = pack_rects([(w * s, h * s) for w, h in sizes], 1.0, 1.0)
        if pos is None:
            fill *= 0.85
    x0 = min(x for x, _ in pos)
    y0 = min(y for _, y in pos)
    bw = max(max(x + w * s for (w, _), (x, _) in zip(sizes, pos)) - x0, 1e-6)
    bh = max(max(y + h * s for (_, h), (_, y) in zip(sizes, pos)) - y0, 1e-6)
    rect = {k: ((x - x0) / bw, (y - y0) / bh, w * s / bw, h * s / bh) for k, (w, h), (x, y) in zip(order, sizes, pos)}
    uv = np.zeros((sum(len(f.loops) for f in faces), 2), dtype=np.float32)
    i = 0
    for f, (key, a, b) in zip(faces, keys):
        a0, a1, b0, b1, _ = info[key]
        x, y, rw, rh = rect[key]
        for l in f.loops:
            uv[i] = (x + (l.vert.co[a] - a0) / (a1 - a0) * rw, y + (l.vert.co[b] - b0) / (b1 - b0) * rh)
            i += 1
    return uv, (bw / s, bh / s), sizes     # the box the cells occupy, in the part's own units


def pivot(name, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, coll=None, props=None, matrix=None):
    """An Empty (a hinge or a group). Its world matrix is remembered in WM.
    `matrix` gives the whole world transform at once (otherwise loc / rot, relative to the parent)."""
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.03
    pm = WM[parent.name] if parent else Matrix.Identity(4)
    wm = pm @ (matrix if matrix is not None else T(*loc) @ R(*rot))
    WM[name] = wm
    e.parent = parent
    e.matrix_basis = pm.inverted() @ wm
    (coll or bpy.context.scene.collection).objects.link(e)
    for k, v in (props or {}).items():
        e[k] = v
    return e


def make(name, parts, group=None, at=None, props=None, coll=None, frame=None):
    """Join parts into one mesh object.
    group  light map atlas ("desk" / "decor" / "room") or None for unbaked parts
    at     a pivot Empty: the mesh becomes its child, in the pivot's own frame
    frame  a pivot Empty whose own frame the parts were already built in"""
    bm = bmesh.new()
    mats, mi, colors, uvs = [], {}, [], []
    for p in parts:
        n0 = len(bm.faces)
        if p.uv == "fixed":
            lay = p.bm.loops.layers.uv.get("UVMap")
            puv = np.array([l[lay].uv for f in p.bm.faces for l in f.loops], dtype=np.float32)
        tmp = bpy.data.meshes.new("_tmp")
        p.bm.to_mesh(tmp)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        bm.faces.ensure_lookup_table()
        if p.mat not in mi:
            mi[p.mat] = len(mats)
            mats.append(p.mat)
        faces = [f for f in bm.faces[n0:]]
        for f in faces:
            f.material_index = mi[p.mat]
        bm.normal_update()
        if p.uv == "fixed" and callable(p.lm):             # its own projection
            puv = unwrap(faces, p.lm)
            w, h = p.wh if p.wh else (float(np.ptp(puv[:, 0])), float(np.ptp(puv[:, 1])))
            if group:
                ITEMS.append(dict(uv=puv, w=w, h=h, group=group, name=name))
        elif p.uv == "cells" or (p.uv == "fixed" and p.lm != "keep"):   # a box projection, textured or not
            puv, (w, h), sizes = plan_cells(bm, faces, p.prio)
            if group:
                ITEMS.append(dict(uv=puv, w=w, h=h, group=group, name=name))
        elif p.uv == "fixed" and group:                    # lm == "keep": the texture's own layout
            # over the part's own rectangle: a texture may keep it in a corner of an atlas
            puv = (puv - puv.min(axis=0)) / np.maximum(np.ptp(puv, axis=0), 1e-9)
            w, h = p.wh if p.wh else (1.0, 1.0)
            ITEMS.append(dict(uv=puv, w=w, h=h, group=group, name=name))
        else:                                            # uv == "none": no chart; it reads whatever texel (0, 0) holds
            puv = np.zeros((sum(len(f.loops) for f in faces), 2), dtype=np.float32)
        own = p.bm.loops.layers.float_color.get("Col")
        uvs.append(puv)
        colors += ([tuple(l[own]) for f in p.bm.faces for l in f.loops] if own else [p.color] * sum(len(f.loops) for f in faces))
    if at is not None:
        bmesh.ops.transform(bm, matrix=WM[at.name].inverted(), verts=bm.verts)
    for lay in list(bm.loops.layers.float_color):        # per-part colours were read above; the mesh gets one clean layer
        bm.loops.layers.float_color.remove(lay)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MAT[m])
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    ca.data.foreach_set("color", np.array(colors, dtype=np.float32).ravel())
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    if at is not None:
        ob.parent = at
    elif frame is not None:
        ob.parent = frame
    for k, v in (props or {}).items():
        ob[k] = v
    if group:
        ob["lm"] = group
        GROUPS.setdefault(group, set()).add(name)
        # two UV sets: "UVMap" stays with the textures, "UVLightmap" takes the atlas rectangle
        # "UVMap" is each part's own, written by the parts; the atlas rectangle goes to its own layer
        uvl = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
        lml = me.uv_layers.get("UVLightmap") or me.uv_layers.new(name="UVLightmap")
        lml.data.foreach_set("uv", (np.concatenate(uvs) if uvs else np.zeros((len(me.loops), 2), dtype=np.float32)).ravel())
        me.uv_layers.active_index = next(i for i, layer in enumerate(me.uv_layers) if layer == uvl)
        PENDING.append((me, lml, uvs))
    return ob


def pack_rects(sizes, W, H):
    """MaxRects, best short side fit. sizes: [(w, h)] -> [(x, y)] or None if they do not fit."""
    free, pos = [(0.0, 0.0, W, H)], [None] * len(sizes)
    for i in sorted(range(len(sizes)), key=lambda i: -(sizes[i][0] * sizes[i][1])):
        w, h = sizes[i]
        best = None
        for fx, fy, fw, fh in free:
            if w <= fw + 1e-12 and h <= fh + 1e-12:
                key = (min(fw - w, fh - h), max(fw - w, fh - h))
                if best is None or key < best[0]:
                    best = (key, fx, fy)
        if best is None:
            return None
        _, fx, fy = best
        pos[i] = (fx, fy)
        nxt = []
        for x, y, fw, fh in free:
            if fx >= x + fw or fx + w <= x or fy >= y + fh or fy + h <= y:
                nxt.append((x, y, fw, fh))
                continue
            if fx > x:
                nxt.append((x, y, fx - x, fh))
            if fx + w < x + fw:
                nxt.append((fx + w, y, x + fw - fx - w, fh))
            if fy > y:
                nxt.append((x, y, fw, fy - y))
            if fy + h < y + fh:
                nxt.append((x, fy + h, fw, y + fh - fy - h))
        free = [a for a in nxt if not any(b != a and b[0] <= a[0] and b[1] <= a[1] and b[0] + b[2] >= a[0] + a[2]
                                          and b[1] + b[3] >= a[1] + a[3] for b in nxt)]
    return pos


def pack_all(sizes=None, gap=12):
    """Place every part's rectangle in its group's atlas and write the UVs.
    sizes: {group: pixels}; a group left out keeps its UVs as they are."""
    for group, px in (sizes or {}).items():
        items = [it for it in ITEMS if it["group"] == group]
        if not items:
            continue
        lo, hi = 0.0, 1.0
        pad = lambda k: [min(gap, 0.3 * min(it["w"], it["h"]) * k) for it in items]
        while pack_rects([(it["w"] * hi + g, it["h"] * hi + g) for it, g in zip(items, pad(hi))], px, px):
            k, lo, hi = hi, hi, hi * 2.0
            if hi > 1e6:
                break
        for _ in range(20):
            mid = (lo + hi) / 2
            if pack_rects([(it["w"] * mid + g, it["h"] * mid + g) for it, g in zip(items, pad(mid))], px, px):
                k, lo = mid, mid
            else:
                hi = mid
        pos = pack_rects([(it["w"] * k + g, it["h"] * k + g) for it, g in zip(items, pad(k))], px, px)
        placed = {}
        for it, (x, y), g in zip(items, pos, pad(k)):
            arr = it["uv"] * np.array([it["w"] * k / px, it["h"] * k / px], dtype=np.float32) \
                + np.array([(x + g / 2) / px, (y + g / 2) / px], dtype=np.float32)
            placed[id(it["uv"])] = arr
            it["rect"] = (x, y, it["w"] * k, it["h"] * k)
        for me, lml, uvs in PENDING:
            if me.name in GROUPS.get(group, ()):
                lml.data.foreach_set("uv", np.concatenate([placed.get(id(a), a) for a in uvs]).ravel())
        used = sum(it["w"] * it["h"] * k * k for it in items) / (px * px)
        print("[atlas] %s %dpx: %d parts, scale %.1f px/m, fill %.0f%%" % (group, px, len(items), k, used * 100))


# ------------------------------------------------------------- scene bits ---
def reset(samples=256, device="GPU"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    sc.render.fps = 30
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.exposure = -0.4
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == "METAL") if device == "GPU" else (d.type == "CPU")
        sc.cycles.device = "GPU" if device == "GPU" else "CPU"
    except Exception as e:  # pragma: no cover - machine without Metal
        print("[cycles] staying on the CPU:", e)
        sc.cycles.device = "CPU"
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.0004, 0.0005, 0.0009, 1.0)
    sc.world = world
    return sc


def use_gpu(scene=None):
    """Cycles on the Metal GPU. Preferences are not saved with a .blend, so a script that opens one
    and renders must ask for the GPU again or every render runs on the CPU."""
    scene = scene or bpy.context.scene
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "METAL"
        scene.cycles.device = "GPU"
    except Exception as e:  # pragma: no cover - machine without Metal
        print("[cycles] staying on the CPU:", e)
        scene.cycles.device = "CPU"
    return scene


def collection(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def light(name, kind, loc, power, color=(1.0, 1.0, 1.0), size=0.1, size_y=None, rot=(0, 0, 0), lg="base", shape="RECTANGLE"):
    """A lamp used for baking (and stills). `lg` is the light layer it belongs to."""
    d = bpy.data.lights.new(name, kind)
    d.energy = power
    d.color = color
    if kind == "AREA":
        d.shape = shape
        d.size, d.size_y = size, size_y or size
    elif kind == "POINT":
        d.shadow_soft_size = size
    elif kind == "SPOT":
        d.shadow_soft_size, d.spot_size, d.spot_blend = size, math.radians(110), 0.6
    o = bpy.data.objects.new(name, d)
    o.location, o.rotation_euler = loc, rot
    o["lg"], o["power"] = lg, power
    collection("Lamps").objects.link(o)
    return o


def camera(name, loc, look, fov, aspect=16 / 9, props=None, up=(0, 0, 1), roll=0.0):
    """`fov` is the vertical angle in degrees for a frame of `aspect` (as three.js sees it)."""
    d = bpy.data.cameras.new(name)
    d.sensor_fit, d.sensor_width = "HORIZONTAL", 36.0
    d.angle = 2 * math.atan(math.tan(math.radians(fov) / 2) * aspect)
    d.clip_start, d.clip_end = 0.01, 100.0
    o = bpy.data.objects.new(name, d)
    o.location = loc
    q = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y")
    o.rotation_euler = q.to_euler()
    if abs(roll) > 1e-9:
        o.rotation_euler = (q @ Euler((0, 0, roll)).to_quaternion()).to_euler()
    for k, v in (props or {}).items():
        o[k] = v
    collection("Cameras").objects.link(o)
    return o


def clip(track, obj, keys):
    """One animation: keys = [(frame, {path: value})] on `obj`; kept as a muted NLA track
    named `track`, so the scene's own pose stays the rest pose."""
    ad = obj.animation_data_create()
    act = bpy.data.actions.new(track)
    rest = obj.matrix_basis.copy()
    ad.action = act
    for frame, paths in keys:
        for path, value in paths.items():
            if path == "location":
                obj.location = value
            elif path == "rotation_euler":
                obj.rotation_euler = value
            elif path == "scale":
                obj.scale = value
            obj.keyframe_insert(data_path=path, frame=frame)
    tr = ad.nla_tracks.new()
    tr.name = track
    tr.strips.new(track, 1, act)
    tr.mute = True
    ad.action = None
    obj.matrix_basis = rest
    return tr


def render(cam, path, w, h, samples=128, exposure=None):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.cycles.samples = samples
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_depth = "8"
    sc.render.filepath = path
    old = sc.view_settings.exposure
    if exposure is not None:
        sc.view_settings.exposure = exposure
    bpy.ops.render.render(write_still=True)
    sc.view_settings.exposure = old


def split_materials():
    """Stand-ins for the export: a mesh with several materials becomes an Empty of the mesh's
    name (carrying its properties) with one mesh per material under it, named <mesh>_<n>.
    Blender 5.2's glTF exporter keeps vertex colours only on a mesh's first material and
    writes every material after it white; one material to a mesh sidesteps it, and it is what
    the page's loader makes of such a mesh anyway. Returns what join_materials() takes back."""
    empties, parts, unlinked = [], [], []
    for ob in list(bpy.data.objects):
        if ob.type != "MESH" or ob.name.endswith("__part"):
            continue
        me = ob.data
        used = sorted({p.material_index for p in me.polygons})
        if len(used) < 2:
            continue
        name, colls = ob.name, list(ob.users_collection)
        holder = bpy.data.objects.new(name + "__holder", None)
        holder.parent, holder.matrix_parent_inverse, holder.matrix_basis = ob.parent, ob.matrix_parent_inverse.copy(), ob.matrix_basis.copy()
        for key in ob.keys():
            holder[key] = ob[key]
        for c in colls:
            c.objects.unlink(ob)
            c.objects.link(holder)
        # out of the collection and off its parent: the exporter follows children by parent, not by collection
        unlinked.append((ob, colls, ob.parent, ob.matrix_parent_inverse.copy()))
        ob.parent, ob.matrix_parent_inverse = None, Matrix.Identity(4)
        ob.name = name + "__orig"
        holder.name = name
        empties.append(holder)
        for n, idx in enumerate(used, 1):
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != idx], context="FACES")
            part_me = bpy.data.meshes.new("%s_%d__part" % (name, n))
            bm.to_mesh(part_me)
            bm.free()
            part_me.materials.append(me.materials[idx])
            for p in part_me.polygons:
                p.material_index = 0
            if part_me.color_attributes:
                part_me.color_attributes.active_color_index = part_me.color_attributes.render_color_index = 0
            part = bpy.data.objects.new("%s_%d" % (name, n), part_me)
            part.parent = holder
            for c in colls:
                c.objects.link(part)
            parts.append(part)
    return empties, parts, unlinked


def join_materials(split):
    """Put the original meshes back after an export and drop the stand-ins."""
    empties, parts, unlinked = split
    for part in parts:
        mesh = part.data
        bpy.data.objects.remove(part)
        bpy.data.meshes.remove(mesh)
    for holder in empties:
        bpy.data.objects.remove(holder)
    for ob, colls, parent, inverse in unlinked:
        ob.name = ob.name[:-len("__orig")]
        ob.parent, ob.matrix_parent_inverse = parent, inverse
        for c in colls:
            c.objects.link(ob)


def export_glb(path):
    """Geometry, vertex colours, WebP textures, cameras, clips and every custom property."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    split = split_materials()
    # the sketchbook's spreads are 3200 px pictures that the page swaps in from their own files
    # (models/sketch/): the model only needs enough of them to show the paper before that
    small = [img for img in bpy.data.images if img.name.startswith("sketch_spread_") and img.size[0] > 400]
    for img in small:
        img.scale(400, round(400 * img.size[1] / img.size[0]))
    try:
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_image_format="WEBP", export_image_quality=86,
                                  export_extras=True, export_vertex_color="ACTIVE", export_animation_mode="NLA_TRACKS", export_cameras=True,
                                  export_meshopt_compression_enable=True)        # EXT_meshopt_compression: a third of the bytes; the page decodes it
    finally:
        for img in small:
            img.reload()                            # back to the full picture, for the stills
        join_materials(split)
    print("[export] %s: %.1f MB" % (path, os.path.getsize(path) / 1e6))


def save(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path)
