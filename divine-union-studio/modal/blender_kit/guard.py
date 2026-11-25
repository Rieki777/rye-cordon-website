"""The Blender station's scene check, in Python's own parser (stations/19-blender).

The Studio checks a scene body in TypeScript before it pays for anything
(stations/19-blender/validate.ts). This is the same rule set, run again in
the container on Python's real AST before Blender starts, and once more by
the runner inside Blender. Whatever the TypeScript tokenizer might misread,
Python's parser does not.

A scene body is a short list of statements that call the scene kit (kit.py).
It may import only bpy, math, mathutils and kit, never under another name.
It may not name a file, a path, a driver, a handler, a script, the render
settings or the preferences, and may reach bpy only down a short allowlist.

Pure Python: no bpy, so it runs anywhere (the web endpoint, the GPU function,
Blender, a laptop).
"""
import ast
import re

# Every name the kit exports, constants first. stations/19-blender/kit-api.ts
# holds the same list (a unit test compares the two).
KIT_API = (
    "FRAMES", "SECONDS", "FPS", "WIDTH", "HEIGHT",
    "color", "velvet", "gold", "glass", "emissive", "matte", "marble",
    "room", "candles", "light", "three_point", "camera_push",
    "cube", "sphere", "cylinder", "torus", "plane", "place",
    "glow", "halo", "ring", "flower_of_life", "motes",
    "text", "counter", "pedestal", "product",
    "spin", "bob", "breathe",
)

MODULES = ("bpy", "math", "mathutils", "kit")
MATHUTILS_NAMES = ("Vector", "Euler", "Matrix", "Color", "Quaternion", "noise")

DENIED_NAMES = frozenset("""
os sys subprocess socket open exec eval compile __import__ importlib builtins __builtins__
getattr setattr delattr hasattr globals locals vars dir input breakpoint help exit quit
memoryview type object super classmethod staticmethod property
pathlib shutil ctypes pickle marshal threading multiprocessing signal http urllib requests
asyncio io tempfile code codeop inspect gc weakref operator runpy imp platform select ssl
ftplib smtplib webbrowser zipfile tarfile glob fnmatch site sysconfig
filepath filepath_raw filename directory dirpath path paths as_module execfile
handlers driver drivers driver_add driver_remove expression driver_namespace
texts libraries images fonts sounds movieclips cache_files
load save save_as save_render pack unpack reload write
preferences utils app script scripts addon addons addon_utils operator keymaps
window_manager windows wm screen screens area areas
render cycles eevee frame_start frame_end frame_step resolution_x resolution_y resolution_percentage fps
format format_map bytecode sequence_editor sequences strips timers persistent register unregister
use_scripts_auto_execute use_autopack bl_rna rna_type
""".split())

# Denied words that are only dangerous as a bare name (the builtin). As an attribute or a keyword
# argument they are ordinary bpy words: bpy.ops.object.light_add(type="AREA"), obj.type.
BARE_ONLY = frozenset("type object property super classmethod staticmethod memoryview help input exit quit dir".split())

BPY_CHAINS = (
    re.compile(r"^bpy\.data\.(materials|objects|meshes|lights|cameras|curves|collections|worlds)(\..+)?$"),
    re.compile(r"^bpy\.context\.(scene|view_layer|active_object|object|collection)(\..+)?$"),
    re.compile(r"^bpy\.ops\.mesh\.primitive_[a-z_]+_add$"),
    re.compile(r"^bpy\.ops\.curve\.primitive_[a-z_]+_add$"),
    re.compile(r"^bpy\.ops\.object\.(light_add|empty_add|camera_add|text_add|shade_smooth|shade_flat|transform_apply|modifier_add|select_all|origin_set|convert|join|duplicate)$"),
    re.compile(r"^bpy\.ops\.transform\.(translate|rotate|resize)$"),
)

MAX_CHARS = 6000
MAX_LINES = 200
MAX_NUMBER = 100000
MAX_POWER = 10
MAX_STRING = 200

DENIED_NODES = (
    ast.While, ast.With, ast.AsyncWith, ast.AsyncFor, ast.AsyncFunctionDef, ast.ClassDef,
    ast.Try, ast.Raise, ast.Global, ast.Nonlocal, ast.Yield, ast.YieldFrom, ast.Await,
    ast.JoinedStr, ast.FormattedValue,
)
if hasattr(ast, "TryStar"):
    DENIED_NODES = DENIED_NODES + (ast.TryStar,)
if hasattr(ast, "Match"):
    DENIED_NODES = DENIED_NODES + (ast.Match,)

NODE_WORDS = {
    ast.While: "while", ast.With: "with", ast.AsyncWith: "async", ast.AsyncFor: "async",
    ast.AsyncFunctionDef: "async", ast.ClassDef: "class", ast.Try: "try", ast.Raise: "raise",
    ast.Global: "global", ast.Nonlocal: "nonlocal", ast.Yield: "yield", ast.YieldFrom: "yield",
    ast.Await: "await", ast.JoinedStr: "f-string", ast.FormattedValue: "f-string",
}


class SceneRefused(ValueError):
    """The body breaks a rule. The message names every rule it broke."""


def _name_problem(name, bare=True):
    if not name.isascii():
        return f"'{name}': names are ASCII"
    if name in DENIED_NAMES and (bare or name not in BARE_ONLY):
        return f"'{name}' isn't allowed"
    if "__" in name:
        return f"'{name}': no dunder names"
    if name.startswith("_") and name != "_":
        return f"'{name}': no names starting with _"
    return None


