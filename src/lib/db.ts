import { mkdirSync } from "node:fs";
import type { Client } from "@libsql/client";
import { seed } from "./seed";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id    TEXT PRIMARY KEY,
    name  TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id         TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES users(id),
    title      TEXT NOT NULL,
    content    TEXT NOT NULL,
    excerpt    TEXT NOT NULL DEFAULT '',
    version    INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL REFERENCES users(id)
  )`,
  `CREATE INDEX IF NOT EXISTS documents_owner ON documents(owner_id)`,
  `CREATE TABLE IF NOT EXISTS document_shares (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id),
    role        TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
    created_at  TEXT NOT NULL,
    PRIMARY KEY (document_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS shares_user ON document_shares(user_id)`,
  `CREATE TABLE IF NOT EXISTS document_presence (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id),
    anchor      INTEGER,
    head        INTEGER,
    seen_at     INTEGER NOT NULL,
    PRIMARY KEY (document_id, user_id)
  )`,
];

/** Hosted databases are reached over HTTP, which avoids shipping a native binary to serverless. */
async function connect(): Promise<Client> {
  const url = process.env.TURSO_DATABASE_URL;
  if (url && !url.startsWith("file:")) {
    const { createClient } = await import("@libsql/client/web");
    return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }

  // Free hosting wipes its disk between restarts. Failing loudly here beats
  // appearing to work and then silently losing documents.
  if (process.env.RENDER || process.env.VERCEL) {
    throw new Error("TURSO_DATABASE_URL must point to a hosted database when deployed.");
  }

  const { createClient } = await import("@libsql/client");
  if (!url) mkdirSync("data", { recursive: true });
  return createClient({ url: url ?? "file:data/local.db" });
}

async function initialise(): Promise<Client> {
  const client = await connect();
  await client.batch(SCHEMA, "write");
  await seed(client);
  return client;
}

// Kept on globalThis so hot reload in development doesn't open a new connection each time.
const store = globalThis as typeof globalThis & { __db?: Promise<Client> };

/** The database client, with tables created and demo data seeded on first use. */
export function db(): Promise<Client> {
  store.__db ??= initialise().catch((error) => {
    store.__db = undefined; // let the next request retry
    throw error;
  });
  return store.__db;
}
