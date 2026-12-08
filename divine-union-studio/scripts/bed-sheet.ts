// pnpm beds:sheet: writes docs/lanes/<lane>/bed-sheet.md for every lane whose
// brand.json has a sound.sheet (shared/bed-sheet.ts). No database, no calls.
import { writeFile } from "node:fs/promises";
import { REPO_DOCS_DIR } from "../shared/config.ts";
import { bedSheetPages } from "../shared/bed-sheet.ts";

for (const page of await bedSheetPages(REPO_DOCS_DIR)) {
  await writeFile(page.file, page.text, "utf8");
  console.log(`Wrote ${page.file}`);
}
