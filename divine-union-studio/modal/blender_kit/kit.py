"""The scene kit: what a Blender station scene is built from (stations/19-blender).

Trusted code only. build.py calls these from a checked `scene/1` spec (data,
never code); nothing here touches files beyond the shipped fonts, the network
or the render settings. run_scene.py calls _setup() before the build and
_finish() after it, and _tick(frame) before each frame it renders.

Colors are the lane's palette names ("ivory", "gold", "ink", ...), from its
brand.json, or "#RRGGBB". Lengths are meters, angles degrees, times seconds.
The words drawn (text, labels, counters) are the spec's values, which the
Studio linted before it paid for anything.
"""
import math
import random

import bpy

# Set by _setup from the job.
FRAMES = 144
SECONDS = 6.0
FPS = 24
WIDTH = 1080
HEIGHT = 1920

_palette = {}
_font_path = None
_font = None
_tickers = []
_camera = None
_lights = 0
_rng = random.Random(11111)

# What a palette name means when the lane's brand.json has no such color (sRGB hex).
_FALLBACK = {
    "ivory": "#F4EDE1", "ink": "#1E1A16", "gold": "#B08D57", "greige": "#DDD5C8",
    "white": "#FFFFFF", "black": "#050505", "plum": "#2A1626", "oxblood": "#3A0A10",
    "warm": "#FFC98A", "cool": "#B8B0FF", "candle": "#FF9A4D",
}


class SceneError(RuntimeError):
    """The scene asked for something the kit can't do. The message says what."""


# ---- set up and finish (the runner's, not the body's) ------------------------

