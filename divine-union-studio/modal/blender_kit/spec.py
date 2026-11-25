"""The Blender station's scene spec check, in the container (stations/19-blender).

The Studio checks a `scene/1` spec with zod (stations/19-blender/spec.ts)
before it pays for anything. This checks the same JSON against
scene.schema.json, which `pnpm blender:schema` writes from that zod schema,
so both sides accept exactly the same shapes. A spec is data: build.py turns
it into kit calls, and no part of it is ever run as code.

Supports the JSON Schema keywords the zod export uses: type, properties,
required, additionalProperties, const, enum, minimum, maximum, minLength,
maxLength, pattern, items, minItems, maxItems, anyOf, oneOf. Anything else
in the schema is refused, so a new keyword can't be silently ignored.
Pure Python, no bpy.
"""
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
KNOWN = {
    "$schema", "type", "properties", "required", "additionalProperties", "const", "enum",
    "minimum", "maximum", "minLength", "maxLength", "pattern", "items", "minItems", "maxItems", "anyOf", "oneOf",
}

with open(os.path.join(HERE, "scene.schema.json"), encoding="utf-8") as fh:
    SCHEMA = json.load(fh)


class SpecRefused(ValueError):
    """The spec isn't a scene/1. The message names what's wrong."""


def _units(s):
    # JavaScript counts a string's length in UTF-16 code units; so does this, so the limits agree.
    return len(s.encode("utf-16-le")) // 2


def _pattern_ok(pattern, s):
    # The patterns are all ^...$; Python's $ also matches before a final newline, so match the whole string instead.
    if pattern.startswith("^") and pattern.endswith("$"):
        return re.fullmatch(pattern[1:-1], s) is not None
    return re.search(pattern, s) is not None


def _type_ok(t, v):
    if t == "object":
        return isinstance(v, dict)
    if t == "array":
        return isinstance(v, list)
    if t == "string":
        return isinstance(v, str)
    if t == "null":
        return v is None
    if t == "boolean":
        return isinstance(v, bool)
    if t == "number":
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    if t == "integer":
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and float(v).is_integer()
    raise SpecRefused(f"the schema names an unknown type {t}")


def errors(v, schema=None, path="$"):
    """Every way v breaks the schema, each with its path; empty when it passes."""
    schema = SCHEMA if schema is None else schema
    unknown = set(schema) - KNOWN
    if unknown:
        raise SpecRefused(f"the schema uses keywords this check doesn't know: {sorted(unknown)}")
    for key in ("anyOf", "oneOf"):
        if key in schema:
            passing = [s for s in schema[key] if not errors(v, s, path)]
            if key == "anyOf" and not passing:
                return [f"{path}: matches none of its shapes"]
            if key == "oneOf" and len(passing) != 1:
                return [f"{path}: matches {len(passing)} of its shapes, not one"]
    out = []
    if "type" in schema and not _type_ok(schema["type"], v):
        return [f"{path}: not a {schema['type']}"]
    if "const" in schema and v != schema["const"]:
        out.append(f"{path}: must be {schema['const']!r}")
    if "enum" in schema and v not in schema["enum"]:
        out.append(f"{path}: must be one of {schema['enum']}")
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        if "minimum" in schema and v < schema["minimum"]:
            out.append(f"{path}: under {schema['minimum']}")
        if "maximum" in schema and v > schema["maximum"]:
            out.append(f"{path}: over {schema['maximum']}")
    if isinstance(v, str):
        if "minLength" in schema and _units(v) < schema["minLength"]:
            out.append(f"{path}: shorter than {schema['minLength']}")
        if "maxLength" in schema and _units(v) > schema["maxLength"]:
            out.append(f"{path}: longer than {schema['maxLength']}")
        if "pattern" in schema and not _pattern_ok(schema["pattern"], v):
            out.append(f"{path}: doesn't match its pattern")
    if isinstance(v, list):
        if "minItems" in schema and len(v) < schema["minItems"]:
            out.append(f"{path}: fewer than {schema['minItems']} items")
        if "maxItems" in schema and len(v) > schema["maxItems"]:
            out.append(f"{path}: more than {schema['maxItems']} items")
        if "items" in schema:
            for i, item in enumerate(v):
                out += errors(item, schema["items"], f"{path}[{i}]")
    if isinstance(v, dict):
        props = schema.get("properties", {})
        for key in schema.get("required", []):
            if key not in v:
                out.append(f"{path}: needs {key}")
        if schema.get("additionalProperties") is False:
            for key in v:
                if key not in props:
                    out.append(f"{path}: has no {key}")
        for key, sub in props.items():
            if key in v:
                out += errors(v[key], sub, f"{path}.{key}")
    return out


# The most Blender objects a spec may make (stations/19-blender/spec.ts MAX_OBJECTS; kit.py refuses over 3,000).
MAX_OBJECTS = 2000
LIGHTING_OBJECTS = {"three_point": 3, "candlelit": 3, "hero_spot": 2, "dim": 2}


def object_count(spec):
    """How many Blender objects the kit makes for a checked spec: the same count as spec.ts objectCount."""
    n = 0
    room = spec["room"]
    if room:
        n += 3 if room["rug"] else 2
    if spec["candles"]:
        n += 3 * spec["candles"]["count"]
    n += 2 + LIGHTING_OBJECTS[spec["lighting"]]
    for e in spec["elements"]:
        k = e["kind"]
        if k in ("glow", "halo"):
            n += 2
        elif k == "flower_of_life":
            n += 3 * e["rings"] * (e["rings"] + 1) + 1 + 2
        elif k == "motes":
            n += 7 + e["count"]
        elif k == "pedestal":
            n += 3
        elif k == "product":
            n += 3 if e["product"] == "box" else 5
        else:
            n += 1
    return int(n)


def spec_errors(spec):
    """The schema's errors, then the object budget: empty when the spec may be built."""
    found = errors(spec)
    if found:
        return found
    n = object_count(spec)
    return [f"$: makes {n} objects, over {MAX_OBJECTS}"] if n > MAX_OBJECTS else []


def check(spec):
    """Raises SpecRefused naming what's wrong with the spec."""
    found = spec_errors(spec)
    if found:
        raise SpecRefused("spec refused: " + "; ".join(found[:8]))


if __name__ == "__main__":
    # A list of specs as JSON on stdin; each one's errors and object count as JSON on stdout (tests/integration/blender-spec.test.ts).
    import sys

    specs = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    out = []
    for s in specs:
        found = spec_errors(s)
        out.append({"errors": found, "objects": object_count(s) if not errors(s) else None})
    print(json.dumps(out))
