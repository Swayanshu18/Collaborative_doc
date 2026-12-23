import { z } from "zod";
import { readBody, route } from "@/lib/api";
import { deleteDocument, getDocument, renameDocument, saveContent } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

// Renames and content saves are separate operations: only content is versioned,
// so renaming a document never conflicts with someone typing in it.
const updateBody = z.union(
  [
    z.object({ title: z.string().max(200) }).strict(),
    z.object({ content: z.unknown(), baseVersion: z.number().int().positive() }).strict(),
  ],
  { error: "Send either a title of up to 200 characters, or content with its baseVersion." },
);

export const GET = route(async (request: Request, { params }: Context) => {
  const user = await requireUser(request);
  return getDocument(user.id, (await params).id);
});

export const PATCH = route(async (request: Request, { params }: Context) => {
  const user = await requireUser(request);
  const { id } = await params;
  const body = await readBody(request, updateBody);
  return "title" in body
    ? renameDocument(user.id, id, body.title)
    : saveContent(user.id, id, { content: body.content, baseVersion: body.baseVersion });
});

export const DELETE = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  return deleteDocument(user.id, (await params).id);
});
