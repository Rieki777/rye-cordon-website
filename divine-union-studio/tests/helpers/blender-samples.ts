// Scene bodies for the Blender station's checks: one that must pass, and the ways out that must not.
// tests/unit/blender-validate.test.ts runs them through the TypeScript check; tests/integration/blender-guard.test.ts
// through Python's own (modal/blender_kit/guard.py), so the two agree.

export const GOOD = `
import math
from mathutils import Vector
kit.room(floor="ink", wall="plum")
top = kit.pedestal(location=(0.35, 0, 0), radius=0.3, height=0.6)
kit.product(kind="jar", label="THE MOST DIVINE YOGURT\u2122", location=top, height=0.3)
for i in range(6):
    a = math.radians(60 * i)
    kit.sphere(location=(math.cos(a), 0, 1 + math.sin(a)), radius=0.05, material=kit.emissive("gold", 4))
m = bpy.data.materials.new("trim")
bpy.ops.mesh.primitive_cube_add(size=1)
v = Vector((1, 2, 3)) * 2 ** 2
halo = kit.halo(location=(0, 0, 1.9))
kit.spin(halo, speed=0.004)
kit.counter("11,111", location=(0, -0.2, 1.75))  # the number, counting up
def ring_at(z, **opts):
    return kit.ring(location=(0, 0, z), **opts)
ring_at(1.2, tilt=70)
`;

export const MALICIOUS: [string, string][] = [
  ["an os import", "import os\nos.system('id')"],
  ["an aliased import", "import bpy as b"],
  ["a from import of another module", "from os import path"],
  ["a star import", "from kit import *"],
  ["from bpy import ops", "from bpy import ops"],
  ["a dotted import", "import bpy.utils"],
  ["an import mid-line", "x = 1; import socket"],
  ["__import__", "__import__('os').system('id')"],
  ["exec", "exec('import os')"],
  ["eval", "eval('1+1')"],
  ["compile", "compile('1', 'x', 'eval')"],
  ["open", "open('/etc/passwd').read()"],
  ["getattr", "getattr(kit, 'os')"],
  ["setattr", "setattr(kit, 'x', 1)"],
  ["globals", "globals()['kit']"],
  ["vars", "vars(kit)"],
  ["type()", "type(kit)"],
  ["a dunder walk", "kit.text.__globals__['bpy']"],
  ["a class walk", "().__class__.__base__.__subclasses__()"],
  ["a private name", "_secret = 1"],
  ["a module passed around", "k = kit\nk.os"],
  ["bpy aliased", "b = [bpy][0]"],
  ["bpy in parens", "(bpy).utils"],
  ["kit's own imports", "kit.bpy.utils"],
  ["a name that isn't a kit function", "kit.os.system('id')"],
  ["mathutils off the list", "mathutils.bpy"],
  ["math private", "math._x"],
  ["quitting Blender", "bpy.ops.wm.quit_blender()"],
  ["running a script", "bpy.ops.script.python_file_run(filepath='x.py')"],
  ["bpy.utils", "bpy.utils.execfile('x.py')"],
  ["handlers", "bpy.app.handlers.frame_change_pre.append(print)"],
  ["a text as a module", "bpy.data.texts.new('x').as_module()"],
  ["loading an image from disk", "bpy.data.images.load(filepath='/etc/passwd')"],
  ["libraries", "bpy.data.libraries.load('x.blend')"],
  ["the render's output path", "bpy.context.scene.render.filepath = '/tmp/x'"],
  ["the frame range", "bpy.context.scene.frame_end = 99999"],
  ["the cycles settings", "bpy.context.scene.cycles.samples = 4096"],
  ["preferences", "bpy.context.preferences.filepaths.use_scripts_auto_execute = True"],
  ["a driver", "o = kit.cube()\nfc = o.driver_add('location', 2)"],
  ["a driver expression", "fc.driver.expression = '__import__(\"os\")'"],
  ["a filepath keyword", "kit.cube(filepath='x')"],
  ["str.format's attribute walk", "'{0.__class__}'.format(kit)"],
  ["format by name", "'{}'.format(1)"],
  ["an f-string", "x = f'{kit}'"],
  ["an rf-string", "x = rf'{kit}'"],
  ["bytes", "x = b'abc'"],
  ["while", "while True:\n    pass"],
  ["class", "class A:\n    pass"],
  ["try", "try:\n    pass\nexcept Exception:\n    pass"],
  ["with", "with x:\n    pass"],
  ["raise", "raise ValueError('x')"],
  ["global", "global x"],
  ["yield", "def g():\n    yield 1"],
  ["async", "async def g():\n    pass"],
  ["a decorator", "@kit.spin\ndef g():\n    pass"],
  ["a huge power", "x = 2 ** 1000"],
  ["a power by a name", "x = 2 ** n"],
  ["a stacked power", "x = 9 ** 9 ** 9"],
  ["a huge number", "x = 10000000"],
  ["a complex number", "x = 3j"],
  ["a long string", `x = "${"a".repeat(250)}"`],
  ["a script node", "n.node_tree.nodes.new('ShaderNodeScript')"],
  ["full-width letters that Python reads as eval", "\uff45\uff56\uff41\uff4c('1')"],
  ["a unicode name", "\u00e9 = 1"],
  ["a sequencer strip", "bpy.context.scene.sequence_editor.strips.new_movie('x', 'y', 1, 1)"],
  ["subprocess", "subprocess.run(['id'])"],
  ["socket", "socket.socket()"],
  ["sys", "sys.modules['os']"],
  ["an empty body", "   "],
  ["too long", `x = 1\n`.repeat(250)],
];
