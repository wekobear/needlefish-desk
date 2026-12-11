"""Renders what the page shows as pictures and films, from the same scene and the same lamps.

    Blender -b --factory-startup --python blender/stills.py -- [--covers] [--og] [--pano] [--wallpaper] [--reels] [--fast]

build/desk.blend → build/covers/p*.png                 the List's covers (720 x 540): each project at its close-up
                 → build/og.png                         the link preview (1200 x 630)
                 → build/pano.hdr                       a panorama of the room, for the reflections (scene.js)
                 → site/models/tex/monitor_wallpaper.png   the monitor's picture (a small scene of its own)
                 → build/ipad/1..4.mp4 + 1..4.png       the tablet's loops (540 x 960) and their stills
                                                           (tools/build.mjs turns the PNGs into WebP)

The lamps are at half, as the page opens. The glowing parts (shades, opal, night lights) glow
for the camera only: the light itself comes from the real lamps, as in the bake, so a still and
the page show the same light.
"""
import math
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import dlib  # noqa: E402
from dlib import BUILD, ROOT  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
WANT = {a.lstrip("-") for a in ARGS if a.startswith("--") and a != "--fast"} or {"covers", "og", "pano", "wallpaper", "reels"}
FAST = "--fast" in ARGS
TEX = os.path.join(ROOT, "site", "models", "tex")
rad = math.radians
FFMPEG = "/opt/homebrew/bin/ffmpeg"

# the seven projects and the scene camera that looks at each
COVERS = [("p1", "CAM_Focus_phone"), ("p5", "CAM_Focus_camera"), ("p4", "CAM_Focus_ticket"), ("p2", "CAM_Focus_sketchbook"),
          ("p3", "CAM_Focus_timer"), ("p6", "CAM_Focus_badge"), ("p7", "CAM_Focus_stencil")]


def camera_only_glow():
    """The glowing parts light up for the camera, not for the room: their light is the real lamps'."""
    for m in dlib.MAT.values():
        if "emit_strength" not in m.keys():
            continue
        nt = m.node_tree
        socket = nt.nodes["Principled BSDF"].inputs["Emission Strength"]
        ray = nt.nodes.new("ShaderNodeLightPath")
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = m["emit_strength"]
        nt.links.new(ray.outputs["Is Camera Ray"], mul.inputs[0])
        nt.links.new(mul.outputs[0], socket)


def tall(data, angle):
    """A shot for a tall frame: `angle` is the vertical angle; with the sensor fit on the height it stays put."""
    data.sensor_fit = "VERTICAL"
    data.angle_y = angle


def place(scene, camera, w, h, samples, path, transform="AgX", fmt="PNG"):
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = w, h, 100
    scene.cycles.samples = 1 if FAST else samples
    scene.render.image_settings.file_format = fmt
    scene.render.image_settings.color_depth = "32" if fmt == "HDR" else "8"
    scene.view_settings.view_transform = transform
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)
    print("[stills]", path, flush=True)


def pose(name, loc=None, rot=None):
    """Put a moving part where its clip ends, for a still."""
    ob = bpy.data.objects[name]
    if loc:
        ob.location = loc
    if rot:
        ob.rotation_euler = tuple(rad(a) for a in rot)


def shot_like(cam, name, vertical_angle):
    """A camera of one's own at a scene camera's pose, framed for a tall picture."""
    shot = cam.copy()
    shot.data = cam.data.copy()
    shot.name = name
    cam.users_scene[0].collection.objects.link(shot)
    shot.matrix_world = cam.matrix_world.copy()
    tall(shot.data, vertical_angle)
    return shot


def covers(scene):
    """Each project at its close-up, with its trick played: the ticket out, the camera turned..."""
    out = os.path.join(BUILD, "covers")
    os.makedirs(out, exist_ok=True)
    pose("desk_ticket_a", (-0.366, -0.004, 0.780 + 0.036), (22.0, -11.0, 4.0))
    pose("desk_camera_turn", rot=(0.0, 0.0, -58.0))
    pose("desk_camera_screen", rot=(62.0, 0.0, 18.0))
    dlib.set_emission({"base", "phone"})                 # the phone lights up, unlocked
    for pid, cam_name in COVERS:
        cam = bpy.data.objects[cam_name]
        wide = cam.data.angle                           # the 16:9 shot's horizontal angle...
        shot = shot_like(cam, "shot_" + pid, 2 * math.atan(math.tan(wide / 2) * 540 / 720))        # ...kept, in a 4:3 picture
        place(scene, shot, 720, 540, 256, os.path.join(out, pid + ".png"))
    dlib.set_emission(set(scene["lm_layers"]) | {"phone", "off"})


