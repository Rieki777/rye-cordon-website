"""Generic build step: template + clip JSON -> a renderable HyperFrames project. Nothing here is per clip.

  python -I build.py <clip.json> <out_project_dir>

clip.json = {"template": "A-ministry" | "B-retreat", "duration": 12.0, "fps": 30, "variables": {...}}

What it does, and why each step exists:
  * copies the direction's index.html + fonts and the shared engine.js + GSAP into the project
    (everything local: no CDN script, no remote font, nothing for the compiler to download);
  * stamps the root data-duration / data-fps, because HyperFrames reads those at compile time and they
    cannot be variables (docs: "What can't be a variable");
  * writes vars.json for `--variables-file`, JSON-encoding list/object values (cap_words) so every key
    matches its declared type and `--strict-variables` can be on;
  * runs the engine's own schedule + rule check in Node (same code the page runs) and prints it.
"""
import json, re, shutil, subprocess, sys, pathlib

HERE = pathlib.Path(__file__).resolve().parent
DESIGN = HERE.parent
clip_path, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
clip = json.loads(clip_path.read_text(encoding='utf-8'))
tpl = DESIGN / 'templates' / clip['template']
shared = DESIGN / 'templates' / 'shared'

if out.exists():
    shutil.rmtree(out)
(out / 'vendor').mkdir(parents=True)
shutil.copytree(tpl / 'fonts', out / 'fonts')
shutil.copy(shared / 'gsap.min.js', out / 'vendor' / 'gsap.min.js')
shutil.copy(shared / 'engine.js', out / 'vendor' / 'engine.js')

html = (tpl / 'index.html').read_text(encoding='utf-8')
dur, fps = float(clip['duration']), int(clip['fps'])
html, n1 = re.subn(r'(data-composition-id="main"[^>]*?data-duration=")[^"]*(")', r'\g<1>%g\2' % dur, html)
html, n2 = re.subn(r'(data-composition-id="main"[^>]*?data-fps=")[^"]*(")', r'\g<1>%d\2' % fps, html)
assert n1 == 1 and n2 == 1, 'root data-duration / data-fps not found'
(out / 'index.html').write_text(html, encoding='utf-8')

# declared ids, so a typo in the clip JSON fails here as well as under --strict-variables
decl = json.loads(re.search(r"data-composition-variables='(\[.*?\])'", html, re.S).group(1))
declared = {d['id'] for d in decl}
variables = {}
for k, v in clip['variables'].items():
    if k not in declared:
        sys.exit(f'variable {k!r} is not declared by {clip["template"]}')
    variables[k] = json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
(out / 'vars.json').write_text(json.dumps(variables, ensure_ascii=False, indent=1), encoding='utf-8')

# rule check with the page's own scheduling code
defaults = {d['id']: d.get('default') for d in decl}
merged = dict(defaults, **variables)
(out / 'check_input.json').write_text(json.dumps({'vars': merged, 'fps': fps, 'duration': dur}), encoding='utf-8')
res = subprocess.run(['node', str(HERE / 'check_schedule.cjs'), str(out / 'vendor' / 'engine.js'), str(out / 'check_input.json')],
                     capture_output=True, text=True)
print(res.stdout.strip())
if res.returncode:
    print(res.stderr.strip())
print(f'built {out} ({clip["template"]}, {dur:g} s @ {fps} fps, {len(variables)} variables)')
