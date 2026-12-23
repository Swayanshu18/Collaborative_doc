import { z } from "zod";
import { readBody, route } from "@/lib/api";
import { syncDocument } from "@/lib/presence";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const position = z.number().int().nonnegative();
const syncBody = z.object({
  knownVersion: z.number().int().positive(),
  cursor: z.object({ anchor: position, head: position }).nullable().optional(),
});

// Open editors call this about once a second. See lib/presence.ts.
export const POST = route(async (request: Request, { params }: Context) => {
  const user = await requireUser(request);
  const { id } = await params;
  return syncDocument(user.id, id, await readBody(request, syncBody));
});
