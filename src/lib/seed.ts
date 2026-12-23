import type { Client } from "@libsql/client";
import type { JSONContent } from "@tiptap/core";
import { excerptOf } from "./content";
import type { ShareRole, User } from "./types";

export const SEED_USERS: User[] = [
  { id: "u_alice", name: "Alice Chen", email: "alice@ajaia.test", color: "#3b5bdb" },
  { id: "u_bob", name: "Bob Martinez", email: "bob@ajaia.test", color: "#c2410c" },
  { id: "u_carol", name: "Carol Osei", email: "carol@ajaia.test", color: "#0f766e" },
];

const text = (value: string, ...marks: string[]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }),
});
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const heading = (level: number, value: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});
const list = (type: "bulletList" | "orderedList", ...items: string[]): JSONContent => ({
  type,
  content: items.map((item) => ({ type: "listItem", content: [paragraph(text(item))] })),
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

type SeedDocument = {
  id: string;
  ownerId: string;
  title: string;
  content: JSONContent;
  shares: { userId: string; role: ShareRole }[];
};

/** One document per access level, so sharing can be reviewed without any setup. */
const SEED_DOCUMENTS: SeedDocument[] = [
  {
    id: "seed-launch-plan",
    ownerId: "u_alice",
    title: "Q1 launch plan",
    shares: [
      { userId: "u_bob", role: "editor" },
      { userId: "u_carol", role: "viewer" },
    ],
    content: doc(
      heading(1, "Q1 launch plan"),
      paragraph(
        text("Alice owns this document. "),
        text("Bob can edit it", "bold"),
        text(" and "),
        text("Carol can only read it", "bold"),
        text(". Switch accounts to see each view."),
      ),
      heading(2, "Goals"),
      list(
        "bulletList",
        "Ship the document editor to the pilot team",
        "Collect feedback from ten internal users",
        "Decide on real-time editing by the end of the quarter",
      ),
      heading(2, "Next steps"),
      list(
        "orderedList",
        "Confirm the pilot group",
        "Write the onboarding note",
        "Book the review",
      ),
    ),
  },
  {
    id: "seed-research-notes",
    ownerId: "u_bob",
    title: "Customer interview notes",
    shares: [{ userId: "u_alice", role: "viewer" }],
    content: doc(
      heading(1, "Customer interview notes"),
      paragraph(text("Bob owns this document and shared it with Alice as a viewer.")),
      heading(2, "What we heard"),
      list(
        "bulletList",
        "Teams lose track of which copy is current",
        "Sharing should take one step, not five",
      ),
    ),
  },
];

/** Adds demo users and documents to an empty database. Does nothing once users exist. */
export async function seed(client: Client): Promise<void> {
  const { rows } = await client.execute("SELECT 1 FROM users LIMIT 1");
  if (rows.length > 0) return;

  const now = new Date().toISOString();
  // OR IGNORE because two cold starts can reach this point together.
  await client.batch(
    [
      ...SEED_USERS.map((user) => ({
        sql: "INSERT OR IGNORE INTO users (id, name, email, color) VALUES (?, ?, ?, ?)",
        args: [user.id, user.name, user.email, user.color],
      })),
      ...SEED_DOCUMENTS.map((document) => ({
        sql: `INSERT OR IGNORE INTO documents
                (id, owner_id, title, content, excerpt, created_at, updated_at, updated_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          document.id,
          document.ownerId,
          document.title,
          JSON.stringify(document.content),
          excerptOf(document.content),
          now,
          now,
          document.ownerId,
        ],
      })),
      ...SEED_DOCUMENTS.flatMap((document) =>
        document.shares.map((share) => ({
          sql: `INSERT OR IGNORE INTO document_shares (document_id, user_id, role, created_at)
                VALUES (?, ?, ?, ?)`,
          args: [document.id, share.userId, share.role, now],
        })),
      ),
    ],
    "write",
  );
}
