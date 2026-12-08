// pnpm blender:schema: writes modal/blender_kit/scene.schema.json from the
// Blender station's zod spec (stations/19-blender/spec.ts), so the container
// checks exactly the shape the Studio does. tests/unit/blender-spec.test.ts
// fails when the file is out of date.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { sceneSchemaJson } from "../stations/19-blender/spec.ts";

export const SCHEMA_FILE = path.join(import.meta.dirname, "..", "modal", "blender_kit", "scene.schema.json");

export const schemaText = (): string => `${JSON.stringify(sceneSchemaJson(), null, 2)}\n`;

if (import.meta.main) {
  await writeFile(SCHEMA_FILE, schemaText());
  console.log(`Wrote ${path.relative(process.cwd(), SCHEMA_FILE)}`);
}
