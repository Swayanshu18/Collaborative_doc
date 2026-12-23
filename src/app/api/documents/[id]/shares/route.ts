import { z } from "zod";
import { readBody, route } from "@/lib/api";
import { listShares, shareDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const shareBody = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  role: z.enum(["editor", "viewer"], { error: "Choose either editor or viewer access." }),
});

export const GET = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  return listShares(user.id, (await params).id);
});

export const POST = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const { id } = await params;
  return shareDocument(user.id, id, await readBody(request, shareBody));
});
