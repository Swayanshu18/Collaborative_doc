# Architecture note

## What I prioritized

The brief covers many features, so I ranked them by what would hurt most if it failed:

1. **Never lose someone's writing.** Autosave, retry and conflict handling got the most attention.
2. **Access rules that hold on the server.** Hiding a button isn't access control.
3. **Import that keeps structure**, and says so when it can't.
4. **A setup reviewers can run with two commands**, and an identical path to production.

## Overview

```
Browser                         Next.js server                     Database
─────────────────────────       ──────────────────────────         ─────────────────
Tiptap editor                   Route handlers (thin)              libSQL
  ├ Autosave ── PATCH ────────▶   validate request                   users
  └ Check in ── POST ─────────▶
Dashboard, Share dialog ──────▶   └ documents.ts ────────────────▶   documents
File picker ── multipart ─────▶     checks access, runs SQL          document_shares
                                  └ import.ts                        document_presence
                                    file → HTML → editor JSON
```

| File | Responsibility |
| --- | --- |
| `src/lib/documents.ts` | Every document and sharing operation, including its access check |
| `src/lib/content.ts` | The list of allowed formatting, used by the editor, importer and API |
| `src/lib/autosave.ts` | When to save, retry or stop. No React, so it can be tested directly |
| `src/lib/remote-changes.ts` | Applies and merges other people's edits |
| `src/lib/presence.ts`, `remote-cursors.ts` | Who is in a document and where their cursor is |
| `src/lib/import.ts` | Converts uploaded files |
| `src/lib/session.ts` | Demo sign-in. Replace this file to add real authentication |
| `src/app/api/` | HTTP routes: parse, call a function above, return JSON |

## Key decisions

**One Next.js app.** Frontend and API share types, import limits and the formatting list, and there is one thing to deploy. A separate backend would add work without improving this slice.

**SQLite locally, Turso in production.** Both speak the same SQL, so reviewers need no database setup. When deployed, the app reports an error if no hosted database is set, because a local file would appear to work and then lose documents.

**Content is stored as editor JSON, not HTML.** The server checks each save against the editor's own schema. Formatting survives exactly, and scripts can't be stored because the schema has no way to represent them.

**Saves carry a version number.** The update runs only if the version still matches, inside a single SQL statement, so two saves arriving together can't both succeed. When a save is refused, the editor fetches the newer version and merges it if the two people changed different places. If they changed the same words, the second person chooses which version to keep. Titles aren't versioned, so a rename never conflicts with typing.

**Merging is deliberately cautious.** Each side's edit is reduced to one changed range. The ranges must not touch, and applying the edits in either order must give the same document. Otherwise the user decides. A needless question is better than quietly damaged text.

**Live editing uses polling, not WebSockets.** While its window is visible, an open editor checks in about once a second. It reports its cursor and receives new content, if any, and who else is there. This runs on any host, including free and serverless plans, with no extra service. Only the part that differs is replaced, so your own cursor stays put and your undo can't revert someone else's work.

**An editor stays tied to the account that opened it.** Windows in one browser share a session, so signing in as Bob in a second window would make Alice's window act as Bob. The editor names its account in each request, and the server refuses a mismatch.

**Access is checked inside each operation.** Functions take the acting user's id and enforce the role themselves, so a new route can't forget. People without access get "not found" rather than "forbidden", which avoids confirming that a document exists.

| | View | Edit, rename | Share, delete |
| --- | --- | --- | --- |
| Owner | Yes | Yes | Yes |
| Can edit | Yes | Yes | No |
| View only | Yes | No | No |
| Anyone else | No | No | No |

## What I left out, and why

| Cut | Reason |
| --- | --- |
| Letter-by-letter co-editing | Needs a WebSocket service and a library such as Yjs. Polling gives most of the benefit for much less |
| Passwords and sign-up | Adds friction for reviewers and shows little about the product |
| Version history | The most valuable next step, but the core flow works without it |
| Images and tables | Each needs storage or complex editing UI. Import reports what it drops |
| Comments, export | Useful, but not needed to create, edit, import and share |

From the optional list I included **collaboration indicators** (who is here, and where their cursor is) and **role-based sharing**. Both strengthen sharing, which is already part of the core brief.

## Known tradeoffs

- **A conflict covers the whole document.** When two people change the same words, choosing a version also discards the other person's unsaved edits elsewhere.
- **Polling costs one small database batch per second for each open editor.** This is fine for a team, but hundreds of people editing at once would justify WebSockets.
- **Each save sends the full document.** This is simple and fine up to the 3 MB limit.
- **Tables are created on first use** instead of through migrations. The first schema change should introduce a migration tool.

## Testing

Automated tests cover the places where a bug would be serious and hard to notice: access rules for each role, simultaneous saves, autosave behavior, merging other people's edits, presence, file import and session tampering. They use a real temporary SQLite database rather than mocks.

The interface was checked with a scripted run in Chrome, using three accounts, against the production build. That script isn't part of the repository. Adding it as a permanent browser test would be a sensible next step.