def _setup(job, font_dir):
    global FRAMES, SECONDS, FPS, WIDTH, HEIGHT, _palette, _font_path, _rng
    FPS = int(job.get("fps", 24))
    FRAMES = int(job["frames"])
    SECONDS = FRAMES / FPS
    WIDTH = int(job["width"])
    HEIGHT = int(job["height"])
    _palette = {str(k).lower(): str(v) for k, v in (job.get("palette") or {}).items()}
    _rng = random.Random(int(job.get("seed", 11111)))
    font = str(job.get("font") or "")
    if font and all(c.isalnum() or c in "._-" for c in font) and font.endswith((".ttf", ".otf")):
        _font_path = f"{font_dir}/{font}"
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, FRAMES
    scene.render.fps = FPS
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    world = bpy.data.worlds.new("studio world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.003, 0.0025, 0.004, 1)
    scene.world = world


def _finish():
    """A camera and some light when the body made none; the scene's object count checked."""
    if _camera is None:
        camera_push()
    if _lights == 0:
        three_point()
    n = len(bpy.data.objects)
    if n > 3000:
        raise SceneError(f"the scene has {n} objects, over 3000")


def _tick(frame):
    for fn in _tickers:
        fn(frame)


# ---- helpers ------------------------------------------------------------------

def _num(v, name, lo, hi):
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise SceneError(f"{name} must be a number")
    if not math.isfinite(x) or x < lo or x > hi:
        raise SceneError(f"{name} must be from {lo} to {hi}, not {v}")
    return x


def _vec(v, name, lim=50.0):
    try:
        t = tuple(float(x) for x in v)
    except TypeError:
        raise SceneError(f"{name} must be three numbers")
    if len(t) != 3 or not all(math.isfinite(x) and abs(x) <= lim for x in t):
        raise SceneError(f"{name} must be three numbers within {lim}")
    return t


def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def color(name):
    """A palette name ("gold") or "#RRGGBB", as linear RGB."""
    if isinstance(name, (tuple, list)) and len(name) == 3:
        return tuple(_num(x, "a color channel", 0, 1) for x in name)
    key = str(name).strip().lower()
    hexv = key if key.startswith("#") else _palette.get(key) or _FALLBACK.get(key)
    if not hexv or len(hexv) != 7:
        known = ", ".join(sorted(set(_palette) | set(_FALLBACK)))
        raise SceneError(f"no color '{name}'. Colors: {known}")
    try:
        rgb = [int(hexv[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    except ValueError:
        raise SceneError(f"'{name}' isn't a color")
    return tuple(_srgb_to_linear(c) for c in rgb)


def _link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _active():
    return bpy.context.view_layer.objects.active


def _smooth(obj):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True


def _assign(obj, material):
    if material is None:
        return obj
    if isinstance(material, str):
        material = matte(material)
    if obj.data is not None and hasattr(obj.data, "materials"):
        obj.data.materials.clear()
        obj.data.materials.append(material)
    return obj


def _drive(owner, prop, index, expr):
    fc = owner.driver_add(prop, index) if index >= 0 else owner.driver_add(prop)
    fc.driver.type = "SCRIPTED"
    fc.driver.expression = expr
    return fc


def _ease():
    return f"((1 - cos(pi*(frame-1)/{max(1, FRAMES - 1)}))/2)"


def _principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes["Principled BSDF"]


# ---- materials ----------------------------------------------------------------

def velvet(tint="ivory", sheen=0.8):
    """Soft velvet: a rough base with a bright sheen at grazing angles."""
    m, p = _principled(f"velvet {tint}")
    p.inputs["Base Color"].default_value = (*color(tint), 1)
    p.inputs["Roughness"].default_value = 0.9
    p.inputs["Sheen Weight"].default_value = _num(sheen, "sheen", 0, 1)
    p.inputs["Sheen Roughness"].default_value = 0.35
    return m


def gold(roughness=0.25, tint="gold"):
    """Polished or brushed gold metal."""
    m, p = _principled(f"gold {roughness}")
    base = color(tint)
    p.inputs["Base Color"].default_value = (min(1, base[0] * 1.6 + 0.2), min(1, base[1] * 1.4 + 0.1), min(1, base[2] * 1.1), 1)
    p.inputs["Metallic"].default_value = 1.0
    p.inputs["Roughness"].default_value = _num(roughness, "roughness", 0, 1)
    return m


def glass(tint="white", roughness=0.02, ior=1.45):
    """Clear or tinted glass."""
    m, p = _principled(f"glass {tint}")
    p.inputs["Base Color"].default_value = (*color(tint), 1)
    p.inputs["Roughness"].default_value = _num(roughness, "roughness", 0, 1)
    p.inputs["Transmission Weight"].default_value = 1.0
    p.inputs["IOR"].default_value = _num(ior, "ior", 1, 2.5)
    return m


def emissive(tint="gold", strength=8.0):
    """A surface that glows: halos, rings, motes, lit numbers."""
    m, p = _principled(f"emissive {tint}")
    c = color(tint)
    p.inputs["Base Color"].default_value = (*c, 1)
    p.inputs["Emission Color"].default_value = (*c, 1)
    p.inputs["Emission Strength"].default_value = _num(strength, "strength", 0, 200)
    return m


def matte(tint="ivory", roughness=0.6):
    """A plain surface in a palette color."""
    m, p = _principled(f"matte {tint}")
    p.inputs["Base Color"].default_value = (*color(tint), 1)
    p.inputs["Roughness"].default_value = _num(roughness, "roughness", 0, 1)
    return m


def marble(tint="ivory", roughness=0.18):
    """Polished stone, veined with noise."""
    m, p = _principled(f"marble {tint}")
    nt = m.node_tree
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 8.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    base = color(tint)
    ramp.color_ramp.elements[0].color = (*base, 1)
    ramp.color_ramp.elements[1].color = (base[0] * 0.75, base[1] * 0.72, base[2] * 0.7, 1)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = _num(roughness, "roughness", 0, 1)
    p.inputs["Coat Weight"].default_value = 0.4
    return m


def _glow_material(name, tint, strength, radius):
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
    vol.inputs["Emission Color"].default_value = (*color(tint), 1)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], power.inputs[0])
    nt.links.new(power.outputs["Value"], scale.inputs[0])
    nt.links.new(scale.outputs["Value"], vol.inputs["Emission Strength"])
    nt.links.new(vol.outputs["Volume"], nt.nodes["Material Output"].inputs["Volume"])
    return m


# ---- the room, light and camera ---------------------------------------------------

def room(floor="ink", wall="plum", rug=None, depth=4.2):
    """A dim sanctuary: a floor, a back wall `depth` m behind the subject, an optional round rug."""
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    f = _active()
    f.name = "floor"
    _assign(f, matte(floor, 0.32))
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, _num(depth, "depth", 1, 20), 6), rotation=(math.radians(90), 0, 0))
    w = _active()
    w.name = "wall"
    _assign(w, matte(wall, 0.92))
    if rug:
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=2.3, depth=0.012, location=(0, 0, 0.006))
        r = _active()
        _smooth(r)
        _assign(r, velvet(rug, 0.5))
    return f


