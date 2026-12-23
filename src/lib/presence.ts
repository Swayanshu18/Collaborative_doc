import { db } from "./db";
import { documentQuery, toDocument, userOf } from "./documents";
import type { Collaborator, Cursor, DocumentUpdate } from "./types";

/** People disappear this long after their editor last reported in. */
export const PRESENCE_TTL_MS = 10_000;

/**
 * One check-in from an open editor: records where this person's cursor is, and
 * returns what changed and who else is here. `cursor` is left out when there is
 * nothing new to record, and null for someone who is reading without a cursor.
 *
 * This runs about once a second for each open editor, so everything goes to the
 * database in one batch. Separate queries would each add a network round trip.
 */
export async function syncDocument(
  userId: string,
  documentId: string,
  input: { knownVersion: number; cursor?: Cursor | null },
  now = Date.now(),
): Promise<DocumentUpdate> {
  const others = {
    sql: `SELECT u.id, u.name, u.email, u.color, p.anchor, p.head
          FROM document_presence p JOIN users u ON u.id = p.user_id
          WHERE p.document_id = ? AND p.user_id <> ? AND p.seen_at > ?
          ORDER BY u.name`,
    args: [documentId, userId, now - PRESENCE_TTL_MS],
  };
  // The batch can't stop after the access check, so the insert repeats it.
  const checkIn = {
    sql: `INSERT INTO document_presence (document_id, user_id, anchor, head, seen_at)
          SELECT d.id, :user, :anchor, :head, :now FROM documents d
          WHERE d.id = :document AND (
            d.owner_id = :user OR EXISTS (
              SELECT 1 FROM document_shares s WHERE s.document_id = d.id AND s.user_id = :user
            )
          )
          ON CONFLICT (document_id, user_id) DO UPDATE
          SET anchor = excluded.anchor, head = excluded.head, seen_at = excluded.seen_at`,
    args: {
      user: userId,
      document: documentId,
      anchor: input.cursor?.anchor ?? null,
      head: input.cursor?.head ?? null,
      now,
    },
  };

  const client = await db();
  const read = [documentQuery(userId, documentId), others];
  const [found, present] =
    input.cursor === undefined
      ? await client.batch(read, "read")
      : await client.batch([...read, checkIn], "write");

  const { content, ...document } = toDocument(found?.rows[0]);
  const collaborators = (present?.rows ?? []).map((row): Collaborator => ({
    user: userOf(row),
    cursor: row.anchor === null ? null : { anchor: Number(row.anchor), head: Number(row.head) },
  }));
  return {
    ...document,
    ...(input.knownVersion !== document.version && { content }),
    collaborators,
  };
}
