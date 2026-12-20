"""Export the website's actual instanced geometry as a self-contained Blender scene.

Run with Blender 5 and Node.js 22+ from the repository root.
blender -b --factory-startup --python tools/build-navigator.py -- /path/to/Navigator.blend
"""
import json
import math
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if OUTPUT.suffix.lower() != ".blend":
    raise ValueError("Choose a .blend file for the output")

source = """
import { navigatorModel } from './navigator.js'
import { orbitCamera } from './orbit.js'
const parts = navigatorModel().map(({count, spin, vertices, indices}) =>
  ({count, spin, vertices: Array.from(vertices), indices: Array.from(indices)}))
const pose = orbitCamera(24,16/9,false)
console.log(JSON.stringify({parts,pose,endSpin:orbitCamera(31,16/9,false).spin}))
"""
data = json.loads(subprocess.check_output(
    ["node", "--input-type=module", "-e", source], cwd=ROOT, encoding="utf-8"
))
pose = data["pose"]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.resolution_percentage = 100
scene.frame_start, scene.frame_end, scene.render.fps = 1, 169, 24
scene.world = bpy.data.worlds.new("Orbital night")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.003, .006, .015, 1)


def material(name, rgb, metal, roughness, power=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*rgb, 1)
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    if power:
        shader.inputs["Emission Color"].default_value = mat.diffuse_color
        shader.inputs["Emission Strength"].default_value = power
    return mat


alloys = [
    material("Graphite", (.047, .062, .086), .75, .48),
    material("Steel", (.23, .26, .31), .78, .36),
    material("Titanium", (.55, .57, .62), .79, .29),
    material("Thermal ceramic", (.805, .788, .762), .19, .46),
    material("Rescue red", (.57, .061, .025), .15, .39),
    material("Insulation", (.89, .46, .142), .89, .34),
    material("Photovoltaic glass", (.014, .055, .14), .48, .24),
    material("Cabin", (1, .61, .29), .1, .23, 4),
    material("Engine", (.16, .52, 1), .1, .2, 6),
]


def link(name, payload=None, collection=scene.collection):
    obj = bpy.data.objects.new(name, payload)
    collection.objects.link(obj)
    return obj


def blender_basis(p):
    return Vector((p[0], -p[1], p[2]))


def build_mesh(name, part):
    """Weld corners while retaining sharp edges and smooth cylinder normals."""
    raw = part["vertices"]
    corners = [blender_basis(raw[i:i + 3]) for i in range(0, len(raw), 7)]
    normal = [blender_basis(raw[i + 3:i + 6]) for i in range(0, len(raw), 7)]
    lookup, faces, materials, loops = {}, [], [], []
    indices = part["indices"]
    for i in range(0, len(indices), 3):
        a, b, c = indices[i:i + 3]
        face = (corners[b] - corners[a]).cross(corners[c] - corners[a])
        if face.dot(normal[a]) < 0:
            b, c = c, b
        ids = [lookup.setdefault(tuple(corners[v]), len(lookup)) for v in (a, b, c)]
        if len(set(ids)) != 3:
            continue
        faces.append(ids)
        materials.append(int(raw[a * 7 + 6]))
        loops.extend([normal[a], normal[b], normal[c]])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(list(lookup), [], faces)
    for mat in alloys:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("material_index", materials)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.normals_split_custom_set(loops)
    mesh.update()
    return mesh


ring = link("Centrifuge rotation")
ring.empty_display_size = .12
driver = ring.driver_add("rotation_euler", 2).driver
driver.expression = f"{-pose['spin']} - (frame - 1) * {(data['endSpin'] - pose['spin']) / 168}"
groups = ["Habitat", "Docking locks", "Collectors", "Stays", "Mast",
          "Bridge", "Propellant", "Radiators"]
for name, part in zip(groups, data["parts"], strict=True):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    mesh = build_mesh(name, part)
    for step in range(part["count"]):
        obj = link(f"{name} {step+1:02}", mesh, collection)
        obj.rotation_euler.z = -step * math.tau / part["count"]
        if part["spin"]:
            obj.parent = ring

# Off-axis pinhole lens, preserving a round station in a 16:9 frame.
camera = link("Overview", bpy.data.cameras.new("Shift lens"))
camera.location = blender_basis(pose["eye"])
aspect = 16 / 9
camera.data.lens = camera.data.sensor_width * pose["focal"] / aspect
camera.data.shift_x = .5 - pose["focusX"]
camera.data.shift_y = (pose["focusY"] - .5) / aspect
camera.data.clip_start = .005
scene.camera = camera


def light(name, direction, color, power, size=0):
    lamp = link(name, bpy.data.lights.new(name, "AREA" if size else "SUN"))
    lamp.location = direction
    lamp.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()
    lamp.data.color = color
    lamp.data.energy = power
    if size:
        lamp.data.shape, lamp.data.size = "DISK", size
    else:
        lamp.data.angle = math.radians(.53)


light("Sunlight", (-.759, .572, .311), (1, .77, .52), 8.5)
light("Sky fill", (1, -2, 2), (.27, .54, 1), 18, 3.8)
light("Rim", (1.3, .6, -2.7), (.41, .68, 1), 36, 1.9)

# Pack the same two licensed surface maps as the website. A single distant
# sphere is adequate for the locked seven-second overview.
x, y, radius, _ = pose["globe"]
depth = 12
scale = depth / pose["focal"]
offset = Vector(((x - pose["focusX"]) * aspect * scale, (pose["focusY"] - y) * scale, -depth))
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=radius * scale,
                                   location=camera.location + offset)
earth = bpy.context.active_object
earth.name = "Earth"
earth.rotation_euler = (math.pi / 2, .38, .7)
earth.visible_shadow = False
bpy.ops.object.shade_smooth()
planet = material("Earth and clouds", (.03, .18, .38), .04, .48)
earth.data.materials.append(planet)
nodes, connect = planet.node_tree.nodes, planet.node_tree.links.new
land, clouds = (nodes.new("ShaderNodeTexImage") for _ in range(2))
for i, (layer, filename) in enumerate([(land, "earth"), (clouds, "earth-clouds")]):
    layer.image = bpy.data.images.load(str(ROOT / "assets" / (filename + ".jpg")))
    layer.image.pack()
    layer.location = (-960, -350 * i)
mix = nodes.new("ShaderNodeMixRGB")
mix.location = (-550, 0)
mix.inputs[2].default_value = (.96, .98, 1, 1)
connect(clouds.outputs[0], mix.inputs[0])
connect(land.outputs[0], mix.inputs[1])
connect(mix.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
bpy.data.texts.new("Credits").write(
    "Earth Day Map, Earth Clouds. Solar System Scope, CC BY 4.0.\n"
    "https://www.solarsystemscope.com/textures/\nhttps://creativecommons.org/licenses/by/4.0/\n"
    "Geometry: BEYOND homepage. Visual reference: https://utopieselective.artstation.com/projects/Qz96yd\n"
)
bpy.ops.object.select_all(action="DESELECT")
scene.frame_set(85)
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        view = area.spaces.active
        view.region_3d.view_perspective = "CAMERA"
        view.overlay.show_overlays = False
        view.shading.color_type = "MATERIAL"
        view.shading.show_cavity = True
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT), compress=True)