def og_image(scene):
    """The link preview: the desk as the page opens (a 1200 x 630 window on the 16:9 view)."""
    cam = bpy.data.objects["CAM_Main"]
    wide = cam.data.angle                               # the same width as the main shot, in a 1200 x 630 window
    shot = shot_like(cam, "shot_og", 2 * math.atan(math.tan(wide / 2) * 630 / 1200))
    place(scene, shot, 1200, 630, 256, os.path.join(BUILD, "og.png"))


def panorama(scene):
    """What the screens reflect: the room from the visitor's eyes with every lamp full, as a
    Radiance panorama. The page scales it down by the share of the light that is switched on."""
    cam_data = bpy.data.cameras.new("pano")
    cam_data.type = "PANO"
    cam_data.panorama_type = "EQUIRECTANGULAR"       # the 5.x spelling
    cam = bpy.data.objects.new("pano", cam_data)
    scene.collection.objects.link(cam)
    cam.location = bpy.data.objects["CAM_Main"].matrix_world.translation + Vector((0, 0.05, -0.05))
    cam.rotation_euler = (rad(90), 0, rad(180))         # the horizon level, the desk in the middle of the picture
    for lamp in bpy.data.objects:                        # every lamp full: the page's "all the light" reference
        if lamp.type == "LIGHT":
            lamp.data.energy = lamp["power"]
    scene.cycles.use_denoising = False                  # HDR output: the denoiser is for pictures
    place(scene, cam, 256 if FAST else 768, 128 if FAST else 384, 128, os.path.join(BUILD, "pano.hdr"), transform="Standard", fmt="HDR")
    scene.cycles.use_denoising = True


