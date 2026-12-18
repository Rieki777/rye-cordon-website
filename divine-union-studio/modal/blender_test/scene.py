"""Divine Union test shot, "Field Adjacency", built from one prompt:

  Two empty ivory velvet armchairs face each other in a dim candlelit
  sanctuary. Between them a slow-breathing golden field of light, with tiny
  motes orbiting it. The camera slowly pushes in. Sincere, reverent, no text.

Procedural only (no downloaded assets). Animation is all drivers, so no
keyframe API is needed. Run headless:
  blender -b -P scene.py -- --start 1 --end 240 --samples 96 --scale 100 --out /tmp/out
"""
import math
import random
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
opt = {"start": 1, "end": 240, "samples": 96, "scale": 100, "out": "/tmp/out"}
for i in range(0, len(args), 2):
    k = args[i].lstrip("-")
    opt[k] = args[i + 1] if k == "out" else int(args[i + 1])

random.seed(11111)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
FRAMES = 240


# ---------- helpers ----------
def mat(name, base=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, sheen=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*base, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if sheen:
        p.inputs["Sheen Weight"].default_value = sheen
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    return m


def glow_volume(name, color, strength, radius):
    """Emission that fades from the center to nothing at the sphere's edge (no hard rim)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1 / radius,) * 3
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    power = nt.nodes.new("ShaderNodeMath")
    power.operation = "POWER"
    power.inputs[1].default_value = 2.2
    scale = nt.nodes.new("ShaderNodeMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = strength
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.0
    vol.inputs["Emission Color"].default_value = (*color, 1)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], power.inputs[0])
    nt.links.new(power.outputs["Value"], scale.inputs[0])
    nt.links.new(scale.outputs["Value"], vol.inputs["Emission Strength"])
    nt.links.new(vol.outputs["Volume"], nt.nodes["Material Output"].inputs["Volume"])
    return m


def active():
    return bpy.context.view_layer.objects.active


def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True


def cube(name, loc, size, material, bevel=0.035, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, scale=size)
    o = active()
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("Bevel", "BEVEL")
    b.width = bevel
    b.segments = 5
    b.limit_method = "ANGLE"
    smooth(o)
    o.data.materials.append(material)
    if parent:
        o.parent = parent
    return o


def drive(owner, path, expr, index=-1):
    fc = owner.driver_add(path, index) if index >= 0 else owner.driver_add(path)
    fc.driver.type = "SCRIPTED"
    fc.driver.expression = expr
    return fc


def empty(name, loc=(0, 0, 0)):
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=loc)
    o = active()
    o.name = name
    return o


# ---------- materials ----------
velvet = mat("ivory velvet", base=(0.82, 0.76, 0.66), rough=0.85, sheen=0.7)
gold = mat("brushed gold", base=(0.95, 0.72, 0.38), rough=0.28, metal=1.0)
floor_m = mat("dark floor", base=(0.045, 0.028, 0.02), rough=0.32)
rug_m = mat("oxblood rug", base=(0.18, 0.03, 0.04), rough=0.9, sheen=0.5)
wall_m = mat("plum wall", base=(0.035, 0.018, 0.035), rough=0.92)
wax = mat("candle wax", base=(0.9, 0.86, 0.76), rough=0.55)
flame = mat("flame", base=(1, 0.6, 0.2), emit=(1.0, 0.55, 0.18), strength=40)
core_m = mat("field core", base=(1, 0.85, 0.5), emit=(1.0, 0.78, 0.42), strength=14)
mote_m = mat("mote", base=(1, 0.9, 0.6), emit=(1.0, 0.86, 0.55), strength=22)
ring_m = mat("ring", base=(1, 0.8, 0.45), emit=(1.0, 0.75, 0.38), strength=6)

# ---------- room ----------
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
active().data.materials.append(floor_m)
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=2.3, depth=0.012, location=(0, 0, 0.006))
rug = active()
smooth(rug)
rug.data.materials.append(rug_m)
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 4.2, 6), rotation=(math.radians(90), 0, 0))
active().data.materials.append(wall_m)

# ---------- two armchairs ----------
def chair(x, yaw):
    root = empty(f"chair {x}", (x, 0, 0))
    cube("seat", (0, 0, 0.47), (0.78, 0.72, 0.2), velvet, parent=root)
    cube("back", (0, 0.31, 0.95), (0.78, 0.16, 0.82), velvet, bevel=0.06, parent=root)
    for sx in (-1, 1):
        cube("arm", (sx * 0.4, -0.02, 0.66), (0.15, 0.7, 0.3), velvet, bevel=0.05, parent=root)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.03, depth=0.37, location=(sx * 0.33, sy * 0.28, 0.185))
            leg = active()
            smooth(leg)
            leg.data.materials.append(gold)
            leg.parent = root
    root.rotation_euler = (0, 0, math.radians(yaw))
    return root

chair(-1.3, -90)  # front turned toward +x, the field
chair(1.3, 90)

# ---------- candles behind, in an arc ----------
for i, (cx, cy, h) in enumerate([(-1.05, 2.6, 1.15), (-0.7, 2.2, 0.85), (-0.35, 2.9, 1.35), (0.35, 2.9, 1.3), (0.7, 2.2, 0.9), (1.05, 2.6, 1.2)]):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.06, depth=h, location=(cx, cy, h / 2))
    c = active()
    smooth(c)
    c.data.materials.append(wax)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.025, location=(cx, cy, h + 0.04), scale=(1, 1, 2.2))
    f = active()
    smooth(f)
    f.data.materials.append(flame)
    bpy.ops.object.light_add(type="POINT", location=(cx, cy, h + 0.07))
    L = active()
    L.data.color = (1.0, 0.6, 0.3)
    L.data.shadow_soft_size = 0.03
    drive(L.data, "energy", f"6 + 1.4*sin(frame*0.83 + {i*1.7:.2f}) + 0.8*sin(frame*2.1 + {i:.1f})")

# ---------- the field ----------
CENTER = (0, 0, 0.92)
bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.12, location=CENTER)
core = active()
smooth(core)
core.data.materials.append(core_m)
drive(core, "scale", "1 + 0.12*sin(frame/11)", 0)
drive(core, "scale", "1 + 0.12*sin(frame/11)", 1)
drive(core, "scale", "1 + 0.12*sin(frame/11)", 2)

for name, rad, strength, phase in (("field inner", 0.4, 9.0, 0.0), ("field halo", 1.0, 1.6, 1.3)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=rad, location=CENTER)
    s = active()
    s.name = name
    smooth(s)
    s.data.materials.append(glow_volume(name, (1.0, 0.72, 0.36), strength, rad))
    for ax in range(3):
        drive(s, "scale", f"1 + 0.07*sin(frame/11 + {phase})", ax)

bpy.ops.object.light_add(type="POINT", location=CENTER)
field_light = active()
field_light.data.color = (1.0, 0.74, 0.4)
field_light.data.shadow_soft_size = 0.25
drive(field_light.data, "energy", "160 + 45*sin(frame/11)")

# a thin ring turning slowly around the field, tilted
bpy.ops.mesh.primitive_torus_add(major_radius=0.55, minor_radius=0.006, major_segments=128, minor_segments=12, location=CENTER)
ring = active()
smooth(ring)
ring.data.materials.append(ring_m)
ring.rotation_euler = (math.radians(68), 0, 0)
drive(ring, "rotation_euler", "frame*0.012", 2)

# motes on several tilted orbits
for k in range(7):
    pivot = empty(f"orbit {k}", CENTER)
    pivot.rotation_euler = (math.radians(random.uniform(-35, 35)), math.radians(random.uniform(-35, 35)), 0)
    drive(pivot, "rotation_euler", f"frame*{random.uniform(0.006, 0.02) * random.choice((-1, 1)):.4f} + {k}", 2)
    for _ in range(22):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(0.45, 1.05)
        z = random.uniform(-0.18, 0.18)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=random.uniform(0.004, 0.011), location=(0, 0, 0))
        m = active()
        m.data.materials.append(mote_m)
        m.parent = pivot
        m.location = (r * math.cos(a), r * math.sin(a), z)

# ---------- light ----------
bpy.ops.object.light_add(type="AREA", location=(0, -0.4, 3.4))
key = active()
key.data.size = 2.4
key.data.energy = 70
key.data.color = (1.0, 0.86, 0.72)
bpy.ops.object.light_add(type="AREA", location=(0, 3.2, 2.6), rotation=(math.radians(-60), 0, 0))
rim = active()
rim.data.size = 3
rim.data.energy = 55
rim.data.color = (0.72, 0.66, 1.0)

world = bpy.data.worlds.new("sanctuary")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.003, 0.006, 1)
scene.world = world

# ---------- camera: a slow, eased push-in ----------
target = empty("look", (0, 0, 0.98))
bpy.ops.object.camera_add(location=(0, -5.6, 1.3))
cam = active()
scene.camera = cam
cam.data.lens = 40
cam.data.dof.use_dof = True
cam.data.dof.focus_object = target
cam.data.dof.aperture_fstop = 2.8
con = cam.constraints.new("TRACK_TO")
con.target = target
con.track_axis = "TRACK_NEGATIVE_Z"
con.up_axis = "UP_Y"
ease = f"(1 - cos(pi*(frame-1)/{FRAMES-1}))/2"
drive(cam, "location", f"-5.6 + 1.75*{ease}", 1)
drive(cam, "location", f"1.3 - 0.16*{ease}", 2)
drive(cam, "location", f"0.12*sin(frame/60)", 0)

# ---------- render ----------
r = scene.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y = 2160, 3840
r.resolution_percentage = opt["scale"]
r.fps = 24
scene.frame_start, scene.frame_end = opt["start"], opt["end"]
r.use_persistent_data = True
r.image_settings.file_format = "PNG"
r.image_settings.color_depth = "8"
r.image_settings.compression = 15
r.filepath = opt["out"].rstrip("/") + "/f_"

try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass

cy = scene.cycles
prefs = bpy.context.preferences.addons["cycles"].preferences
device = "CPU"
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            device = kind
            break
    except TypeError:
        continue
cy.device = "GPU" if device != "CPU" else "CPU"
cy.samples = opt["samples"]
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.02
cy.use_denoising = True
# The OptiX denoiser fails to start in Modal's container (and blacks out frames); OIDN runs on the GPU too.
cy.denoiser = "OPENIMAGEDENOISE"
try:
    cy.denoising_use_gpu = True
except AttributeError:
    pass
cy.max_bounces = 6
cy.diffuse_bounces = 3
cy.glossy_bounces = 3
cy.transmission_bounces = 4
cy.volume_bounces = 0
cy.volume_step_rate = 2.0
cy.caustics_reflective = False
cy.caustics_refractive = False
if opt.get("cpu"):
    cy.device = "CPU"
    cy.denoiser = "OPENIMAGEDENOISE"
    device = "CPU(forced)"
print(f"STUDIO device={device} frames={opt['start']}-{opt['end']} samples={opt['samples']} scale={opt['scale']}", flush=True)
scene.frame_set(opt["start"])
bad = [f"{o.name}:{fc.data_path}[{fc.array_index}]" for o in list(bpy.data.objects) + [l for l in bpy.data.lights]
       if o.animation_data for fc in o.animation_data.drivers if not fc.driver.is_valid]
print(f"STUDIO cam={tuple(round(v, 2) for v in cam.matrix_world.translation)} invalid_drivers={len(bad)} {bad[:4]}", flush=True)
print(f"STUDIO autoexec={bpy.context.preferences.filepaths.use_scripts_auto_execute}", flush=True)
bpy.ops.render.render(animation=True)
