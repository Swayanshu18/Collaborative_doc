import { randomUUID } from "node:crypto";
import type { Row } from "@libsql/client";
import type { JSONContent } from "@tiptap/core";
import { EMPTY_DOCUMENT, excerptOf, parseContent } from "./content";
import { db } from "./db";
import { AppError, badRequest, forbidden, notFound } from "./errors";
import type { DocumentDetail, DocumentSummary, Role, Share, ShareRole, User } from "./types";

/*
 * Every function takes the acting user's id and enforces access itself, so a
 * route can't forget to. People without access get "not found" rather than
 * "forbidden", which avoids confirming that a document exists.
 */

export const DEFAULT_TITLE = "Untitled document";

const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

const ownerOf = (row: Row): User => ({
  id: String(row.owner_id),
  name: String(row.owner_name),
  email: String(row.owner_email),
  color: String(row.owner_color),
});

export const userOf = (row: Row): User => ({
  id: String(row.id),
  name: String(row.name),
  email: String(row.email),
  color: String(row.color),
});

/** Resolves the user's role on a document, or throws if it is below `minimum`. */
async function requireRole(userId: string, documentId: string, minimum: Role): Promise<Role> {
  const client = await db();
  const { rows } = await client.execute({
    sql: `SELECT CASE WHEN d.owner_id = :user THEN 'owner' ELSE s.role END AS role
          FROM documents d
          LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = :user
          WHERE d.id = :document`,
    args: { user: userId, document: documentId },
  });
  const role = rows[0]?.role as Role | null | undefined;
  if (!role) throw notFound();
  if (RANK[role] < RANK[minimum]) {
    throw forbidden(
      minimum === "owner"
        ? "Only the owner can do this."
        : "You have view-only access to this document.",
    );
  }
  return role;
}

export async function listDocuments(userId: string): Promise<DocumentSummary[]> {
  const client = await db();
  const { rows } = await client.execute({
    sql: `SELECT d.id, d.title, d.excerpt, d.updated_at,
                 CASE WHEN d.owner_id = :user THEN 'owner' ELSE s.role END AS role,
                 o.id AS owner_id, o.name AS owner_name, o.email AS owner_email, o.color AS owner_color,
                 (SELECT COUNT(*) FROM document_shares c WHERE c.document_id = d.id) AS shared_count
          FROM documents d
          JOIN users o ON o.id = d.owner_id
          LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = :user
          WHERE d.owner_id = :user OR s.user_id IS NOT NULL
          ORDER BY d.updated_at DESC`,
    args: { user: userId },
  });
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    excerpt: String(row.excerpt),
    role: row.role as Role,
    owner: ownerOf(row),
    sharedWithCount: Number(row.shared_count),
    updatedAt: String(row.updated_at),
  }));
}

/** Selects a document along with the user's role on it, which is null without access. */
export const documentQuery = (userId: string, documentId: string) => ({
  sql: `SELECT d.id AS document_id, d.title, d.content, d.version, d.updated_at,
               CASE WHEN d.owner_id = :user THEN 'owner' ELSE s.role END AS role,
               o.id AS owner_id, o.name AS owner_name, o.email AS owner_email, o.color AS owner_color,
               u.id, u.name, u.email, u.color
        FROM documents d
        JOIN users o ON o.id = d.owner_id
        JOIN users u ON u.id = d.updated_by
        LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = :user
        WHERE d.id = :document`,
  args: { user: userId, document: documentId },
});

/** Reads a row from `documentQuery`, or throws if the user has no access. */
export function toDocument(row: Row | undefined): DocumentDetail {
  if (!row?.role) throw notFound();
  return {
    id: String(row.document_id),
    title: String(row.title),
    content: JSON.parse(String(row.content)) as JSONContent,
    version: Number(row.version),
    role: row.role as Role,
    owner: ownerOf(row),
    updatedAt: String(row.updated_at),
    updatedBy: userOf(row),
  };
}

export async function getDocument(userId: string, documentId: string): Promise<DocumentDetail> {
  const client = await db();
  const { rows } = await client.execute(documentQuery(userId, documentId));
  return toDocument(rows[0]);
}