def wallpaper():
    """The monitor's picture: green hills in mist and one tree in blossom — a little scene of its own."""
    import random
    home = bpy.context.scene
    scene = bpy.data.scenes.new("wallpaper")
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16 if FAST else 192
    scene.cycles.use_denoising = True
    scene.cycles.device = "GPU"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.3
    scene.render.engine = "CYCLES"
    random.seed(4)
    before = set(bpy.data.objects)

    def move(ob):
        """what the add-object operators put in the working scene belongs to the new one"""
        home.collection.objects.unlink(ob)
        scene.collection.objects.link(ob)
        return ob

    def solid(name, colour, rough=0.6):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*colour, 1)
        b.inputs["Roughness"].default_value = rough
        return m

    # mist: a volume over the whole valley
    haze = bpy.data.materials.new("haze")
    haze.use_nodes = True
    nt = haze.node_tree
    for n in [x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"]:
        nt.nodes.remove(n)
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.03
    vol.inputs["Color"].default_value = (0.82, 0.86, 0.9, 1)
    vol.inputs["Anisotropy"].default_value = 0.3
    nt.links.new(vol.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 16, 7))
    air = move(bpy.context.object)
    air.name, air.scale = "air", (60, 48, 16)
    air.data.materials.append(haze)
    bpy.ops.object.light_add(type="SUN", location=(4, -6, 8))
    sun = move(bpy.context.object)
    sun.data.energy, sun.data.angle = 3.0, rad(8)
    sun.rotation_euler = (rad(52), 0, rad(200))

    def ground(name, y0, y1, height, scale, colour, rough):
        mesh = bpy.data.meshes.new(name)
        nx, ny = 96, 64
        verts, faces = [], []
        for j in range(ny + 1):
            for i in range(nx + 1):
                x, y = -30 + 60 * i / nx, y0 + (y1 - y0) * j / ny
                h = height * (math.sin(x * scale * 0.7 + y * scale * 0.2) * 0.5 + math.sin(y * scale * 0.9 + x * scale * 0.13) * 0.5
                              + math.sin((x + y) * scale * 1.7) * 0.25 + math.sin(x * scale * 2.9 - y * scale * 1.1) * 0.12)
                verts.append((x, y, h))
                if i and j:
                    k = j * (nx + 1) + i
                    faces.append((k - nx - 2, k - nx - 1, k, k - 1))
        mesh.from_pydata(verts, [], faces)
        m = bpy.data.materials.new("grass_" + name)
        m.use_nodes = True
        tree = m.node_tree
        bsdf = tree.nodes["Principled BSDF"]
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 180.0
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (colour[0] * 0.35, colour[1] * 0.45, colour[2] * 0.3, 1)
        ramp.color_ramp.elements[1].color = (*colour, 1)
        tree.links.new(noise.outputs["Fac"], ramp.inputs[0])
        tree.links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = rough
        mesh.materials.append(m)
        ob = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(ob)
        return ob

    ground("hill_far", 6, 28, 2.6, 0.16, (0.05, 0.11, 0.04), 0.9)
    ground("hill_mid", 2.5, 8, 0.5, 0.55, (0.10, 0.24, 0.05), 0.85)
    ground("meadow", -9, 3.2, 0.05, 1.4, (0.20, 0.42, 0.07), 0.75)

    bark = solid("bark", (0.12, 0.07, 0.045), 0.8)
    blossom = solid("blossom", (0.93, 0.36, 0.52), 0.7)
    blossom.node_tree.nodes["Principled BSDF"].inputs["Subsurface Weight"].default_value = 0.25

    def limb(name, p0, p1, r0, r1, mat):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=r0, radius2=r1, depth=d.length, location=(p0 + p1) / 2)
        ob = move(bpy.context.object)
        ob.name = name
        ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        ob.data.materials.append(mat)
        for poly in ob.data.polygons:
            poly.use_smooth = True

    def puff(at, size):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=size, location=at)
        ob = move(bpy.context.object)
        ob.scale = (1.25, 1.25, 0.8)
        ob.data.materials.append(blossom)
        for poly in ob.data.polygons:
            poly.use_smooth = True

    limb("trunk", (0, 0, 0), (0.25, 0, 1.5), 0.11, 0.06, bark)
    tips = []
    for i in range(7):
        a = i * math.tau / 7 + 0.4
        mid = Vector((0.25 + 0.45 * math.cos(a), 0.45 * math.sin(a), 2.0 + 0.2 * (i % 3)))
        limb("branch%d" % i, (0.25, 0, 1.45), mid, 0.045, 0.028, bark)
        for k in range(2):
            tip = mid + Vector((0.4 * math.cos(a + (k - 0.5) * 0.9), 0.4 * math.sin(a + (k - 0.5) * 0.9), 0.35))
            limb("twig%d_%d" % (i, k), mid, tip, 0.026, 0.012, bark)
            tips.append(tip)
    for j, tip in enumerate(tips + [Vector((0.25, 0, 2.6))]):
        puff(tip + Vector((0, 0, 0.18)), 0.42 + 0.1 * ((j * 7) % 3))
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.62, 0.66, 0.7, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.4
    scene.world = world
    cam_data = bpy.data.cameras.new("wallpaper_cam")
    cam_data.lens, cam_data.sensor_fit = 28, "HORIZONTAL"           # the whole tree, and the hills behind it
    cam_data.dof.use_dof, cam_data.dof.focus_distance, cam_data.dof.aperture_fstop = True, 10.0, 4.0
    cam = bpy.data.objects.new("wallpaper_cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (1.6, -10.0, 1.3)
    cam.rotation_euler = (Vector((0.3, 0, 1.6)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    place(scene, cam, 480 if FAST else 1920, 270 if FAST else 1080, 192, os.path.join(TEX, "monitor_wallpaper.png"))


def reels(home):
    """Four short loops for the tablet, tall as its screen: the camera moves, the scene lives."""
    out = os.path.join(BUILD, "ipad")
    os.makedirs(out, exist_ok=True)
    main = bpy.data.objects["CAM_Main"]
    home_pos = main.matrix_world.translation.copy()
    target = home_pos + main.matrix_world.to_quaternion() @ Vector((0, 0, -1.6))
    fps, seconds = 24, 1 if FAST else 6
    home.render.fps = fps
    home.cycles.use_adaptive_sampling = False
    home.cycles.samples = 4 if FAST else 40
    home.cycles.max_bounces = 4
    home.render.resolution_x, home.render.resolution_y, home.render.resolution_percentage = 540, 960, 25 if FAST else 100
    home.frame_start, home.frame_end = 1, fps * seconds
    wide = main.data.angle                                   # the desk view's horizontal angle, used upright
    dome = bpy.data.objects["lamp_floor_shade"].matrix_world.translation.copy()
    cat = bpy.data.objects["cat_body"].matrix_world.translation.copy()
    shots = [
        ("1", None, [(home_pos + Vector((-0.10, 0.05, 0)), target), (home_pos + Vector((0.14, 0.02, 0.02)), target)]),      # the desk: a slow slide
        ("2", None, [(home_pos + Vector((0.25, 0.10, -0.25)), dome), (home_pos + Vector((0.42, 0.0, -0.15)), dome)]),        # the amber dome
        ("3", "CAM_Focus_guitar", None),                                                                            # the strings
        ("4", None, [(cat + Vector((0.42, -0.55, 0.42)), cat), (cat + Vector((0.30, -0.62, 0.52)), cat)]),                 # Tom, asleep
    ]
    living = {n: bpy.data.objects[n] for n in ("lamp_floor_shade", "cat_body")}
    rest = {n: (ob.location.copy(), ob.rotation_euler.copy(), ob.scale.copy()) for n, ob in living.items()}
    for index, cam_name, moves in shots:
        for ob in living.values():
            ob.animation_data_clear()
        for n, ob in living.items():                        # back to how they were
            ob.location, ob.rotation_euler, ob.scale = rest[n]
        shot = shot_like(bpy.data.objects[cam_name] if cam_name else main, "reel_" + index, wide if not cam_name else rad(54))
        if index == "2":                                   # the lamp swings
            shade = living["lamp_floor_shade"]
            for frame, deg in ((1, 0), (14, 9), (40, -6), (80, 3), (fps * seconds, 0)):
                shade.rotation_euler = (rad(deg), 0, 0)
                shade.keyframe_insert("rotation_euler", frame=frame)
        if index == "4":                                   # the cat breathes: the flank rises
            body = living["cat_body"]
            for frame, k in ((1, 0.0), (22, 0.014), (44, 0.0), (66, 0.014), (fps * seconds, 0.0)):
                body.scale = (1 + k * 0.5, 1 + k, 1 + k * 0.5)
                body.keyframe_insert("scale", frame=frame)
        if moves:
            for frame, (loc, aim) in zip((1, fps * seconds), moves):
                shot.location = loc
                shot.rotation_euler = (aim - loc).to_track_quat("-Z", "Y").to_euler()
                shot.keyframe_insert("location", frame=frame)
                shot.keyframe_insert("rotation_euler", frame=frame)
        else:                                              # the guitar's own shot, drifting along the neck
            drift = shot.matrix_world.to_quaternion() @ Vector((0.03, 0.0, 0.05))
            for frame, at in ((1, shot.location.copy()), (fps * seconds, shot.location + drift)):
                shot.location = at
                shot.keyframe_insert("location", frame=frame)
        home.camera = shot
        frames_dir = os.path.join(out, "frames_" + index)
        if os.path.exists(frames_dir):
            for f in os.listdir(frames_dir):
                os.remove(os.path.join(frames_dir, f))
        os.makedirs(frames_dir, exist_ok=True)
        home.render.image_settings.file_format = "PNG"
        home.render.filepath = os.path.join(frames_dir, "f_")
        bpy.ops.render.render(animation=True, scene=home.name)
        frame = home.frame_end // 2                       # the still: the middle of the loop
        home.frame_set(frame)
        place(home, shot, 540, 960, home.cycles.samples, os.path.join(out, index + ".png"))
        count = len([f for f in os.listdir(frames_dir) if f.endswith(".png")])
        if FFMPEG and not FAST:
            subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(frames_dir, "f_%04d.png"),
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", os.path.join(out, index + ".mp4")], check=False)
        for n, ob in living.items():
            ob.animation_data_clear()
            ob.location, ob.rotation_euler, ob.scale = rest[n]
        shot.animation_data_clear()
        bpy.data.objects.remove(shot)
        print("[stills] reel", index, count, "frames", flush=True)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "desk.blend"))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    for lamp in bpy.data.objects:                        # every lamp at half, as the page opens
        if lamp.type == "LIGHT":
            lamp.data.energy = lamp["power"] * 0.5
        lamp.visible_shadow = True                        # the bake may have left a part without its shadow
    import scene_room
    scene_room.set_tilt(bpy.data.objects["room_blinds_slats"], scene_room.TILT_OPEN)   # ...and the blinds shut
    dlib.set_emission({"base"})                         # screens on; the shades' glow is for the camera only
    camera_only_glow()
    if "covers" in WANT:
        covers(scene)
    if "og" in WANT:
        og_image(scene)
    if "pano" in WANT:
        panorama(scene)
    if "wallpaper" in WANT:
        wallpaper()
    if "reels" in WANT:
        reels(scene)


main()
