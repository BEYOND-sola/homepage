"""Render the two synchronized Cycles passes for the orbital insert.

Usage is in README.md. Time zero of each plate is the end of the ice ascent.
Both cameras follow the same path as the WebGL compositor.
"""

import json
import math
import subprocess
import sys
import time
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
args = sys.argv[sys.argv.index("--") + 1 :]
folder, layer, job, *params = args
folder = Path(folder).resolve()
target = folder / layer
target.mkdir(parents=True, exist_ok=True)
FPS = 24
WIDTH, HEIGHT = (2560, 1440) if "--qhd" in params else (1920, 1080)
if "--qhd" in params:
    params.remove("--qhd")
ASPECT = WIDTH / HEIGHT
if layer == "earth":
    bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
r, cycles = scene.render, scene.cycles
scene.render.engine = "CYCLES"
bpy.context.preferences.filepaths.save_version = 0
gpu = bpy.context.preferences.addons["cycles"].preferences
cycles.device = "CPU"
try:
    gpu.compute_device_type = "OPTIX"
    gpu.get_devices()
    for dev in gpu.devices:
        dev.use = dev.type == "OPTIX"
    if any(d.use for d in gpu.devices):
        cycles.device = "GPU"
except TypeError:
    pass  # Blender builds without OptiX use the CPU renderer.
