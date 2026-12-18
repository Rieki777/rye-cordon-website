"""A checked `scene/1` spec to kit calls (stations/19-blender).

The spec is data the Studio's scene writer returned and both sides checked
(spec.ts with zod, spec.py against scene.schema.json). Nothing in it is run
as code: each element's kind picks a kit function and its fields are that
function's arguments.
"""
import kit


def _material(m):
    t, tint = m["type"], m["tint"]
    if t == "velvet":
        return kit.velvet(tint)
    if t == "gold":
        return kit.gold(m.get("roughness", 0.25), tint)
    if t == "glass":
        return kit.glass(tint, m.get("roughness", 0.02))
    if t == "emissive":
        return kit.emissive(tint, m.get("strength", 8.0))
    if t == "matte":
        return kit.matte(tint, m.get("roughness", 0.6))
    if t == "marble":
        return kit.marble(tint, m.get("roughness", 0.18))
    raise kit.SceneError(f"no material {t}")


def _motion(obj, mo):
    if not mo:
        return
    period = mo.get("period", 4.0)
    if mo["type"] == "spin":
        # amount 0 to 0.5 is up to a turn every 10 s at 24 fps.
        kit.spin(obj, mo["amount"] * 0.05)
    elif mo["type"] == "bob":
        kit.bob(obj, mo["amount"], period)
    elif mo["type"] == "breathe":
        kit.breathe(obj, mo["amount"], period)


def _shape(e):
    s, at, mat, rot = e["shape"], e["at"], _material(e["material"]), e["rotation"]
    size = e["size"]
    if s == "cube":
        return kit.cube(at, size, mat, rot)
    if s == "sphere":
        return kit.sphere(at, size / 2, mat)
    if s == "cylinder":
        return kit.cylinder(at, size / 2, size, mat, rot)
    if s == "torus":
        return kit.torus(at, size / 2, max(0.001, size * 0.05), mat, rot)
    if s == "plane":
        return kit.plane(at, size, mat, rot)
    raise kit.SceneError(f"no shape {s}")


def _element(e):
    k = e["kind"]
    if k == "glow":
        kit.glow(e["at"], e["radius"], e["tint"], e["strength"], e["breathe"])
    elif k == "ring":
        kit.ring(e["at"], e["radius"], e["thickness"], e["tint"], e["strength"], e["tilt"], e["spin"])
    elif k == "halo":
        kit.halo(e["at"], e["radius"], e["tint"], e["strength"])
    elif k == "flower_of_life":
        kit.flower_of_life(e["at"], e["radius"], e["rings"], e["tint"], e["strength"], facing=e["facing"], spin=e["spin"])
    elif k == "motes":
        kit.motes(e["at"], e["count"], e["radius"], e["tint"])
    elif k == "shape":
        _motion(_shape(e), e["motion"])
    elif k == "pedestal":
        kit.pedestal(e["at"], e["radius"], e["height"], kit.marble(e["stone"]), e["drape"])
    elif k == "product":
        _motion(kit.product(e["product"], e["label"], e["at"], e["height"], "glass", e["fill"], e["lid"], e["label_tint"]), e["motion"])
    elif k == "text":
        kit.text(e["text"], e["at"], e["size"], _material(e["material"]), facing=e["facing"])
    elif k == "counter":
        kit.counter(e["value"], e["at"], e["size"], e["tint"], e["strength"], e["start"], e["hold"])
    elif k == "light":
        kit.light(e["light"], e["at"], e["energy"], e["tint"], e["size"], e["rotation"])
    else:
        raise kit.SceneError(f"no element {k}")


def _camera(c):
    tx, ty, tz = c["target"]
    d, h = c["distance"], c["height"]
    start = (tx, ty - d, h)
    move = c["move"]
    if move == "orbit":
        return kit.camera_orbit(c["target"], d, h, 30, c["lens"], c["fstop"])
    near = {"push_in": 0.7, "slow_push": 0.85, "drift": 0.98, "static": 1.0}[move]
    end = (tx, ty - d * near, h - (h - tz) * (1 - near) * 0.5)
    drift = {"push_in": 0.12, "slow_push": 0.08, "drift": 0.2, "static": 0.0}[move]
    return kit.camera_push(start, end, c["target"], c["lens"], c["fstop"], drift)


def _lighting(preset, target):
    tx, ty, tz = target
    if preset == "three_point":
        kit.three_point(target)
    elif preset == "candlelit":
        kit.three_point(target, key=25, rim=30)
    elif preset == "hero_spot":
        kit.light("SPOT", (tx + 0.5, ty - 1.5, tz + 2.4), 300, "warm", 0.3, (35, 0, 18))
        kit.light("AREA", (tx, ty + 2.5, tz + 1.5), 40, "cool", 3.0, (-60, 0, 0))
    elif preset == "dim":
        kit.light("AREA", (tx, ty + 3.0, tz + 1.6), 35, "cool", 3.0, (-60, 0, 0))
        kit.light("AREA", (tx, ty - 1.4, tz + 2.4), 20, "warm", 2.4)
    else:
        raise kit.SceneError(f"no lighting {preset}")


def build(spec):
    """The whole scene, in a fixed order: room, candles, elements, camera, lighting."""
    room = spec["room"]
    if room:
        kit.room(room["floor"], room["wall"], room["rug"])
    candles = spec["candles"]
    if candles:
        kit.candles(candles["count"], candles["radius"], candles["y"])
    for e in spec["elements"]:
        _element(e)
    _camera(spec["camera"])
    _lighting(spec["lighting"], spec["camera"]["target"])
