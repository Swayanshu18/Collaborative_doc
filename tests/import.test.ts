import { readFileSync } from "node:fs";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { importFile } from "@/lib/import";
import { MAX_IMPORT_BYTES } from "@/lib/import-rules";
import { MAX_CONTENT_BYTES } from "@/lib/content";

const fromText = (name: string, text: string) => importFile({ name, bytes: Buffer.from(text) });
const fromSample = (name: string) =>
  importFile({ name, bytes: readFileSync(new URL(`../samples/${name}`, import.meta.url)) });

const blockTypes = (content: JSONContent) => content.content?.map((node) => node.type);

/** Marks on each piece of text, for example { bold: ["bold"] }. */
function marksByText(node: JSONContent, found: Record<string, string[]> = {}) {
  if (node.text && node.marks) found[node.text] = node.marks.map((mark) => mark.type);
  node.content?.forEach((child) => marksByText(child, found));
  return found;
}

describe("importing files", () => {
  it("keeps headings, lists and text styles from Word", async () => {
    const { title, content, warnings } = await fromSample("project-brief.docx");
    expect(title).toBe("project-brief");
    expect(blockTypes(content)).toEqual([
      "heading",
      "paragraph",
      "heading",
      "bulletList",
      "heading",
      "orderedList",
    ]);
    expect(marksByText(content)).toEqual({
      bold: ["bold"],
      italic: ["italic"],
      underlined: ["underline"],
    });
    expect(warnings).toEqual([]);
  });

  it("keeps structure from Markdown", async () => {
    const { content } = await fromSample("meeting-notes.md");
    expect(blockTypes(content)).toEqual([
      "heading",
      "paragraph",
      "heading",
      "bulletList",
      "heading",
      "orderedList",
      "blockquote",
      "paragraph",
    ]);
    expect(marksByText(content)).toMatchObject({ Alice: ["bold"], handbook: ["link"] });
  });

  it("keeps paragraphs and line breaks from plain text, without reading it as HTML", async () => {
    const { content } = await fromText("notes.txt", "One\r\nstill one\r\n\r\n<b>Two</b> & more");
    expect(content.content).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "One" },
          { type: "hardBreak" },
          { type: "text", text: "still one" },
        ],
      },
      { type: "paragraph", content: [{ type: "text", text: "<b>Two</b> & more" }] },
    ]);
  });

  it("removes scripts, inline handlers and unsafe links", async () => {
    const { content } = await fromText(
      "bad.md",
      'Hi <script>alert(1)</script><b onclick="alert(2)">there</b>\n\n[click](javascript:alert(3))',
    );
    const stored = JSON.stringify(content);
    expect(stored).toContain("there");
    expect(stored).not.toMatch(/script|onclick|alert\(2\)/i);
  });

  it("says what was lost when a file has images or tables", async () => {
    const { warnings } = await fromText(
      "rich.md",
      "![chart](https://example.com/a.png)\n\n| a | b |\n|---|---|\n| 1 | 2 |",
    );
    expect(warnings).toHaveLength(2);
  });

  it("refuses a file that would become too long to save after editing", async () => {
    // Quotation marks take twice the space once stored as JSON.
    const text = '"'.repeat(MAX_CONTENT_BYTES / 2);
    expect(text.length).toBeLessThan(MAX_IMPORT_BYTES);
    await expect(fromText("long.txt", text)).rejects.toMatchObject({ status: 413 });
  });

  it.each([
    ["an unsupported type", "deck.pdf", Buffer.from("x"), 415],
    ["a file with no extension", "notes", Buffer.from("x"), 415],
    ["an empty file", "empty.txt", Buffer.alloc(0), 400],
    ["binary data named .txt", "image.txt", Buffer.from([0xff, 0xd8, 0xff, 0x00]), 400],
    ["a damaged Word file", "broken.docx", Buffer.from("not a zip"), 400],
    ["a file over the limit", "big.txt", Buffer.alloc(MAX_IMPORT_BYTES + 1, "a"), 413],
  ])("rejects %s", async (_case, name, bytes, status) => {
    await expect(importFile({ name, bytes })).rejects.toMatchObject({ status });
  });
});
