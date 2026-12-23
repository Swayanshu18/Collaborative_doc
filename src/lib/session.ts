import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "./db";
import { ACTING_USER_HEADER } from "./api-client";
import { AppError } from "./errors";
import type { User } from "./types";

/*
 * Demo sign-in: anyone can pick a seeded account, no password. The cookie is
 * still signed, so the rest of the app can trust the user id inside it, and
 * replacing this file with real authentication wouldn't affect anything else.
 */

const COOKIE = "session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is not set. It is required in production.");
  }
  return "development-only-secret";
}

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

export function createToken(userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + MAX_AGE_SECONDS * 1000}`;
  return `${payload}.${sign(payload)}`;
}

/** Returns the user id in a token, or null if it is malformed, expired or tampered with. */
export function readToken(token: string, now = Date.now()): string | null {
  const [userId, expires, signature] = token.split(".");
  if (!userId || !expires || !signature) return null;
  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return Number(expires) > now ? userId : null;
}

async function loadUsers(): Promise<User[]> {
  const client = await db();
  const { rows } = await client.execute("SELECT id, name, email, color FROM users ORDER BY name");
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    color: String(row.color),
  }));
}

let users: Promise<User[]> | undefined;

/** The demo accounts. They never change, so each server process reads them once. */
export function listUsers(): Promise<User[]> {
  users ??= loadUsers().catch((error) => {
    users = undefined; // let the next request retry
    throw error;
  });
  return users;
}

export async function signIn(userId: string): Promise<User> {
  const user = (await listUsers()).find((candidate) => candidate.id === userId);
  if (!user) throw new AppError(404, "user_not_found", "That account doesn't exist.");
  (await cookies()).set(COOKIE, createToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    // Not tied to NODE_ENV, so a production build can still be tried over http on localhost.
    secure: Boolean(process.env.RENDER || process.env.VERCEL),
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
  return user;
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  const userId = token && readToken(token);
  if (!userId) return null;
  return (await listUsers()).find((user) => user.id === userId) ?? null;
});

/**
 * The signed-in user. Windows in one browser share a session, so signing in to a
 * second account changes who the first window acts as. An open editor names the
 * account it was opened with, and is refused here if that is no longer the one in use.
 */
export async function requireUser(request?: Request): Promise<User> {
  const user = await currentUser();
  if (!user) throw new AppError(401, "unauthenticated", "Your session has ended. Sign in again.");
  const expected = request?.headers.get(ACTING_USER_HEADER);
  if (expected && expected !== user.id) {
    throw new AppError(
      409,
      "account_changed",
      `This browser is now signed in as ${user.name}. To use two accounts at once, open one of them in a private window.`,
    );
  }
  return user;
}