def _chain(node):
    """The dotted name an Attribute chain spells from its base Name ("bpy.data.materials"), or None."""
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
        return ".".join(reversed(parts))
    return None


def _chain_problem(chain):
    base, _, rest = chain.partition(".")
    if base == "bpy":
        return None if any(p.match(chain) for p in BPY_CHAINS) else f"'{chain}' isn't on the bpy allowlist"
    first = rest.split(".")[0]
    if base == "kit":
        return None if first in KIT_API else f"'kit.{first}' isn't a kit function"
    if base == "mathutils":
        return None if first in MATHUTILS_NAMES else f"'mathutils.{first}' isn't allowed"
    if base == "math":
        return None if first and not first.startswith("_") else f"'math.{first}' isn't allowed"
    return None


def problems(body):
    """Every rule the body breaks, in order; empty when it passes."""
    out = []
    if not body.strip():
        out.append("the body is empty")
    if len(body) > MAX_CHARS:
        out.append(f"the body is {len(body)} characters, over {MAX_CHARS}")
    if body.count("\n") + 1 > MAX_LINES:
        out.append(f"the body is over {MAX_LINES} lines")
    try:
        tree = ast.parse(body, mode="exec")
    except SyntaxError as err:
        return out + [f"it doesn't parse: {err.msg} (line {err.lineno})"]
    for node in ast.walk(tree):
        for child in ast.iter_child_nodes(node):
            child._studio_parent = node
    for node in ast.walk(tree):
        if isinstance(node, DENIED_NODES):
            out.append(f"no {NODE_WORDS.get(type(node), type(node).__name__)}")
            continue
        if isinstance(node, ast.Import):
            for a in node.names:
                if a.name not in MODULES:
                    out.append(f"import {a.name} isn't allowed")
                if a.asname:
                    out.append(f"import {a.name} as {a.asname}: no aliases")
            continue
        if isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            if node.level or mod not in ("math", "mathutils", "kit"):
                out.append(f"from {mod or '.'} import isn't allowed")
                continue
            for a in node.names:
                if a.name == "*":
                    out.append(f"from {mod} import *: name what you use")
                elif a.asname:
                    out.append(f"from {mod} import {a.name} as {a.asname}: no aliases")
                elif mod == "kit" and a.name not in KIT_API:
                    out.append(f"'{a.name}' isn't a kit function")
                elif mod == "mathutils" and a.name not in MATHUTILS_NAMES:
                    out.append(f"'mathutils.{a.name}' isn't allowed")
                elif mod == "math" and a.name.startswith("_"):
                    out.append(f"'math.{a.name}' isn't allowed")
            continue
        if isinstance(node, (ast.FunctionDef, ast.Lambda)):
            if isinstance(node, ast.FunctionDef):
                if node.decorator_list:
                    out.append("no decorators")
                p = _name_problem(node.name)
                if p:
                    out.append(p)
            for arg in ast.walk(node.args):
                if isinstance(arg, ast.arg):
                    p = _name_problem(arg.arg)
                    if p:
                        out.append(p)
        if isinstance(node, ast.keyword) and node.arg:
            p = _name_problem(node.arg, bare=False)
            if p:
                out.append(p)
        if isinstance(node, ast.Name):
            p = _name_problem(node.id)
            if p:
                out.append(p)
            elif node.id in MODULES:
                parent = getattr(node, "_studio_parent", None)
                if not (isinstance(parent, ast.Attribute) and parent.value is node):
                    out.append(f"'{node.id}' must be used as {node.id}.<name>, not passed around")
                else:
                    top = parent
                    while isinstance(getattr(top, "_studio_parent", None), ast.Attribute) and top._studio_parent.value is top:
                        top = top._studio_parent
                    p = _chain_problem(_chain(top))
                    if p:
                        out.append(p)
        if isinstance(node, ast.Attribute):
            p = _name_problem(node.attr, bare=False)
            if p:
                out.append(p)
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Pow):
            exp = node.right
            if isinstance(exp, ast.UnaryOp) and isinstance(exp.op, (ast.USub, ast.UAdd)):
                exp = exp.operand
            if not (isinstance(exp, ast.Constant) and isinstance(exp.value, (int, float)) and abs(exp.value) <= MAX_POWER):
                out.append(f"** takes a number up to {MAX_POWER} on its right")
        if isinstance(node, ast.Constant):
            v = node.value
            if isinstance(v, bytes):
                out.append("no bytes")
            elif isinstance(v, bool) or v is None:
                pass
            elif isinstance(v, (int, float)) and abs(v) > MAX_NUMBER:
                out.append(f"the number {v} is over {MAX_NUMBER}")
            elif isinstance(v, complex):
                out.append("no complex numbers")
            elif isinstance(v, str):
                if len(v) > MAX_STRING:
                    out.append(f"a string is over {MAX_STRING} characters")
                if "NodeScript" in v:
                    out.append("no script nodes")
    seen = set()
    return [p for p in out if not (p in seen or seen.add(p))]


def check(body):
    """Raises SceneRefused naming every rule the body breaks."""
    found = problems(body)
    if found:
        raise SceneRefused("scene refused: " + "; ".join(found[:8]))


def strings(body):
    """Every string literal in the body: the only words the kit may draw."""
    return sorted({n.value for n in ast.walk(ast.parse(body)) if isinstance(n, ast.Constant) and isinstance(n.value, str)})


if __name__ == "__main__":
    # A list of bodies as JSON on stdin; each one's problems as JSON on stdout (tests/integration/blender-guard.test.ts).
    import json
    import sys

    bodies = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    print(json.dumps([problems(b) for b in bodies]))