cycles.max_bounces = 4
cycles.diffuse_bounces = 2
cycles.glossy_bounces = 3
cycles.transmission_bounces = 2
cycles.transparent_max_bounces = 6
cycles.sample_clamp_indirect = 3
cycles.use_animated_seed = False
cycles.use_adaptive_sampling = True
cycles.adaptive_threshold = 0.022
cycles.adaptive_min_samples = 6
cycles.use_denoising = False
cycles.samples = 20
r.use_persistent_data = True
r.film_transparent = True
r.use_motion_blur = True
r.motion_blur_shutter = 0.43
r.resolution_x, r.resolution_y = WIDTH, HEIGHT
r.resolution_percentage, r.fps = 100, FPS
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
r.image_settings.color_depth = "16"
r.image_settings.compression = 6
r.filepath = str(target / "f")
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0
# Include one extra pose past the midpoint for the motion-blur shutter.
poses = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {orbitCamera,orbitDuration} from './orbit.js'
import {filmLayout} from './cycles.js'
console.log(JSON.stringify(Array.from({length:orbitDuration*24/2+2},(_,i)=>({
  ...orbitCamera(i/24,16/9,false), earth:filmLayout(i/24,16/9,false).earth
}))))
""",
        ],
        cwd=ROOT,
        encoding="utf-8",
    )
)
scene.frame_start, scene.frame_end = 0, len(poses) - 2


def create(name, kind=None):
    obj = bpy.data.objects.new(name, kind)
    scene.collection.objects.link(obj)
    return obj


def key(item, prop, frame, value):
    setattr(item, prop, value)
    item.keyframe_insert(data_path=prop, frame=frame)


def look(light, direction):
    light.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()


def world(rgb):
    sky = bpy.data.worlds.new("Orbit ambient")
    sky.use_nodes = True
    sky.node_tree.nodes["Background"].inputs[0].default_value = (*rgb, 1)
    scene.world = sky


def lamp(name, xyz, color, power, diameter=0):
    light = create(name, bpy.data.lights.new(name, "AREA" if diameter else "SUN"))
    light.location = xyz
    look(light, xyz)
    light.data.color = color
    light.data.energy = power
    if diameter:
        light.data.shape = "DISK"
        light.data.size = diameter
    else:
        light.data.angle = math.radians(0.53)
    return light


class Shader:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name) if isinstance(name, str) else name
        self.mat.use_nodes = True
        self.tree = self.mat.node_tree
        self.base = self.tree.nodes.get("Principled BSDF")
        self.out = self.tree.nodes.get("Material Output")

    def node(self, kind, x, y):
        node = self.tree.nodes.new("ShaderNode" + kind)
        node.location = (x, y)
        return node

    def set(self, node, name, source):
        if isinstance(source, bpy.types.NodeSocket):
            self.tree.links.new(source, node.inputs[name])
        else:
            node.inputs[name].default_value = source

    def math(self, op, a, b, x, y, clamp=False):
        node = self.node("Math", x, y)
        node.operation = op
        node.use_clamp = clamp
        self.set(node, 0, a)
        self.set(node, 1, b)
        return node.outputs[0]

    def mix(self, fac, first, second, x, y, op="MIX"):
        node = self.node("MixRGB", x, y)
        node.blend_type = op
        for i, value in enumerate((fac, first, second)):
            self.set(node, i, value)
        return node.outputs[0]

    def image(self, suffix, x, y):
        node = self.node("TexImage", x, y)
        node.image = bpy.data.images.load(str(folder / ("8k_earth_" + suffix + ".jpg")), check_existing=True)
        node.image.pack()
        if suffix == "clouds":
            node.image.colorspace_settings.name = "Non-Color"
        return node.outputs["Color"]

    def bump(self, height, scale, strength, x, y):
        node = self.node("Bump", x, y)
        self.set(node, "Height", height)
        self.set(node, "Strength", strength)
        self.set(node, "Distance", scale)
        self.set(self.base, "Normal", node.outputs[0])

    def noise(self, scale, detail, x, y):
        noise = self.node("TexNoise", x, y)
        self.set(noise, "Scale", scale)
        self.set(noise, "Detail", detail)
        return noise.outputs[0]


def projection(frame):
    # Identical projection for the Cycles passes and the realtime optical effects.
    return poses[frame]["earth"][:3]


def make_earth():
    world((0.003, 0.007, 0.018))
    key_dir = (-0.845, 0.53, 0.095)
    lamp("Sun", key_dir, (1, 0.909, 0.788), 8.4)
    camera = create("Retreat", bpy.data.cameras.new("Geocentric long lens"))
    camera.data.type = "ORTHO"
    scene.camera = camera
    for frame in range(len(poses)):
        x, y, radius = projection(frame)
        key(camera, "location", frame, ((0.5 - x) * ASPECT / radius, (y - 0.5) / radius, 5))
        key(camera.data, "ortho_scale", frame, ASPECT / radius)

    def sphere(label, radius, rate):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=384, ring_count=192, radius=radius)
        body = bpy.context.active_object
        body.name = label
        bpy.ops.object.shade_smooth()
        body.rotation_mode = "ZYX"
        # Retain the original 38-second rotation curve through the turnaround.
        for frame in (0, 38 * FPS):
            basis = Matrix.Rotation(-0.26, 3, "Z") @ Matrix.Rotation(-1.62, 3, "X")
            body.rotation_euler = (basis @ Matrix.Rotation(0.72 + rate * frame / FPS, 3, "Z")).to_euler("ZYX")
            body.keyframe_insert(data_path="rotation_euler", frame=frame)
        s = Shader(label)
        body.data.materials.append(s.mat)
        return s, body

    def light_mask(s):
        normal = s.node("NewGeometry", -1900, 720)
        dot = s.node("VectorMath", -1630, 750)
        dot.operation = "DOT_PRODUCT"
        s.set(dot, 0, normal.outputs["Normal"])
        s.set(dot, 1, Vector(key_dir).normalized())
        add = s.math("ADD", dot.outputs["Value"], 0.135, -1390, 700)
        return s.math("MULTIPLY", add, 4.8, -1180, 710, True)

    earth, _ = sphere("Oceans and continents", 1, 0.00455)
    day = light_mask(earth)
    tex = earth.image("daymap", -1960, 210)
    rgb = earth.node("SeparateColor", -1590, 170)
    earth.set(rgb, "Color", tex)
    mask = earth.math("SUBTRACT", rgb.outputs[2], rgb.outputs[0], -1370, 120)
    ocean = earth.math("MULTIPLY", mask, 15, -1160, 120, True)
    land = earth.mix(0.54, tex, (0.43, 0.54, 0.68, 1), -1370, 340, "MULTIPLY")
    sea = earth.mix(0.84, tex, (0.004, 0.031, 0.073, 1), -1140, 350)
    base = earth.mix(ocean, land, sea, -780, 240)
    earth.set(earth.base, "Base Color", base)
    earth.set(
        earth.base, "Roughness", earth.mix(ocean, (0.9, 0.9, 0.9, 1), (0.275, 0.275, 0.275, 1), -870, -100)
    )
    earth.set(earth.base, "Specular IOR Level", 0.26)
    night = earth.image("nightmap", -1700, -610)
    night_luma = earth.node("RGBToBW", -1360, -605)
    earth.set(night_luma, 0, night)
    glow = earth.math("MULTIPLY", night_luma.outputs[0], 1.16, -1120, -610)
    emission = earth.mix(glow, (0, 0, 0, 1), (1, 0.42, 0.12, 1), -930, -620)
    night = earth.mix(day, emission, (0.002, 0.012, 0.028, 1), -650, -460)
    fresnel = earth.node("LayerWeight", -1000, 560)
    limb = earth.math("POWER", fresnel.outputs["Facing"], 2.7, -760, 640)
    light = earth.math("MULTIPLY", limb, day, -540, 560)
    air = earth.mix(light, night, (0.29, 0.72, 1.83, 1), -320, 510, "ADD")
    earth.set(earth.base, "Emission Color", air)
    earth.set(earth.base, "Emission Strength", 0.8)

    cloud, cloud_geo = sphere("Cloud deck", 1.0022, 0.0053)
    mask = cloud.image("clouds", -1530, 310)
    density = cloud.math("POWER", mask, 0.98, -1160, 220)
    opacity = cloud.math("MULTIPLY", density, 1.21, -900, 395, True)
    cloud.bump(mask, 0.0013, 0.51, -370, -300)
    cloud.set(cloud.base, "Roughness", 0.95)
    cloud.set(cloud.base, "Base Color", (0.89, 0.92, 0.975, 1))
    cloud.set(cloud.base, "Specular IOR Level", 0.023)
    cloud.set(cloud.base, "Emission Color", (0.018, 0.035, 0.072, 1))
    cloud.set(cloud.base, "Emission Strength", cloud.math("MULTIPLY", light_mask(cloud), 0.92, -770, 650))
    trans = cloud.node("BsdfTransparent", -40, 540)
    mix = cloud.node("MixShader", 430, 460)
    cloud.out.location = (700, 460)
    cloud.set(mix, 0, opacity)
    cloud.set(mix, 1, trans.outputs[0])
    cloud.set(mix, 2, cloud.base.outputs[0])
    cloud.set(cloud.out, 0, mix.outputs[0])
    cloud_geo.visible_glossy = False
    cycles.max_bounces = 1
    cycles.glossy_bounces = 0
    cycles.diffuse_bounces = 0
    cycles.transparent_max_bounces = 3
    cycles.samples = 24
    # The orthographic gate itself sweeps across the planet. The shell
    # shadows and the specular terminator are evaluated anew at each frame.
    r.use_motion_blur = False
    return camera


def make_station():
    world((0.011, 0.021, 0.045))
    ring = bpy.data.objects["Centrifuge rotation"]
    ring.driver_remove("rotation_euler", 2)
    rig = create("Tracking frame")
    ring.parent = rig
    for obj in list(scene.objects):
        if obj.type == "LIGHT" or obj.name == "Earth":
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH" and not obj.parent:
            obj.parent = rig
    cam = scene.camera
    cam.name = "Aft drive to centrifuge"
    for i in range(8 * FPS - 2, scene.frame_end + 2):
        p = poses[i]
        x, y, z = p["eye"]
        key(cam, "location", i, (x, -y, z))
        key(cam.data, "lens", i, cam.data.sensor_width * p["focal"] / ASPECT)
        key(cam.data, "shift_x", i, 0.5 - p["focusX"])
        key(cam.data, "shift_y", i, (p["focusY"] - 0.5) / ASPECT)
        key(rig, "rotation_euler", i, (0, p["tilt"], -p["bank"]))
        key(ring, "rotation_euler", i, (0, 0, -p["spin"]))

    # One collimated sun plus broad, dim blue bounce. The far side stays
    # in shadow and only picks up reflected light from nearby surfaces.
    lamp("Sol", (-0.826, 0.552, -0.12), (1, 0.843, 0.675), 11.4)
    lamp("Earthshine", (-2.5, 1.5, 2.25), (0.485, 0.69, 1), 29, 4.35)
    lamp("Reflected rim", (1.46, -2.35, -0.45), (0.303, 0.522, 1), 9, 2.7)

    # Local, stable pattern coordinates prevent sliding as sectors rotate.
    for name, base, metallic, rough in [
        ("Steel", (0.245, 0.284, 0.309, 1), 0.85, 0.315),
        ("Titanium", (0.609, 0.639, 0.681, 1), 0.87, 0.267),
        ("Thermal ceramic", (0.806, 0.786, 0.729, 1), 0.18, 0.49),
        ("Insulation", (0.821, 0.452, 0.15, 1), 0.94, 0.345),
        ("Photovoltaic glass", (0.014, 0.043, 0.094, 1), 0.53, 0.206),
    ]:
        s = Shader(bpy.data.materials[name])
        coords = s.node("TexCoord", -2100, 20)
        uv = coords.outputs["Object"]
        tile = s.node("TexBrick", -1350, 270)
        tile.offset = 0.28
        tile.offset_frequency = 3
        grid = name == "Photovoltaic glass"
        for attr, value in [
            ("Vector", uv),
            ("Scale", 1.0),
            ("Mortar Size", 0.00029 if grid else 0.00022),
            ("Mortar Smooth", 0.23),
            ("Brick Width", 0.012 if grid else 0.024),
            ("Row Height", 0.005 if grid else 0.017),
            ("Color1", base),
            ("Color2", tuple(v * 0.64 for v in base[:3]) + (1,)),
            ("Mortar", (0.28, 0.36, 0.47, 1) if grid else (0.041, 0.048, 0.054, 1)),
        ]:
            s.set(tile, attr, value)
        # A second plane for the sides of the cylinders.
        coord = s.node("VectorRotate", -1680, -240)
        coord.rotation_type = "X_AXIS"
        s.set(coord, "Angle", 1.5707963)
        s.set(coord, "Vector", uv)
        side = s.node("TexBrick", -1350, -300)
        for socket in tile.inputs:
            if socket.name != "Vector":
                s.set(side, socket.name, socket.default_value)
        s.set(side, "Vector", coord.outputs[0])
        split = s.node("SeparateXYZ", -1640, 600)
        s.set(split, 0, coords.outputs["Normal"])
        direction = s.math("ABSOLUTE", split.outputs["Z"], 0, -1300, 580)
        panel = s.mix(direction, side.outputs[0], tile.outputs[0], -920, 215)
        scratches = s.node("TexNoise", -960, -420)
        s.set(scratches, "Vector", uv)
        s.set(scratches, "Scale", 610 if name != "Insulation" else 282)
        s.set(scratches, "Detail", 2.0)
        grain = scratches.outputs[0]
        amount = s.math("MULTIPLY", grain, 0.23, -570, -460)
        roughness = s.math("ADD", amount, rough - 0.119, -350, -460, True)
        s.set(s.base, "Metallic", metallic)
        s.set(s.base, "Roughness", roughness)
        s.set(s.base, "Base Color", s.mix(0.16, panel, grain, -370, 245, "MULTIPLY"))
        ridges = s.mix(direction, side.outputs[1], tile.outputs[1], -890, 453)
        relief = s.mix(0.23, ridges, grain, -580, -60)
        s.bump(relief, 0.00024, 0.22 if name != "Insulation" else 0.72, -330, -70)
        if name == "Titanium":
            s.set(s.base, "Anisotropic", 0.29)
    # Small luminous beacons are actual geometry, visible in reflection.
    beacon = Shader("Signal red")
    beacon.set(beacon.base, "Emission Color", (1, 0.028, 0.004, 1))
    beacon.set(beacon.base, "Emission Strength", 8.4)

    def beacon_set(group, xyz, radius, material):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius)
        point = bpy.context.object
        point.data.materials.append(material)
        for step, hub in enumerate(list(bpy.data.collections[group].objects)):
            marker = point if not step else point.copy()
            if step:
                scene.collection.objects.link(marker)
            marker.name = hub.name + " beacon"
            marker.parent = hub
            marker.location = xyz

    beacon_set("Mast", (0, 0, 0.276), 0.0052, beacon.mat)
    beacon_set("Docking locks", (1.039, 0, 0), 0.005, beacon.mat)
    beacon_set("Radiators", (0.374, 0, -2.842), 0.0036, beacon.mat)
    beacon_set("Propellant", (0.217, 0, -1.10), 0.0039, beacon.mat)
    for z in [-2.138, -1.818, -1.498]:
        beacon_set("Propellant", (0.225, 0, z + 0.169), 0.0029, bpy.data.materials["Cabin"])
    bpy.ops.object.select_all(action="DESELECT")
    scene.frame_start = 8 * FPS
    r.motion_blur_shutter = 0.41
    cycles.samples = 24
    cycles.max_bounces = 4
    cycles.use_denoising = True
    cycles.denoiser = "OPTIX" if cycles.device == "GPU" else "OPENIMAGEDENOISE"
    cycles.denoising_use_gpu = cycles.device == "GPU"
    scene.view_settings.exposure = 0.42
    return cam


def complete(path):
    # A stopped render may leave the last PNG truncated.
    if not path.is_file() or path.stat().st_size < 1024:
        return False
    with path.open("rb") as image:
        image.seek(16)
        if int.from_bytes(image.read(4), "big") != WIDTH or int.from_bytes(image.read(4), "big") != HEIGHT:
            return False
        image.seek(-12, 2)
        return image.read() == bytes.fromhex("0000000049454e44ae426082")


def render_frames(indices):
    start = time.monotonic()
    for frame in indices:
        output = target / f"f{frame:04d}.png"
        if job == "render" and complete(output):
            continue
        scene.frame_set(frame)
        r.filepath = str(output)
        if layer == "earth":
            x, y, rad = projection(frame)
            r.use_border = True
            r.use_crop_to_border = False
            r.border_min_x = max(0, x - 1.03 * rad / ASPECT - 0.004)
            r.border_max_x = min(1, x + 1.03 * rad / ASPECT + 0.004)
            r.border_min_y = max(0, 1 - y - 1.03 * rad - 0.004)
            r.border_max_y = min(1, 1 - y + 1.03 * rad + 0.004)
        else:
            # Keep a guard area outside the measured screen-space bounds
            # of the armature, including motion blur and navigation lights.
            r.use_border = frame >= 460
            r.use_crop_to_border = False
            r.border_min_x = 0.465 if frame >= 536 else (0.351 if frame >= 496 else 0.12)
            r.border_max_x = 1.0
            r.border_min_y = 0.0
            r.border_max_y = 1.0
        bpy.ops.render.render(write_still=True)
        print("SHOT", frame, round(time.monotonic() - start, 2), flush=True)


if layer == "earth":
    make_earth()
    bpy.data.texts.new("Credits").write(
        "Earth Day Map, Earth Night Map, Earth Clouds. Solar System Scope, CC BY 4.0.\n"
        "https://www.solarsystemscope.com/textures/\nhttps://creativecommons.org/licenses/by/4.0/\n"
    )
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            view = area.spaces.active
            view.region_3d.view_perspective = "CAMERA"
            view.overlay.show_overlays = False
            view.shading.color_type = "TEXTURE"
    scene.frame_set(4 * FPS)
else:
    make_station()
    scene.frame_set(24 * FPS)
if job == "render" or job == "build":
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / (layer + ".blend")), compress=True)
if job == "sample":
    render_frames(map(int, params))
elif job == "render":
    render_frames(range(*map(int, params)))
