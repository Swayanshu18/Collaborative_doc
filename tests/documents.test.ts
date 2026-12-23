import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  listShares,
  removeShare,
  renameDocument,
  saveContent,
  shareDocument,
} from "@/lib/documents";
import { docWith, useTemporaryDatabase } from "./test-db";

const ALICE = "u_alice";
const BOB = "u_bob";
const CAROL = "u_carol";
const BOB_EMAIL = "bob@ajaia.test";

const roleOf = async (userId: string, id: string) =>
  (await listDocuments(userId)).find((document) => document.id === id)?.role;

beforeAll(useTemporaryDatabase);

describe("sharing and access", () => {
  let id: string;
  beforeEach(async () => {
    ({ id } = await createDocument(ALICE, { title: "Plan", content: docWith("First draft") }));
  });

  it("hides a document from people it isn't shared with", async () => {
    expect(await roleOf(BOB, id)).toBeUndefined();
    await expect(getDocument(BOB, id)).rejects.toMatchObject({ status: 404 });
    await expect(renameDocument(BOB, id, "Mine")).rejects.toMatchObject({ status: 404 });
    await expect(
      saveContent(BOB, id, { content: docWith("x"), baseVersion: 1 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(listShares(BOB, id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteDocument(BOB, id)).rejects.toMatchObject({ status: 404 });
  });

  it("lists the same document as owned for one user and shared for another", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "editor" });
    expect(await roleOf(ALICE, id)).toBe("owner");
    expect(await roleOf(BOB, id)).toBe("editor");
    expect(await roleOf(CAROL, id)).toBeUndefined();
  });

  it("lets a viewer read but not change anything", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "viewer" });
    expect((await getDocument(BOB, id)).content).toEqual(docWith("First draft"));
    await expect(renameDocument(BOB, id, "Mine")).rejects.toMatchObject({ status: 403 });
    await expect(
      saveContent(BOB, id, { content: docWith("x"), baseVersion: 1 }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await getDocument(ALICE, id)).content).toEqual(docWith("First draft"));
  });

  it("lets an editor write, but not share or delete", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "editor" });
    await saveContent(BOB, id, { content: docWith("Bob's edit"), baseVersion: 1 });
    const saved = await getDocument(ALICE, id);
    expect(saved.content).toEqual(docWith("Bob's edit"));
    expect(saved.updatedBy.id).toBe(BOB);
    await expect(
      shareDocument(BOB, id, { email: "carol@ajaia.test", role: "viewer" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(deleteDocument(BOB, id)).rejects.toMatchObject({ status: 403 });
  });

  it("changes the role instead of duplicating it when shared again", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "viewer" });
    const shares = await shareDocument(ALICE, id, { email: " BOB@ajaia.test ", role: "editor" });
    expect(shares.map(({ user, role }) => [user.id, role])).toEqual([[BOB, "editor"]]);
  });

  it("cuts off access as soon as it is revoked", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "editor" });
    await removeShare(ALICE, id, BOB);
    await expect(getDocument(BOB, id)).rejects.toMatchObject({ status: 404 });
  });

  it("lets people remove themselves but not each other", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "editor" });
    await shareDocument(ALICE, id, { email: "carol@ajaia.test", role: "viewer" });
    await expect(removeShare(BOB, id, CAROL)).rejects.toMatchObject({ status: 403 });
    await removeShare(BOB, id, BOB);
    expect((await listShares(ALICE, id)).map(({ user }) => user.id)).toEqual([CAROL]);
  });

  it("rejects unknown accounts and sharing with yourself", async () => {
    await expect(
      shareDocument(ALICE, id, { email: "nobody@ajaia.test", role: "viewer" }),
    ).rejects.toMatchObject({ code: "user_not_found" });
    await expect(
      shareDocument(ALICE, id, { email: "alice@ajaia.test", role: "viewer" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("removes a deleted document for everyone", async () => {
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "editor" });
    await deleteDocument(ALICE, id);
    expect(await roleOf(ALICE, id)).toBeUndefined();
    expect(await roleOf(BOB, id)).toBeUndefined();
  });
});

describe("saving", () => {
  it("keeps formatting when a document is reopened", async () => {
    const content = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Goals" }] },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: "Ship it",
                      marks: [{ type: "bold" }, { type: "italic" }, { type: "underline" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const { id } = await createDocument(ALICE);
    await saveContent(ALICE, id, { content, baseVersion: 1 });
    expect((await getDocument(ALICE, id)).content).toEqual(content);
  });

  it("rejects a stale save instead of overwriting a newer one", async () => {
    const { id } = await createDocument(ALICE);
    await shareDocument(ALICE, id, { email: BOB_EMAIL, role: "editor" });
    await saveContent(BOB, id, { content: docWith("Bob"), baseVersion: 1 });
    await expect(
      saveContent(ALICE, id, { content: docWith("Alice"), baseVersion: 1 }),
    ).rejects.toMatchObject({ status: 409, details: { currentVersion: 2 } });
    expect((await getDocument(ALICE, id)).content).toEqual(docWith("Bob"));
  });

  it("accepts only one of two simultaneous saves", async () => {
    const { id } = await createDocument(ALICE);
    const results = await Promise.allSettled(
      ["one", "two"].map((text) =>
        saveContent(ALICE, id, { content: docWith(text), baseVersion: 1 }),
      ),
    );
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await getDocument(ALICE, id)).version).toBe(2);
  });

  it("doesn't treat a rename as a content conflict", async () => {
    const { id } = await createDocument(ALICE);
    expect(await renameDocument(ALICE, id, "  New name ")).toEqual({ title: "New name" });
    await saveContent(ALICE, id, { content: docWith("Still fine"), baseVersion: 1 });
    expect(await renameDocument(ALICE, id, "   ")).toEqual({ title: "Untitled document" });
  });

  it("rejects content the editor couldn't open", async () => {
    const { id } = await createDocument(ALICE);
    for (const content of [
      null,
      "text",
      { type: "script" },
      { type: "paragraph" },
      { type: "doc", content: [{ type: "text", text: "not in a block" }] },
    ]) {
      await expect(saveContent(ALICE, id, { content, baseVersion: 1 })).rejects.toMatchObject({
        status: 400,
      });
    }
  });
});
