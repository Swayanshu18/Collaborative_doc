import type { JSONContent } from "@tiptap/core";

export type User = { id: string; name: string; email: string; color: string };

/** What a user can do with a document. Only `editor` and `viewer` can be granted. */
export type ShareRole = "editor" | "viewer";
export type Role = "owner" | ShareRole;

export type DocumentSummary = {
  id: string;
  title: string;
  excerpt: string;
  role: Role;
  owner: User;
  sharedWithCount: number;
  updatedAt: string;
};

export type DocumentDetail = {
  id: string;
  title: string;
  content: JSONContent;
  /** Increments on every content save. Clients send it back so stale saves are rejected. */
  version: number;
  role: Role;
  owner: User;
  updatedAt: string;
  updatedBy: User;
};

/** Positions in the document. They differ when text is selected. */
export type Cursor = { anchor: number; head: number };

/** Someone else who has the document open. Viewers have no cursor. */
export type Collaborator = { user: User; cursor: Cursor | null };

/** What an open editor receives when it checks in. */
export type DocumentUpdate = Omit<DocumentDetail, "content"> & {
  /** Left out when the editor already has the current version. */
  content?: JSONContent;
  collaborators: Collaborator[];
};

export type Share = { user: User; role: ShareRole };