def candles(count=6, radius=1.2, y=2.5, tint="candle"):
    """An arc of lit candles behind the subject, flickering."""
    n = int(_num(count, "count", 1, 24))
    objs = []
    wax = matte("ivory", 0.55)
    flame = emissive(tint, 40)
    for i in range(n):
        a = math.pi * (0.15 + 0.7 * (i / max(1, n - 1)))
        x = -math.cos(a) * _num(radius, "radius", 0.2, 6)
        cy = _num(y, "y", -10, 10) + math.sin(a) * 0.4
        h = 0.8 + 0.5 * _rng.random()
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.06, depth=h, location=(x, cy, h / 2))
        c = _active()
        _smooth(c)
        _assign(c, wax)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.025, location=(x, cy, h + 0.04), scale=(1, 1, 2.2))
        fl = _active()
        _assign(fl, flame)
        bpy.ops.object.light_add(type="POINT", location=(x, cy, h + 0.07))
        L = _active()
        L.data.color = color(tint)
        L.data.shadow_soft_size = 0.03
        _drive(L.data, "energy", -1, f"6 + 1.4*sin(frame*0.83 + {i * 1.7:.2f}) + 0.8*sin(frame*2.1 + {i:.1f})")
        objs.append(c)
    global _lights
    _lights += n
    return objs


def light(kind="AREA", location=(0, -1, 3), energy=80, tint="warm", size=2.0, rotation=(0, 0, 0)):
    """One light: AREA, POINT or SPOT. Energy in watts."""
    kind = str(kind).upper()
    if kind not in ("AREA", "POINT", "SPOT"):
        raise SceneError("a light is AREA, POINT or SPOT")
    rot = tuple(math.radians(a) for a in _vec(rotation, "rotation", 360))
    bpy.ops.object.light_add(type=kind, location=_vec(location, "location"), rotation=rot)
    L = _active()
    L.data.energy = _num(energy, "energy", 0, 5000)
    L.data.color = color(tint)
    if kind == "AREA":
        L.data.size = _num(size, "size", 0.01, 20)
    else:
        L.data.shadow_soft_size = _num(size, "size", 0, 5) / 4
    global _lights
    _lights += 1
    return L


def three_point(target=(0, 0, 1), key=70, rim=55, warmth="warm", rim_tint="cool"):
    """A soft key above and in front, a cool rim behind, a faint fill."""
    t = _vec(target, "target")
    light("AREA", (t[0], t[1] - 1.4, t[2] + 2.4), key, warmth, 2.4)
    light("AREA", (t[0], t[1] + 3.2, t[2] + 1.6), rim, rim_tint, 3.0, (-60, 0, 0))
    light("AREA", (t[0] - 2.5, t[1] - 1.5, t[2] + 0.4), key * 0.2, warmth, 2.0, (0, -70, 0))


def camera_push(start=(0, -5.6, 1.3), end=(0, -3.9, 1.15), target=(0, 0, 1.0), lens=40, fstop=2.8, drift=0.12):
    """The camera: an eased push from `start` to `end` over the clip, aimed at `target`, with a slow sideways drift."""
    global _camera
    s, e, t = _vec(start, "start"), _vec(end, "end"), _vec(target, "target")
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=t)
    look = _active()
    look.name = "look"
    bpy.ops.object.camera_add(location=s)
    cam = _active()
    bpy.context.scene.camera = cam
    cam.data.lens = _num(lens, "lens", 12, 200)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = look
    cam.data.dof.aperture_fstop = _num(fstop, "fstop", 0.8, 32)
    con = cam.constraints.new("TRACK_TO")
    con.target = look
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    ease = _ease()
    d = _num(drift, "drift", 0, 2)
    _drive(cam, "location", 0, f"{s[0]:.4f} + {e[0] - s[0]:.4f}*{ease} + {d:.4f}*sin(frame/60)")
    _drive(cam, "location", 1, f"{s[1]:.4f} + {e[1] - s[1]:.4f}*{ease}")
    _drive(cam, "location", 2, f"{s[2]:.4f} + {e[2] - s[2]:.4f}*{ease}")
    _camera = cam
    return cam


