# Submission

**Candidate:** Swayanshu Rout (swayanshu1808@gmail.com)

| Item | Where |
| --- | --- |
| Live app | https://ajaia-docs-7dwb.onrender.com (allow about a minute for the free server to wake up) |
| Walkthrough video | [VIDEO_URL.txt](VIDEO_URL.txt) |
| Setup and run instructions | [README.md](README.md) |
| Architecture note | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| AI workflow note | [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md) |
| Source code | [src/](src) |
| Deployment settings | [render.yaml](render.yaml) |
| Automated tests | [tests/](tests) |
| Files to try importing | [samples/](samples) |
| Screenshots | [docs/screenshots/](docs/screenshots) |

## Test accounts

No passwords. Choose one on the sign-in page: **Alice Chen**, **Bob Martinez** or **Carol Osei**. "Q1 launch plan" is owned by Alice, editable by Bob and view-only for Carol.

The [five-minute review](README.md#review-it-in-five-minutes) walks through every feature.

## What works

- Create, rename, edit, autosave, reopen and delete documents
- Headings, bold, italic, underline, strikethrough, lists, quotes and links
- Import `.docx`, `.md` and `.txt` files up to 2 MB as new documents
- See other people's edits, named cursors and who is online, within about two seconds
- Merge edits made at the same time in different places
- Search documents
- Share by email with edit or view-only access, then change or revoke it
- Separate lists for owned and shared documents
- A warning instead of a silent overwrite when two people change the same words

## What is incomplete

- Two people changing the same words at once choose a version. Edits elsewhere merge automatically.
- Sign-in is simulated with demo accounts.
- Resolving a conflict discards the version you don't choose.
- Imported images are left out, and tables become plain text.

## Next 2–4 hours

1. Version history with restore
2. Real sign-in
3. Markdown export
