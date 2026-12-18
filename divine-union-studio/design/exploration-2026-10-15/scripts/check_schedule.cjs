// Runs the overlay engine's scheduler on a clip's variables and checks the motion rules in code:
// entrance durations from {0.35, 0.7, 1.4}, exits at 60 %, one thing moving at a time, nothing still moving at
// the end, captions starting at most 2 frames before their first word, punch captions never early.
// usage: node check_schedule.cjs <engine.js> <check_input.json>
const fs = require('fs');
const DU = require(require('path').resolve(process.argv[2]));
const inp = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const S = DU.schedule(inp.vars, inp.fps, inp.duration);
const bad = DU.check(S);
const fmt = (x) => x.toFixed(3).padStart(7);
console.log('schedule (clip seconds):');
S.motions.slice().sort((a, b) => a.t - b.t).forEach((m) => {
  console.log(`  ${fmt(m.t)} -> ${fmt(m.t + m.d)}  ${m.kind.padEnd(7)} ${m.id}` + (m.from !== undefined ? `  ${m.from} -> ${m.to}` : ''));
});
console.log('captions:');
S.captions.forEach((p) => console.log(`  ${p.id}: in ${p.tin.toFixed(3)} (first word ${p.s.toFixed(3)}, lead ${((p.s - p.tin) * inp.fps).toFixed(2)} fr) out ${p.tout.toFixed(3)}${p.punch ? '  PUNCH' : ''}  "${p.text}"`));
S.notes.forEach((n) => console.log('note: ' + n));
if (bad.length) { console.log('RULE VIOLATIONS:'); bad.forEach((b) => console.log('  ' + b)); process.exitCode = 0; }
else console.log('rules: OK (durations, exits, one-at-a-time, caption lead, punch timing)');