export async function createDocument(
  userId: string,
  input: { title?: string; content?: JSONContent } = {},
): Promise<{ id: string }> {
  const id = randomUUID();
  const now = new Date().toISOString();
  const content = parseContent(input.content ?? EMPTY_DOCUMENT);
  const client = await db();
  await client.execute({
    sql: `INSERT INTO documents
            (id, owner_id, title, content, excerpt, created_at, updated_at, updated_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      userId,
      input.title?.trim() || DEFAULT_TITLE,
      JSON.stringify(content),
      excerptOf(content),
      now,
      now,
      userId,
    ],
  });
  return { id };
}

export async function renameDocument(
  userId: string,
  documentId: string,
  title: string,
): Promise<{ title: string }> {
  await requireRole(userId, documentId, "editor");
  const next = title.trim() || DEFAULT_TITLE;
  const client = await db();
  await client.execute({
    sql: "UPDATE documents SET title = ?, updated_at = ?, updated_by = ? WHERE id = ?",
    args: [next, new Date().toISOString(), userId, documentId],
  });
  return { title: next };
}

/**
 * Saves content only if nobody has saved since `baseVersion`. The version check
 * is part of the UPDATE, so two saves arriving together can't both succeed.
 */
export async function saveContent(
  userId: string,
  documentId: string,
  input: { content: unknown; baseVersion: number },
): Promise<{ version: number; updatedAt: string }> {
  await requireRole(userId, documentId, "editor");
  const content = parseContent(input.content);
  const updatedAt = new Date().toISOString();
  const client = await db();
  const result = await client.execute({
    sql: `UPDATE documents
          SET content = ?, excerpt = ?, version = version + 1, updated_at = ?, updated_by = ?
          WHERE id = ? AND version = ?`,
    args: [
      JSON.stringify(content),
      excerptOf(content),
      updatedAt,
      userId,
      documentId,
      input.baseVersion,
    ],
  });
  if (result.rowsAffected === 0) {
    const current = await getDocument(userId, documentId);
    throw new AppError(
      409,
      "version_conflict",
      `${current.updatedBy.name} saved changes to this document while you were editing.`,
      { currentVersion: current.version },
    );
  }
  return { version: input.baseVersion + 1, updatedAt };
}

export async function deleteDocument(userId: string, documentId: string): Promise<void> {
  await requireRole(userId, documentId, "owner");
  const client = await db();
  await client.batch(
    [
      { sql: "DELETE FROM document_presence WHERE document_id = ?", args: [documentId] },
      { sql: "DELETE FROM document_shares WHERE document_id = ?", args: [documentId] },
      { sql: "DELETE FROM documents WHERE id = ?", args: [documentId] },
    ],
    "write",
  );
}

export async function listShares(userId: string, documentId: string): Promise<Share[]> {
  await requireRole(userId, documentId, "viewer");
  const client = await db();
  const { rows } = await client.execute({
    sql: `SELECT u.id, u.name, u.email, u.color, s.role
          FROM document_shares s JOIN users u ON u.id = s.user_id
          WHERE s.document_id = ? ORDER BY s.created_at, u.name`,
    args: [documentId],
  });
  return rows.map((row) => ({ user: userOf(row), role: row.role as ShareRole }));
}

/** Grants access, or changes the role of someone who already has it. */
export async function shareDocument(
  userId: string,
  documentId: string,
  input: { email: string; role: ShareRole },
): Promise<Share[]> {
  await requireRole(userId, documentId, "owner");
  const client = await db();
  const { rows } = await client.execute({
    sql: "SELECT id FROM users WHERE email = ?",
    args: [input.email.trim().toLowerCase()],
  });
  const target = rows[0];
  if (!target) {
    throw new AppError(404, "user_not_found", `No account uses ${input.email.trim()}.`);
  }
  if (target.id === userId) throw badRequest("You already own this document.");

  await client.execute({
    sql: `INSERT INTO document_shares (document_id, user_id, role, created_at) VALUES (?, ?, ?, ?)
          ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
    args: [documentId, String(target.id), input.role, new Date().toISOString()],
  });
  return listShares(userId, documentId);
}

/** Owners can remove anyone. Other people can remove only themselves. */
export async function removeShare(
  userId: string,
  documentId: string,
  targetUserId: string,
): Promise<void> {
  await requireRole(userId, documentId, targetUserId === userId ? "viewer" : "owner");
  const client = await db();
  await client.execute({
    sql: "DELETE FROM document_shares WHERE document_id = ? AND user_id = ?",
    args: [documentId, targetUserId],
  });
}
