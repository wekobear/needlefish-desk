"""Bakes the light of every layer into one map per atlas, then exports the scene.

    Blender -b --factory-startup --python blender/bake.py -- [--size 2048] [--room 2048] [--samples 512] [--reuse]

build/desk.blend → build/lightmaps/raw/LM_<atlas>__<layer>.npy   the light as sampled (linear float)
                 → build/lightmaps/LM_<atlas>__<layer>.png + bake.json   denoised and encoded
                                                                   (tools/build.mjs turns these into WebP)
                 → site/models/desk.glb                       with each moving part's probe light

Six layers: the window and the screens are the base light; each of the four lamps has its
own layer; and the base again with the blinds closed. The page adds the layers with weights,
so a lamp can be switched and dimmed, and the blinds can close, all from baked light.

Baking uses real lamps (L_* in build.py), not the glowing parts: a point light inside a
shade samples far more cleanly than an emissive mesh, and the shades that are meant to be
translucent (opal, ribbed glass) are hidden so the light gets out.

Two steps, so that the second can be tried again without the first: the sampling (minutes),
then denoising and encoding (seconds) -- with --reuse the maps on disk are not baked again.
"""
import json
import os
import struct
import sys
import time
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402

import dlib  # noqa: E402
import scene_room  # noqa: E402
from dlib import BUILD, ROOT  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default):
    return type(default)(ARGS[ARGS.index(name) + 1]) if name in ARGS else default


SIZES = {"desk": arg("--size", 2048), "decor": arg("--size", 2048), "room": arg("--room", 2048)}
SAMPLES = arg("--samples", 512)
OUT = os.path.join(BUILD, "lightmaps")
RAW = os.path.join(OUT, "raw")              # the bakes as sampled (linear float), before denoising
PROBES = os.path.join(OUT, "probes.json")   # the light each moving part's probe saw, layer by layer
ATLASES = ("desk", "decor", "room")
SLATS = "room_blinds_slats"
# parts that move after baking get a live shadow on the page instead, so they cast none here
SHADOWLESS = ("desk_badge_card_body", "desk_stencil_plate_body", "desk_camera_body", "desk_mouse_body", "desk_mouse_left", "desk_mouse_right")
TRANSLUCENT = ("lamp_nightlight_glass", "lamp_shelf_opal", "lamp_floor_bulb")   # the lamp inside these does the lighting