def camera_orbit(target=(0, 0, 1.0), distance=4.5, height=1.3, degrees=30, lens=40, fstop=2.8):
    """The camera: a slow eased arc of `degrees` around `target`, at `distance` and `height`."""
    global _camera
    t = _vec(target, "target")
    d = _num(distance, "distance", 0.5, 20)
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=t)
    pivot = _active()
    pivot.name = "orbit"
    bpy.ops.object.camera_add(location=(0, 0, 0))
    cam = _active()
    cam.parent = pivot
    cam.location = (0, -d, _num(height, "height", 0, 10) - t[2])
    bpy.context.scene.camera = cam
    cam.data.lens = _num(lens, "lens", 12, 200)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = pivot
    cam.data.dof.aperture_fstop = _num(fstop, "fstop", 0.8, 32)
    con = cam.constraints.new("TRACK_TO")
    con.target = pivot
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    sweep = math.radians(_num(degrees, "degrees", -180, 180))
    _drive(pivot, "rotation_euler", 2, f"{-sweep / 2:.5f} + {sweep:.5f}*{_ease()}")
    _camera = cam
    return cam


# ---- geometry ----------------------------------------------------------------------

def place(obj, location=None, rotation=None, scale=None):
    """Moves, turns (degrees) or scales an object the kit made."""
    if location is not None:
        obj.location = _vec(location, "location")
    if rotation is not None:
        obj.rotation_euler = tuple(math.radians(a) for a in _vec(rotation, "rotation", 360))
    if scale is not None:
        s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
        obj.scale = _vec(s, "scale", 50)
    return obj


def _prim(op, material, location, rotation, scale, smooth=True, **kw):
    op(location=_vec(location, "location"), **kw)
    o = _active()
    place(o, rotation=rotation, scale=scale)
    if smooth:
        _smooth(o)
    return _assign(o, material)


def cube(location=(0, 0, 0.5), size=1.0, material=None, rotation=(0, 0, 0), scale=1.0, bevel=0.03):
    """A box, its edges softly beveled."""
    o = _prim(bpy.ops.mesh.primitive_cube_add, None, location, rotation, scale, smooth=False, size=_num(size, "size", 0.001, 30))
    if bevel:
        b = o.modifiers.new("Bevel", "BEVEL")
        b.width = _num(bevel, "bevel", 0, 1)
        b.segments = 4
        b.limit_method = "ANGLE"
        _smooth(o)
    return _assign(o, material)


def sphere(location=(0, 0, 1), radius=0.5, material=None, scale=1.0):
    return _prim(bpy.ops.mesh.primitive_uv_sphere_add, material, location, (0, 0, 0), scale, segments=64, ring_count=32, radius=_num(radius, "radius", 0.001, 30))


def cylinder(location=(0, 0, 0.5), radius=0.5, depth=1.0, material=None, rotation=(0, 0, 0), scale=1.0):
    return _prim(bpy.ops.mesh.primitive_cylinder_add, material, location, rotation, scale, vertices=96, radius=_num(radius, "radius", 0.001, 30), depth=_num(depth, "depth", 0.001, 30))


def torus(location=(0, 0, 1), radius=0.5, thickness=0.02, material=None, rotation=(0, 0, 0)):
    return _prim(
        bpy.ops.mesh.primitive_torus_add, material, location, rotation, 1.0,
        major_radius=_num(radius, "radius", 0.001, 30), minor_radius=_num(thickness, "thickness", 0.0005, 5), major_segments=160, minor_segments=16,
    )


def plane(location=(0, 0, 0), size=2.0, material=None, rotation=(0, 0, 0)):
    return _prim(bpy.ops.mesh.primitive_plane_add, material, location, rotation, 1.0, smooth=False, size=_num(size, "size", 0.001, 60))


# ---- glow and sacred geometry ---------------------------------------------------

