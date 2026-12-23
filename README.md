# Ajaia Docs

A lightweight collaborative document editor: write rich text in the browser, import Word, Markdown or text files, and share documents with view-only or edit access.

**Live app:** https://ajaia-docs-7dwb.onrender.com (the first visit can take about a minute while the free server wakes up)

![Editing a document](docs/screenshots/3-editor.png)

## Run it locally

You need Node.js 20.9 or later. No database, account or environment file is required.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. The first request creates a SQLite database at `data/local.db` and adds the demo accounts. To start over, stop the server and delete the `data` folder.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the automated tests |
| `npm run typecheck` | Checks types |
| `npm run build` | Creates a production build |
| `npm start` | Serves the production build. Needs `SESSION_SECRET`, see [.env.example](.env.example) |

`npm ci` reports three audit warnings. They come from Vitest, which only runs the tests and isn't part of the app. `npm audit --omit=dev` reports none.

## Demo accounts

Pick an account on the sign-in page. There are no passwords.

| Account | Email | Starts with |
| --- | --- | --- |
| Alice Chen | `alice@ajaia.test` | Owns "Q1 launch plan". Can view "Customer interview notes" |
| Bob Martinez | `bob@ajaia.test` | Owns "Customer interview notes". Can edit "Q1 launch plan" |
| Carol Osei | `carol@ajaia.test` | Can view "Q1 launch plan" |

## Review it in five minutes

To see two people at once, use a normal window and a private window. Two normal windows share one sign-in.

1. **Create and format.** As Alice, choose **Blank document**, rename it, and try headings, bold, italic, underline and lists. The status under the title changes to "Saved". Reload the page to confirm.
2. **Import.** On the document list, choose **Import file** or drop one of the files from [`samples/`](samples).
3. **Share.** Open your document, choose **Share**, and give `bob@ajaia.test` edit access and `carol@ajaia.test` view-only access.
4. **See the other side.** As Bob, the document is under "Shared with me" and can be edited. Put Alice's and Bob's windows side by side, and each edit appears in the other within a few seconds. As Carol, it is read-only.
5. **Edit together.** With both windows side by side, click into different paragraphs and type at the same time. Each window shows the other person's named cursor, and both edits are kept.
6. **Cause a conflict.** This needs both people to change the *same* words. In Alice's window, open the browser's developer tools, set **Network** to **Offline**, and type at the end of the first heading. As Bob, type at the end of the same heading and wait for "Saved". Set Alice back to **No throttling**. Within a few seconds she is asked which version to keep.
7. **Revoke.** As Alice, remove Bob. His editor locks within a couple of seconds.

## What it supports

| Area | Behavior |
| --- | --- |
| Editing | Headings 1–3, bold, italic, underline, strikethrough, bulleted and numbered lists, quotes, links (type or paste a URL), undo and redo. Markdown shortcuts such as `# ` and `- ` also work |
| Saving | Automatic, about once a second while you type. Retries if the connection drops |
| Editing together | Shows who else is here, with named cursors and selections. Edits in different places are merged. Changes appear within about two seconds |
| Import | `.docx`, `.md` and `.txt`, up to 2 MB. Each file becomes a new document you own |
| Sharing | The owner grants **Can edit** or **View only** by email, and can change or remove access at any time |
| Finding | Search your list by title, opening text or owner |
| Deleting | Owners delete a document for everyone. Other people can remove it from their own list |

## Known limits

- **Near real-time, not letter by letter.** Updates arrive about once a second. A browser tab that is hidden pauses, and catches up when you return to it.
- **Edits to the same words need a choice.** The second person to save picks a version. Choosing one discards the other, because there is no version history yet.
- **Demo sign-in.** Anyone with the link can use any demo account, so don't put private content in the live app.
- **Import drops what the editor can't show.** Images are left out and tables become plain text. The app tells you when this happens.
- **Sharing works only with existing accounts.** There are no email invitations.

With another 2–4 hours I would build, in order: version history (which makes conflict choices reversible), real sign-in, then Markdown export.

## Deploy to Render

The free plan is enough. It has no permanent disk, so documents are stored in [Turso](https://turso.tech), which also has a free plan and runs the same SQL as the local file.

1. Create a Turso database, then copy its URL and an access token.
2. Push this folder to a GitHub repository.
3. In Render, choose **New > Blueprint** and select the repository. [render.yaml](render.yaml) contains the build settings and generates the session secret.
4. Enter `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` when asked.

For the fastest responses, create the database in a region near the server. `render.yaml` uses Oregon, and Render can't change the region of an existing service. The live app's database is in Mumbai, so each trip between them takes about a quarter of a second.

Tables and demo accounts are created on the first request. A free Render service sleeps after 15 minutes without visitors, so the first page can take about a minute to load.

## More detail

- [Architecture note](docs/ARCHITECTURE.md)
- [AI workflow note](docs/AI_WORKFLOW.md)
- [Submission contents](SUBMISSION.md)
