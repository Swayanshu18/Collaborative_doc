import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Points the app at a new, empty database. Call before the first query in a test file. */
export function useTemporaryDatabase() {
  const directory = mkdtempSync(path.join(tmpdir(), "ajaia-docs-"));
  process.env.TURSO_DATABASE_URL = `file:${path.join(directory, "test.db").replaceAll("\\", "/")}`;
}

/** A one-paragraph document. */
export const docWith = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
