import type { JSONContent } from "@tiptap/core";
import { generateJSON } from "@tiptap/html/server";
import mammoth from "mammoth";
import { marked } from "marked";
import { documentExtensions, parseContent } from "./content";
import { AppError, badRequest } from "./errors";
import { IMPORT_EXTENSIONS, IMPORT_HINT, MAX_IMPORT_BYTES } from "./import-rules";

export type ImportResult = { title: string; content: JSONContent; warnings: string[] };

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Blank lines separate paragraphs. Single line breaks are kept as line breaks. */
function textToHtml(source: string): string {
  return source
    .split(/\n[^\S\n]*\n/)
    .filter((block) => block.trim() !== "")
    .map((block) => `<p>${escapeHtml(block.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function decodeText(bytes: Buffer): string {
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (decoded.includes("\0")) throw new Error("binary data");
    return decoded.replace(/\r\n?/g, "\n");
  } catch {
    throw badRequest("This file isn't readable as text. Save it as UTF-8 and try again.");
  }
}

async function docxToHtml(bytes: Buffer): Promise<string> {
  try {
    // Mammoth ignores underline unless told otherwise, because it can look like a link.
    const result = await mammoth.convertToHtml({ buffer: bytes }, { styleMap: ["u => u"] });
    return result.value;
  } catch {
    throw badRequest("This Word file couldn't be read. It may be damaged or password-protected.");
  }
}

/** Names the things the editor can't represent, so nothing disappears silently. */
function describeLosses(html: string): string[] {
  const warnings: string[] = [];
  if (/<img\b/i.test(html)) warnings.push("Images were left out.");
  if (/<table\b/i.test(html)) warnings.push("Tables were converted to plain text.");
  return warnings;
}

/**
 * Turns an uploaded file into editor content. Every format goes through HTML and
 * is then parsed against the editor schema, which drops scripts, inline handlers
 * and anything else the editor doesn't know about.
 */
export async function importFile(file: { name: string; bytes: Buffer }): Promise<ImportResult> {
  const dot = file.name.lastIndexOf(".");
  const extension = dot === -1 ? "" : file.name.slice(dot).toLowerCase();

  if (!IMPORT_EXTENSIONS.some((supported) => supported === extension)) {
    throw new AppError(
      415,
      "unsupported_type",
      `This file type isn't supported. Use ${IMPORT_HINT}.`,
    );
  }
  if (file.bytes.length > MAX_IMPORT_BYTES) {
    throw new AppError(413, "too_large", "This file is over the 2 MB limit.");
  }
  if (file.bytes.length === 0) throw badRequest("This file is empty.");

  let html: string;
  if (extension === ".docx") html = await docxToHtml(file.bytes);
  else if (extension === ".md") html = await marked.parse(decodeText(file.bytes));
  else html = textToHtml(decodeText(file.bytes));

  return {
    title: file.name.slice(0, dot).trim().slice(0, 200),
    content: parseContent(generateJSON(html || "<p></p>", documentExtensions)),
    warnings: describeLosses(html),
  };
}
