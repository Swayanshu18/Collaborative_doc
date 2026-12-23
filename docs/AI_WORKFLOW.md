# AI workflow note

## Tools used

**Claude Code** (Claude Opus 5.6), in the desktop app. It worked from the assignment brief and wrote most of the code, tests and first drafts of these documents.

## Where AI helped most

- **Boilerplate.** Project setup, SQL, API routes and styling were produced quickly, leaving time for save and access behavior.
- **Tests alongside features.** Access rules, conflicts and import edge cases were covered in the same session as the code.
- **Browser checks.** A script drove three signed-in users through the app. Setting up two people editing the same document by hand is slow and hard to repeat.

## What was changed or rejected

| First version | Problem | Final version |
| --- | --- | --- |
| Save limit of 1 MB with a 2 MB import limit | A large text file could be imported but never saved again | One limit checked at import and at save, with a test |
| The default database client everywhere | It loads a native binary, which is a deployment risk on serverless | An HTTP-only client for hosted databases |
| Vitest 4 | `npm install` crashed on npm 10 while resolving it, which reviewers could also hit | Vitest 3, then a clean install from the lockfile |
| Changes from others appeared only after clicking the window | Found while testing two windows side by side. It looked broken | Updates about once a second, with named cursors, that leave your own cursor in place |
| Any two saves at the same time caused a conflict message | Live cursors invite people to type together, so this would have appeared constantly | Edits in different places merge. Only edits to the same words ask the user |
| A teammate's cursor could stick in the wrong place | A browser check caught it: the cursor arrived before the text it belonged to | Cursors are placed again whenever new text arrives |
| Two windows in one browser silently shared an account | Found in the same test. Alice's window was acting as Bob | The server refuses requests from the wrong account, and the page explains why |
| Plain first design | It didn't feel like a familiar document editor | Redesigned around the layout people know from Google Docs |
| Each check-in made five database queries in a row | Fine locally, but 1.4 seconds on the live site, where every query crosses the network | One batch per check-in |
| Trash icon to leave a shared document | It suggested deleting the document for everyone | A separate icon, and wording that says what will happen |

Real-time editing, comments and export were left out on purpose. AI makes extra features cheap to write, but each one still has to be reviewed, tested and explained.

## How it was verified

- **Correctness:** 65 automated tests. Access, saving and presence tests run against a real SQLite database. Merging is also tested with 1,500 random pairs of edits, checking that no text is lost and both people get the same result.
- **User experience:** 38 scripted checks in Chrome covering formatting after reload, sharing, live cursors, two people typing at once, view-only access, conflicts, switching accounts, search, going offline, import errors, revoked access and mobile width. Screenshots were reviewed for layout.
- **Reliability:** type checking, a production build, and a clean install in a separate folder.
- **Dependencies:** `npm audit` reported no known vulnerabilities in production packages.
