import { db } from "./db";
import { getDocument } from "./documents";
import type { Collaborator, Cursor, DocumentUpdate } from "./types";

/** People disappear this long after their editor last reported in. */
export const PRESENCE_TTL_MS = 10_000;

/**
 * One check-in from an open editor: records where this person's cursor is, and
 * returns what changed and who else is here. `cursor` is left out when there is
 * nothing new to record, and null for someone who is reading without a cursor.
 */
export async function syncDocument(
  userId: string,
  documentId: string,
  input: { knownVersion: number; cursor?: Cursor | null },
  now = Date.now(),
): Promise<DocumentUpdate> {
  const { content, ...document } = await getDocument(userId, documentId); // also checks access
  const client = await db();

  if (input.cursor !== undefined) {
    await client.execute({
      sql: `INSERT INTO document_presence (document_id, user_id, anchor, head, seen_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (document_id, user_id) DO UPDATE
            SET anchor = excluded.anchor, head = excluded.head, seen_at = excluded.seen_at`,
      args: [documentId, userId, input.cursor?.anchor ?? null, input.cursor?.head ?? null, now],
    });
  }

  const { rows } = await client.execute({
    sql: `SELECT u.id, u.name, u.email, u.color, p.anchor, p.head
          FROM document_presence p JOIN users u ON u.id = p.user_id
          WHERE p.document_id = ? AND p.user_id <> ? AND p.seen_at > ?
          ORDER BY u.name`,
    args: [documentId, userId, now - PRESENCE_TTL_MS],
  });
  const collaborators = rows.map((row): Collaborator => ({
    user: {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      color: String(row.color),
    },
    cursor: row.anchor === null ? null : { anchor: Number(row.anchor), head: Number(row.head) },
  }));

  return {
    ...document,
    ...(input.knownVersion !== document.version && { content }),
    collaborators,
  };
}