def glow(location=(0, 0, 1), radius=0.6, tint="gold", strength=6.0, breathe=0.07, light=True):
    """A soft volumetric glow: bright at the center, fading to nothing at `radius`. Breathes slowly."""
    r = _num(radius, "radius", 0.02, 10)
    loc = _vec(location, "location")
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=loc)
    s = _active()
    s.name = "glow"
    _smooth(s)
    s.data.materials.append(_glow_material("glow", tint, _num(strength, "strength", 0, 100), r))
    b = _num(breathe, "breathe", 0, 0.5)
    for ax in range(3):
        _drive(s, "scale", ax, f"1 + {b:.4f}*sin(frame/11)")
    if light:
        bpy.ops.object.light_add(type="POINT", location=loc)
        L = _active()
        L.data.color = color(tint)
        L.data.shadow_soft_size = r * 0.3
        _drive(L.data, "energy", -1, f"{60 * r * strength:.2f} + {15 * r * strength:.2f}*sin(frame/11)")
        global _lights
        _lights += 1
    return s


def ring(location=(0, 0, 1), radius=0.55, thickness=0.006, tint="gold", strength=6.0, tilt=68, spin=0.012):
    """A thin glowing ring, tilted `tilt` degrees, turning `spin` radians a frame."""
    o = torus(location, radius, thickness, emissive(tint, strength), (tilt, 0, 0))
    if spin:
        _drive(o, "rotation_euler", 2, f"frame*{_num(spin, 'spin', -0.5, 0.5):.5f}")
    return o


def halo(location=(0, 0, 1.9), radius=0.32, tint="gold", strength=10.0, tilt=80):
    """A halo: a bright ring with a soft glow around it."""
    o = ring(location, radius, 0.012, tint, strength, tilt, 0.004)
    glow(location, radius * 1.4, tint, strength * 0.25, 0.04, light=False)
    return o


def flower_of_life(location=(0, 0, 1), radius=0.18, rings=2, tint="gold", strength=5.0, thickness=0.004, facing="camera", spin=0.003):
    """The flower of life: overlapping circles of `radius`, 1 + 6 + 12 at rings=2. Faces the camera (-Y) or lies flat ("up")."""
    loc = _vec(location, "location")
    r = _num(radius, "radius", 0.01, 5)
    n = int(_num(rings, "rings", 0, 3))
    mat = emissive(tint, _num(strength, "strength", 0, 100))
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=loc)
    root = _active()
    root.name = "flower of life"
    centers = {(0.0, 0.0)}
    frontier = {(0.0, 0.0)}
    for _ in range(n):
        nxt = set()
        for cx, cy in frontier:
            for k in range(6):
                a = math.pi / 3 * k
                p = (round(cx + r * math.cos(a), 6), round(cy + r * math.sin(a), 6))
                if p not in centers:
                    nxt.add(p)
        centers |= nxt
        frontier = nxt
    for cx, cy in sorted(centers):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=_num(thickness, "thickness", 0.0005, 0.2), major_segments=128, minor_segments=8, location=(cx, cy, 0))
        c = _active()
        _assign(c, mat)
        c.parent = root
    bpy.ops.mesh.primitive_torus_add(major_radius=r * (n + 1), minor_radius=thickness * 1.5, major_segments=192, minor_segments=8, location=(0, 0, 0))
    outer = _active()
    _assign(outer, mat)
    outer.parent = root
    if facing == "camera":
        root.rotation_euler = (math.radians(90), 0, 0)
    elif facing != "up":
        raise SceneError("facing is 'camera' or 'up'")
    if spin:
        _drive(root, "rotation_euler", 1 if facing == "camera" else 2, f"frame*{_num(spin, 'spin', -0.2, 0.2):.5f}")
    return root


