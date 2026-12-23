import { z } from "zod";
import { readBody, route } from "@/lib/api";
import { signIn, signOut } from "@/lib/session";

const signInBody = z.object({ userId: z.string().min(1) });

export const POST = route(async (request: Request) => {
  const { userId } = await readBody(request, signInBody);
  return signIn(userId);
});

export const DELETE = route(() => signOut());
