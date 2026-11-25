// The scene kit's surface, as the validator knows it (stations/19-blender).
// modal/blender_kit/guard.py holds the same lists for Python's own check in
// the container; tests/unit/blender-validate.test.ts reads guard.py and fails
// if the two drift apart.

/** Every name the kit exports (modal/blender_kit/kit.py), constants first. */
export const KIT_API = [
  "FRAMES", "SECONDS", "FPS", "WIDTH", "HEIGHT",
  "color", "velvet", "gold", "glass", "emissive", "matte", "marble",
  "room", "candles", "light", "three_point", "camera_push",
  "cube", "sphere", "cylinder", "torus", "plane", "place",
  "glow", "halo", "ring", "flower_of_life", "motes",
  "text", "counter", "pedestal", "product",
  "spin", "bob", "breathe",
] as const;

/** The only modules a body may import, and never under another name. */
export const MODULES = ["bpy", "math", "mathutils", "kit"] as const;
export const MATHUTILS_NAMES = ["Vector", "Euler", "Matrix", "Color", "Quaternion", "noise"] as const;

/**
 * Words a body may never use as a name, an attribute or a keyword argument:
 * the ways out (os, open, exec, getattr...) and every bpy word for files,
 * paths, drivers, handlers, scripts, texts, render settings and preferences.
 */
export const DENIED_NAMES: ReadonlySet<string> = new Set(
  `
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
`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Denied words that are only dangerous as a bare name (the builtin): as an
 * attribute or a keyword argument they are ordinary bpy words
 * (`bpy.ops.object.light_add(type="AREA")`, `obj.type`). The runner's
 * builtins don't hold them anyway.
 */
export const BARE_ONLY: ReadonlySet<string> = new Set(["type", "object", "property", "super", "classmethod", "staticmethod", "memoryview", "help", "input", "exit", "quit", "dir"]);

/** The only ways down bpy, as a dotted chain from bpy itself. */
export const BPY_CHAINS: readonly RegExp[] = [
  /^bpy\.data\.(materials|objects|meshes|lights|cameras|curves|collections|worlds)(\..+)?$/,
  /^bpy\.context\.(scene|view_layer|active_object|object|collection)(\..+)?$/,
  /^bpy\.ops\.mesh\.primitive_[a-z_]+_add$/,
  /^bpy\.ops\.curve\.primitive_[a-z_]+_add$/,
  /^bpy\.ops\.object\.(light_add|empty_add|camera_add|text_add|shade_smooth|shade_flat|transform_apply|modifier_add|select_all|origin_set|convert|join|duplicate)$/,
  /^bpy\.ops\.transform\.(translate|rotate|resize)$/,
];

/** Python statements a body may not use. */
export const DENIED_KEYWORDS: ReadonlySet<string> = new Set(["while", "class", "with", "try", "except", "finally", "raise", "global", "nonlocal", "async", "await", "yield"]);

export const LIMITS = { chars: 6000, lines: 200, number: 100_000, power: 10, string: 200 } as const;
