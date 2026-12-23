/** Upload limits, shared by the file picker and the server so they can't disagree. */
export const IMPORT_EXTENSIONS = [".txt", ".md", ".docx"] as const;
// Vercel rejects request bodies over 4.5 MB before our code runs, so stay well under it.
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const IMPORT_HINT = "Word (.docx), Markdown (.md) or plain text (.txt), up to 2 MB";
