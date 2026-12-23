import { getSchema, type JSONContent } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { AppError, badRequest } from "./errors";

/**
 * The formatting a document can contain. The editor, the importer and the API
 * all use this list, so content that one accepts can't be rejected by another.
 */
export const documentExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
  }),
];

const schema = getSchema(documentExtensions);

export const EMPTY_DOCUMENT: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

// Below the 4.5 MB that Vercel allows in a request, so any stored document can be saved again.
export const MAX_CONTENT_BYTES = 3_000_000;

export function requireSaveableSize(serialised: string) {
  if (new TextEncoder().encode(serialised).length > MAX_CONTENT_BYTES) {
    throw new AppError(413, "too_large", "This document is too long to save. Split it into parts.");
  }
}

/** Checks untrusted JSON against the editor schema and returns it in normalised form. */
export function parseContent(input: unknown): JSONContent {
  let node: Node;
  try {
    node = Node.fromJSON(schema, input);
    node.check();
  } catch {
    throw badRequest("The document content isn't in a format this editor supports.");
  }
  if (node.type !== schema.topNodeType) {
    throw badRequest("The document content isn't in a format this editor supports.");
  }
  const content = node.toJSON() as JSONContent;
  requireSaveableSize(JSON.stringify(content));
  return content;
}

/** The first line or so of plain text, shown under the title in the document list. */
export function excerptOf(content: JSONContent, maxLength = 140): string {
  const blocks: string[] = [];
  const visit = (node: JSONContent) => {
    if (node.type === "heading") return; // usually repeats the title
    if (node.type === "paragraph" || node.type === "codeBlock") {
      blocks.push((node.content ?? []).map((child) => child.text ?? " ").join(""));
      return;
    }
    node.content?.forEach(visit);
  };
  visit(content);
  const plain = blocks.join(" ").replace(/\s+/g, " ").trim();
  return plain.length > maxLength ? `${plain.slice(0, maxLength).trimEnd()}…` : plain;
}
