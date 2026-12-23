import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSaveableSize } from "./content";
import { AppError, badRequest } from "./errors";

/** Wraps a route handler so every failure becomes the same JSON error shape. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<unknown>) {
  return async (...args: Args): Promise<NextResponse> => {
    try {
      return NextResponse.json((await handler(...args)) ?? { ok: true });
    } catch (error) {
      if (error instanceof AppError) {
        const { status, code, message, details } = error;
        return NextResponse.json({ error: { code, message, ...details } }, { status });
      }
      console.error(error);
      return NextResponse.json(
        { error: { code: "internal", message: "Something went wrong on our side. Try again." } },
        { status: 500 },
      );
    }
  };
}

/** Reads and validates a JSON body. */
export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const raw = await request.text();
  requireSaveableSize(raw);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw badRequest("The request body isn't valid JSON.");
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw badRequest(result.error.issues[0]?.message ?? "The request isn't valid.");
  }
  return result.data;
}