def motes(center=(0, 0, 1), count=120, radius=1.0, tint="gold", strength=22.0):
    """Tiny glowing motes on slow tilted orbits around `center`."""
    c = _vec(center, "center")
    n = int(_num(count, "count", 1, 600))
    r = _num(radius, "radius", 0.05, 8)
    mat = emissive(tint, _num(strength, "strength", 0, 200))
    pivots = []
    groups = 7
    for k in range(groups):
        bpy.ops.object.empty_add(type="PLAIN_AXES", location=c)
        pivot = _active()
        pivot.rotation_euler = (math.radians(_rng.uniform(-35, 35)), math.radians(_rng.uniform(-35, 35)), 0)
        _drive(pivot, "rotation_euler", 2, f"frame*{_rng.uniform(0.006, 0.02) * _rng.choice((-1, 1)):.4f} + {k}")
        pivots.append(pivot)
    for i in range(n):
        a = _rng.uniform(0, 2 * math.pi)
        d = _rng.uniform(0.45, 1.05) * r
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=_rng.uniform(0.004, 0.011), location=(0, 0, 0))
        m = _active()
        _assign(m, mat)
        m.parent = pivots[i % groups]
        m.location = (d * math.cos(a), d * math.sin(a), _rng.uniform(-0.18, 0.18) * r)
    return pivots[0]


# ---- words -------------------------------------------------------------------------

def _load_font():
    global _font
    if _font is None and _font_path:
        try:
            _font = bpy.data.fonts.load(_font_path, check_existing=True)
        except RuntimeError:
            _font = False
    return _font or None


def text(value, location=(0, 0, 1), size=0.3, material=None, extrude=0.02, bevel=0.004, facing="camera", align="CENTER"):
    """3D words: a spec value the Studio linted."""
    value = str(value)
    if not value or len(value) > 60 or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise SceneError("words are 1 to 60 printable characters")
    curve = bpy.data.curves.new("words", type="FONT")
    curve.body = value
    f = _load_font()
    if f:
        curve.font = f
    curve.size = _num(size, "size", 0.01, 5)
    curve.extrude = _num(extrude, "extrude", 0, 1)
    curve.bevel_depth = _num(bevel, "bevel", 0, 0.2)
    if align not in ("LEFT", "CENTER", "RIGHT"):
        raise SceneError("align is LEFT, CENTER or RIGHT")
    curve.align_x = align
    curve.align_y = "CENTER"
    obj = _link(bpy.data.objects.new("words", curve))
    obj.location = _vec(location, "location")
    if facing == "camera":
        obj.rotation_euler = (math.radians(90), 0, 0)
    elif facing != "up":
        raise SceneError("facing is 'camera' or 'up'")
    return _assign(obj, material if material is not None else gold(0.2))


def counter(value="11,111", location=(0, 0, 1.2), size=0.45, tint="gold", strength=6.0, start=0, hold=0.35):
    """A glowing number that counts up from `start` to `value` and holds for the last `hold` of the clip.
    `value` is digits and commas only ("11,111"): a counter never shows a price."""
    value = str(value)
    digits = value.replace(",", "")
    if not digits.isdigit() or not all(c.isdigit() or c == "," for c in value) or len(digits) > 9:
        raise SceneError("a counter's value is digits and commas only, like 11,111")
    final = int(digits)
    first = int(_num(start, "start", 0, final))
    h = _num(hold, "hold", 0, 0.9)
    grouped = "," in value
    obj = text(value, location, size, emissive(tint, _num(strength, "strength", 0, 100)), 0.015, 0.002)
    curve = obj.data
    run = max(1, int(FRAMES * (1 - h)))

    def show(frame):
        t = min(1.0, max(0.0, (frame - 1) / run))
        eased = 1 - (1 - t) ** 3
        n = round(first + (final - first) * eased)
        curve.body = f"{n:,}" if grouped else str(n)

    _tickers.append(show)
    return obj


# ---- products ----------------------------------------------------------------------

def pedestal(location=(0, 0, 0), radius=0.45, height=0.75, material=None, drape="ivory"):
    """A round plinth with a velvet drape on top, lit for a product hero shot. Returns the top's center."""
    loc = _vec(location, "location")
    h = _num(height, "height", 0.05, 3)
    r = _num(radius, "radius", 0.05, 3)
    cylinder((loc[0], loc[1], loc[2] + h / 2), r, h, material if material is not None else marble("ivory"))
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r * 1.08, depth=0.03, location=(loc[0], loc[1], loc[2] + h + 0.015))
    top = _active()
    _smooth(top)
    _assign(top, velvet(drape, 0.85))
    light("SPOT", (loc[0] + 0.6, loc[1] - 1.2, loc[2] + h + 2.2), 260, "warm", 0.3, (35, 0, 25))
    return (loc[0], loc[1], loc[2] + h + 0.03)


