import type { JSONContent } from "@tiptap/core";
import { Slice, type Node } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";

/** The single range that differs: `from`–`toBefore` in one document became `from`–`toAfter`. */
type Change = { from: number; toBefore: number; toAfter: number };

function findChange(before: Node, after: Node): Change | null {
  const from = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  if (from === null || !end) return null;
  // With repeated text ("aa" to "aaa") the two searches can overlap. Move the ends past the start.
  const overlap = Math.max(0, from - Math.min(end.a, end.b));
  return { from, toBefore: end.a + overlap, toAfter: end.b + overlap };
}

/** Someone else's edit shouldn't be undoable here, or count as an edit by this user. */
const asRemote = (transaction: Transaction) =>
  transaction.setMeta("addToHistory", false).setMeta("preventUpdate", true);

/**
 * Updates the open document to match what someone else saved, replacing only the
 * part that differs. Replacing everything would move the reader's cursor to the
 * end and let their "undo" revert the other person's work.
 */
export function applyRemoteContent(state: EditorState, content: JSONContent): Transaction | null {
  const next = state.schema.nodeFromJSON(content);
  const change = findChange(state.doc, next);
  if (!change) return null;

  let transaction = state.tr.replace(
    change.from,
    change.toBefore,
    next.slice(change.from, change.toAfter),
  );
  if (!transaction.doc.eq(next)) {
    transaction = state.tr.replace(0, state.doc.content.size, new Slice(next.content, 0, 0));
  }
  return asRemote(transaction);
}

/**
 * Combines unsaved local edits with what someone else saved, when both started
 * from `base` and changed different places. Returns null when the edits touch,
 * because only the user can decide what the text should then say.
 */
export function mergeRemoteContent(
  state: EditorState,
  base: Node,
  content: JSONContent,
): Transaction | null {
  const remote = state.schema.nodeFromJSON(content);
  const ours = findChange(base, state.doc);
  const theirs = findChange(base, remote);
  if (!theirs || state.doc.eq(remote)) return asRemote(state.tr);
  if (!ours) return applyRemoteContent(state, content);

  const theirsIsFirst = theirs.toBefore < ours.from;
  if (!theirsIsFirst && ours.toBefore >= theirs.from) return null;

  // Whichever edit comes later in the document has been shifted by the earlier one.
  const theirShift = theirsIsFirst ? 0 : ours.toAfter - ours.toBefore;
  const ourShift = theirsIsFirst ? theirs.toAfter - theirs.toBefore : 0;
  try {
    const merged = state.tr.replace(
      theirs.from + theirShift,
      theirs.toBefore + theirShift,
      remote.slice(theirs.from, theirs.toAfter),
    );
    merged.doc.check();
    // Adding our edit to their document must give the same result as adding theirs to ours.
    const check = remote.replace(
      ours.from + ourShift,
      ours.toBefore + ourShift,
      state.doc.slice(ours.from, ours.toAfter),
    );
    return merged.doc.eq(check) ? asRemote(merged) : null;
  } catch {
    return null; // the edits don't fit together structurally
  }
}
