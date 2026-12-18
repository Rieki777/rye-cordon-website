// pnpm look:swap <C|D|E> [--dry-run]: writes the Divine Union look Rye
// picked (docs/lanes/divine-union/launch/looks.json) into brand.json and the
// lane's style.css. The kit stays DRAFT until Rye approves it.
// docs/lanes/divine-union/launch/look-swap.md has the details.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isLookId, LOOK_IDS, swapLook } from "../shared/look-swap.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const id = (args.find((a) => !a.startsWith("--")) ?? "").toUpperCase();
const dryRun = args.includes("--dry-run");
if (!isLookId(id)) {
  console.error(`Usage: pnpm look:swap <${LOOK_IDS.join("|")}> [--dry-run]`);
  process.exit(2);
}
const res = await swapLook(
  {
    projectDir: root,
    laneDir: path.join(root, "docs", "lanes", "divine-union"),
    styleCss: path.join(root, "stations", "14-render", "graphics", "templates", "divine-union", "style.css"),
  },
  id,
  { dryRun },
);
if (!res.ok) {
  console.error(`Look ${res.look} not applied. ${res.reason}`);
  process.exit(1);
}
console.log(`${res.wrote ? "Applied" : "Checked (dry run)"} look ${res.look}, ${res.label}: brand.json v${res.version}, still DRAFT.`);
console.log(`Changed: ${res.changed.join(", ")}.`);
if (res.wrote) console.log("Review the diff, then commit. Set status to approved only on Rye's word.");
