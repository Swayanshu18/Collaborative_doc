import { beforeAll, describe, expect, it } from "vitest";
import { createDocument, deleteDocument, saveContent, shareDocument } from "@/lib/documents";
import { PRESENCE_TTL_MS, syncDocument } from "@/lib/presence";
import { docWith, useTemporaryDatabase } from "./test-db";

const ALICE = "u_alice";
const BOB = "u_bob";

beforeAll(useTemporaryDatabase);

async function sharedDocument() {
  const { id } = await createDocument(ALICE, { content: docWith("Hello") });
  await shareDocument(ALICE, id, { email: "bob@ajaia.test", role: "editor" });
  return id;
}

describe("seeing who else is in a document", () => {
  it("shows other people's cursors, but not your own", async () => {
    const id = await sharedDocument();
    await syncDocument(ALICE, id, { knownVersion: 1, cursor: { anchor: 1, head: 1 } });
    const { collaborators } = await syncDocument(BOB, id, {
      knownVersion: 1,
      cursor: { anchor: 2, head: 4 },
    });
    expect(collaborators).toMatchObject([
      { user: { id: ALICE, name: "Alice Chen" }, cursor: { anchor: 1, head: 1 } },
    ]);
  });

  it("removes people who have gone quiet", async () => {
    const id = await sharedDocument();
    const start = Date.now();
    await syncDocument(ALICE, id, { knownVersion: 1, cursor: null }, start);
    const seenBy = async (now: number) =>
      (await syncDocument(BOB, id, { knownVersion: 1 }, now)).collaborators.length;
    expect(await seenBy(start + PRESENCE_TTL_MS - 1)).toBe(1);
    expect(await seenBy(start + PRESENCE_TTL_MS)).toBe(0);
  });

  it("sends content only when there is a newer version", async () => {
    const id = await sharedDocument();
    expect(await syncDocument(BOB, id, { knownVersion: 1 })).not.toHaveProperty("content");
    await saveContent(ALICE, id, { content: docWith("Hello again"), baseVersion: 1 });
    expect(await syncDocument(BOB, id, { knownVersion: 1 })).toMatchObject({
      version: 2,
      content: docWith("Hello again"),
    });
  });

  it("is refused without access, and records nothing", async () => {
    const id = await sharedDocument();
    await expect(
      syncDocument("u_carol", id, { knownVersion: 1, cursor: { anchor: 1, head: 1 } }),
    ).rejects.toMatchObject({ status: 404 });
    expect((await syncDocument(ALICE, id, { knownVersion: 1 })).collaborators).toEqual([]);
  });

  it("doesn't stop a document from being deleted", async () => {
    const id = await sharedDocument();
    await syncDocument(BOB, id, { knownVersion: 1, cursor: null });
    await deleteDocument(ALICE, id);
    await expect(syncDocument(BOB, id, { knownVersion: 1 })).rejects.toMatchObject({ status: 404 });
  });
});