def product(kind="jar", label="", location=(0, 0, 0.78), height=0.32, body="glass", fill="ivory", lid="gold", label_tint="ink"):
    """A fictional product: a jar, bottle or box, with its label as 3D words on the front.
    The label must be a string literal in the body; never a real brand."""
    loc = _vec(location, "location")
    h = _num(height, "height", 0.05, 2)
    kind = str(kind)
    before = {o.name for o in bpy.data.objects}
    made = lambda: [o for o in bpy.data.objects if o.name not in before]  # noqa: E731
    if kind == "jar":
        w = h * 0.55
        shell = cylinder((loc[0], loc[1], loc[2] + h * 0.42), w, h * 0.84, glass(body if body != "glass" else "white") if body == "glass" else matte(body, 0.3))
        cylinder((loc[0], loc[1], loc[2] + h * 0.4), w * 0.93, h * 0.76, matte(fill, 0.45))
        cylinder((loc[0], loc[1], loc[2] + h * 0.9), w * 1.03, h * 0.14, gold(0.22, lid) if lid == "gold" else matte(lid, 0.3))
        front = loc[1] - w * 1.04
    elif kind == "bottle":
        w = h * 0.22
        shell = cylinder((loc[0], loc[1], loc[2] + h * 0.36), w, h * 0.72, glass("white") if body == "glass" else matte(body, 0.3))
        cylinder((loc[0], loc[1], loc[2] + h * 0.8), w * 0.38, h * 0.18, glass("white") if body == "glass" else matte(body, 0.3))
        cylinder((loc[0], loc[1], loc[2] + h * 0.94), w * 0.42, h * 0.1, gold(0.22, lid) if lid == "gold" else matte(lid, 0.3))
        front = loc[1] - w * 1.05
    elif kind == "box":
        w = h * 0.7
        shell = cube((loc[0], loc[1], loc[2] + h / 2), 1.0, matte(body if body != "glass" else "ivory", 0.4), scale=(w, w * 0.6, h), bevel=0.01)
        front = loc[1] - w * 0.31
    else:
        raise SceneError("a product is a jar, bottle or box")
    if label:
        words = text(str(label), (loc[0], front, loc[2] + h * 0.45), h * 0.11, matte(label_tint, 0.4), 0.002, 0.0005)
        words.data.space_line = 0.9
    made_since = made()
    # Every part under one empty at the product's base, so a motion moves the whole product.
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=loc)
    root = _active()
    root.name = f"product {kind}"
    bpy.context.view_layer.update()
    inverse = root.matrix_world.inverted()
    for o in made_since:
        if o.parent is None and o.type != "LIGHT":
            o.parent = root
            o.matrix_parent_inverse = inverse
    return root


# ---- motion -------------------------------------------------------------------------

def spin(obj, speed=0.01, axis="Z"):
    """Turns an object `speed` radians a frame about X, Y or Z."""
    i = {"X": 0, "Y": 1, "Z": 2}.get(str(axis).upper())
    if i is None:
        raise SceneError("axis is X, Y or Z")
    base = obj.rotation_euler[i]
    _drive(obj, "rotation_euler", i, f"{base:.5f} + frame*{_num(speed, 'speed', -0.5, 0.5):.5f}")
    return obj


def bob(obj, amount=0.03, period=4.0):
    """A slow float up and down: `amount` m every `period` s."""
    z = obj.location[2]
    w = 2 * math.pi / (_num(period, "period", 0.2, 60) * FPS)
    _drive(obj, "location", 2, f"{z:.5f} + {_num(amount, 'amount', 0, 2):.5f}*sin(frame*{w:.6f})")
    return obj


def breathe(obj, amount=0.06, period=3.0):
    """A slow swell in size."""
    s = tuple(obj.scale)
    w = 2 * math.pi / (_num(period, "period", 0.2, 60) * FPS)
    a = _num(amount, "amount", 0, 0.5)
    for ax in range(3):
        _drive(obj, "scale", ax, f"{s[ax]:.5f}*(1 + {a:.5f}*sin(frame*{w:.6f}))")
    return obj