def write_png(path, rgb):
    """8-bit RGB; `rgb` starts with the top row of the picture."""
    h, w = rgb.shape[:2]
    raw = b"".join(b"\x00" + rgb[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


MATTE_METALS = {}                           # Principled node -> the metallic input it had


def metals_matte(on):
    """A metal has no diffuse lobe, so a diffuse bake leaves it black and the page cannot tell
    how much light falls on it. For the bake every metal is a matte surface (the bake is
    colourless, so only the metallic input has to go); its map then holds the light that the
    page's reflections are scaled by. metals_matte(False) gives every metal its input back."""
    for m in bpy.data.materials:
        if m.node_tree is None:
            continue
        for n in m.node_tree.nodes:
            if n.type != "BSDF_PRINCIPLED":
                continue
            if n in MATTE_METALS:
                n.inputs["Metallic"].default_value = MATTE_METALS.pop(n)
                continue
            if on and n.inputs["Metallic"].default_value >= 0.5 and not n.inputs["Metallic"].links:
                MATTE_METALS[n] = n.inputs["Metallic"].default_value
                n.inputs["Metallic"].default_value = 0.0


def configure(layer):
    """One light layer at a time: its lamps on, the others off, the blinds as they should be."""
    for ob in bpy.data.objects:
        if ob.type == "LIGHT":
            on = ob["lg"] == layer or (layer == "closed" and ob["lg"] == "base")
            ob.data.energy = ob["power"] if on else 0.0
        if ob.name in TRANSLUCENT:
            ob.hide_render = True
    dlib.set_emission({"base"} if layer in ("base", "closed") else set())
    closed = layer == "closed"
    scene_room.set_tilt(bpy.data.objects[SLATS], scene_room.TILT_CLOSED if closed else scene_room.TILT_OPEN)


def bake(objects, images, margin, uv="UVLightmap"):
    """Bake the selected objects into the active image texture of each of their materials."""
    for ob in bpy.data.objects:
        ob.hide_select = True
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.hide_select = False
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    # EXTEND: every empty texel within the margin takes the light next to it, so the gaps between
    # small charts (and the thin spaces between, say, a keyboard's keys) hold light, not black
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=margin, margin_type="EXTEND",
                        use_clear=True, target="IMAGE_TEXTURES", **({"uv_layer": uv} if uv else {}))
    out = []
    for img in images:
        px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        out.append(px.reshape(img.size[1], img.size[0], 4)[:, :, :3].copy())
    return out


def with_image_node(image):
    """Every material gets an active image node looking at `image`; the handle undoes it."""
    handles = []
    for m in bpy.data.materials:
        if m.node_tree is None:
            continue
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        handles.append((m, node, m.node_tree.nodes.active))
        m.node_tree.nodes.active = node
    return handles


def without_image_node(handles):
    for m, node, active in handles:                    # only the node that was added: a probe keeps its own image node
        m.node_tree.nodes.remove(node)
        m.node_tree.nodes.active = active


def joined_copy(names, name):
    """One temporary mesh out of a group's objects. The baker goes through its paces once per
    object (about half a second each on the GPU), so sixty of them are baked as one."""
    originals = [bpy.data.objects[n] for n in names if bpy.data.objects.get(n) and n != SLATS and n not in SHADOWLESS]
    bpy.ops.object.select_all(action="DESELECT")
    for ob in originals:
        ob.hide_select = False
        ob.select_set(True)
    bpy.context.view_layer.objects.active = originals[0]
    bpy.ops.object.duplicate(linked=False)
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name, joined.data.name = name, name
    for ob in originals:
        ob.hide_select = True
        ob.hide_render = True                  # only the copy is in the scene while baking
    for n in names:                            # the slats stay on their own: configure() turns them for the
        ob = bpy.data.objects.get(n)           # "closed" layer; so do the parts that must not cast a shadow
        if ob is not None and n in SHADOWLESS:
            ob.visible_shadow = False
    return joined


def bake_layer(layer, merged, probes):
    """Every map of one light layer: {atlas: pixels} and the mean light each probe saw."""
    configure(layer)
    maps = {}
    for group, objects in merged.items():
        res = SIZES[group]
        img = bpy.data.images.new("bake_%s_%s" % (group, layer), res, res, alpha=False, float_buffer=True)
        handles = with_image_node(img)
        maps[group] = bake(objects, [img], margin=max(8, res // 170))[0]
        without_image_node(handles)
        bpy.data.images.remove(img)
    means = []
    if probes:
        for _, _, owner in probes:
            owner.hide_render = True                 # a part must not sit on top of its own probe
        bake([p[0] for p in probes], [p[1] for p in probes], margin=2, uv=None)
        for _, _, owner in probes:
            owner.hide_render = False
        for ball, img, _ in probes:
            px = np.empty(32 * 32 * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            grid = px.reshape(32, 32, 4)[:, :, :3]
            covered = grid[grid.max(axis=2) > 1e-7]            # only the texels the dome covers
            means.append([float(v) for v in covered.mean(axis=0)] if len(covered) else [0.0, 0.0, 0.0])
            if "--debug" in ARGS:
                print("[probe] %s, %s: %d texels, mean %s" % (ball.name, layer, len(covered), means[-1]))
    return maps, means


def make_probes(sc):
    """A small dome on each moving part; its baked light, layer by layer, is what lights the part later."""
    points = json.loads(sc["probes"])
    probes = []
    for i, (name, point) in enumerate(points.items()):
        owner = bpy.data.objects.get(name)
        if owner is None:
            print("[probe] no object called", name)
            continue
        bm = bmesh.new()
        bm.loops.layers.uv.new("UVMap")
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=0.012, calc_uvs=True)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context="VERTS")        # the upper half only
        me = bpy.data.meshes.new("probe_%d" % i)
        bm.to_mesh(me)
        bm.free()
        ball = bpy.data.objects.new("probe_" + name, me)
        ball.location = point
        sc.collection.objects.link(ball)
        img = bpy.data.images.new("probe_light_%d" % i, 32, 32, alpha=False, float_buffer=True)
        mat = bpy.data.materials.new("probe_%d" % i)
        mat.use_nodes = True
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = img
        mat.node_tree.nodes.active = node
        me.materials.append(mat)
        probes.append((ball, img, owner))
    return probes


class Denoiser:
    """Blender's own denoiser (OpenImageDenoise), run through the compositor on a linear light map:
    it takes the sample noise out of the smooth light and keeps the edges of real shadows. Without
    it the walls came out like sandpaper unless the bake ran for hours."""

    def __init__(self):
        sc = self.scene = bpy.data.scenes.new("denoise")
        tree = bpy.data.node_groups.new("DenoiseLightmap", "CompositorNodeTree")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        sc.compositing_node_group = tree
        self.source = tree.nodes.new("CompositorNodeImage")
        clean = tree.nodes.new("CompositorNodeDenoise")
        clean.inputs["HDR"].default_value = True                       # light is HDR data, not a picture
        tree.links.new(self.source.outputs["Image"], clean.inputs["Image"])
        tree.links.new(clean.outputs["Image"], tree.nodes.new("NodeGroupOutput").inputs[0])
        cam = bpy.data.objects.new("denoise_camera", bpy.data.cameras.new("denoise_camera"))
        sc.collection.objects.link(cam)
        sc.camera = cam
        sc.render.engine = "BLENDER_WORKBENCH"                          # nothing to ray-trace: only the compositor runs
        sc.view_settings.view_transform = "Standard"
        sc.render.image_settings.file_format = "OPEN_EXR"
        sc.render.image_settings.color_depth = "32"
        self.path = os.path.join(RAW, "_denoise.exr")

    def __call__(self, rgb):
        """rgb: (res, res, 3) linear light, bottom row first — the baker's own layout."""
        res = rgb.shape[0]
        img = bpy.data.images.new("bake_denoise_in", res, res, alpha=False, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(np.ascontiguousarray(np.concatenate([np.clip(rgb, 0, None), np.ones((res, res, 1))], axis=2), dtype=np.float32).ravel())
        self.source.image = img
        sc = self.scene
        sc.render.resolution_x = sc.render.resolution_y = res
        sc.render.resolution_percentage = 100
        sc.render.filepath = self.path
        bpy.ops.render.render(write_still=True, scene=sc.name)
        out = bpy.data.images.load(self.path, check_existing=False)
        px = np.empty(res * res * 4, dtype=np.float32)
        out.pixels.foreach_get(px)
        bpy.data.images.remove(out)
        bpy.data.images.remove(img)
        return px.reshape(res, res, 4)[:, :, :3].copy()


def finish_maps(layers, result):
    """Every map from disk: denoised, its range set by its brightest thousandth, stored with a 2.2 gamma."""
    denoise = Denoiser()
    for layer in layers:
        for group in ATLASES:
            name = "LM_%s__%s" % (group, layer)
            rgb = denoise(np.load(os.path.join(RAW, name + ".npy")))
            lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
            peak = max(float(np.percentile(lum, 99.9)), float(lum.max()) * 0.8, 1e-6)
            encoded = np.clip((np.clip(rgb / peak, 0, 1) ** (1 / 2.2)) * 255 + 0.5, 0, 255).astype(np.uint8)
            write_png(os.path.join(OUT, name + ".png"), encoded[::-1])
            result["maps"][name] = {"scale": peak, "max": float(lum.max()), "mean": float(lum.mean())}
    if os.path.exists(denoise.path):
        os.remove(denoise.path)
    for ob in list(denoise.scene.objects):             # the helper scene is not the scene the page gets
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.scenes.remove(denoise.scene)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "desk.blend"))
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = SAMPLES
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.005 if SAMPLES >= 512 else 0.02
    sc.cycles.max_bounces = 6
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 2
    sc.cycles.transparent_max_bounces = 4
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    sc.cycles.device = "GPU"
    layers = list(sc["lm_layers"])
    for path in (OUT, RAW):
        os.makedirs(path, exist_ok=True)
    result = {"gamma": 2.2, "layers": layers, "sizes": SIZES, "samples": SAMPLES, "maps": {}}

    if "--reuse" not in ARGS:                            # 1. the light itself, sampled layer by layer
        names = {g: list(sc["lm_" + g]) for g in ATLASES}
        merged = {g: [joined_copy(names[g], "bake_all_" + g)] + [bpy.data.objects[n] for n in names[g] if n == SLATS or n in SHADOWLESS]
                  for g in ATLASES}
        probes = make_probes(sc)
        seen = [[] for _ in probes]
        metals_matte(True)
        for layer in layers:
            started = time.time()
            maps, means = bake_layer(layer, merged, probes)
            for group, rgb in maps.items():
                np.save(os.path.join(RAW, "LM_%s__%s.npy" % (group, layer)), rgb)
            for values, mean in zip(seen, means):
                values.append(mean)
            print("[bake] layer %s: %.1fs" % (layer, time.time() - started))
        metals_matte(False)
        with open(PROBES, "w") as f:                    # kept on their own: a scene built again keeps them
            json.dump({owner.name: values for (_, _, owner), values in zip(probes, seen)}, f)
        for objects in merged.values():
            bpy.data.objects.remove(objects[0])
        for group, group_names in names.items():
            for n in group_names:
                if n not in SHADOWLESS:
                    bpy.data.objects[n].hide_render = False
        for ball, img, _ in probes:
            bpy.data.objects.remove(ball)
            bpy.data.images.remove(img)
        for ob in bpy.data.objects:                      # the scene as build.py left it, plus the probes
            if ob.type == "LIGHT":
                ob.data.energy = ob["power"]
            ob.visible_shadow = True
        scene_room.set_tilt(bpy.data.objects[SLATS], scene_room.TILT_OPEN)
        dlib.set_emission(set(layers) | {"phone", "off"})
        dlib.save(os.path.join(BUILD, "desk.blend"))     # the probes are part of the scene now

    finish_maps(layers, result)                          # 2. denoise and encode, from the raw maps on disk
    with open(os.path.join(OUT, "bake.json"), "w") as f:
        json.dump(result, f, indent=1)
    dlib.set_emission(set(layers) | {"phone", "off"})
    if os.path.exists(PROBES):
        with open(PROBES) as f:
            for name, values in json.load(f).items():
                if name in bpy.data.objects:
                    bpy.data.objects[name]["probe"] = values
    dlib.export_glb(os.path.join(ROOT, "site", "models", "desk.glb"))


main()
