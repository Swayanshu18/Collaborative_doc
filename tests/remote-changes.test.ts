import { getSchema, type JSONContent } from "@tiptap/core";
import { history, undo } from "@tiptap/pm/history";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { documentExtensions } from "@/lib/content";
import { applyRemoteContent, mergeRemoteContent } from "@/lib/remote-changes";

const schema = getSchema(documentExtensions);
const paragraphs = (...lines: string[]): JSONContent => ({
  type: "doc",
  content: lines.map((text) => ({
    type: "paragraph",
    ...(text && { content: [{ type: "text", text }] }),
  })),
});
const open = (content: JSONContent) =>
  EditorState.create({ doc: schema.nodeFromJSON(content), plugins: [history()] });

function update(state: EditorState, content: JSONContent) {
  const transaction = applyRemoteContent(state, content);
  return transaction ? state.apply(transaction) : state;
}

/** Merges `theirs` into `ours`, both edited from `start`. Returns null for a conflict. */
function merge(start: string[], ours: string[], theirs: string[]) {
  const base = schema.nodeFromJSON(paragraphs(...start));
  const state = open(paragraphs(...ours));
  return mergeRemoteContent(state, base, paragraphs(...theirs))?.doc.toJSON() ?? null;
}

describe("merging edits made at the same time", () => {
  it.each([
    ["different paragraphs", ["A", "B"], ["A1", "B"], ["A", "B2"], ["A1", "B2"]],
    ["the reverse order", ["A", "B"], ["A", "B2"], ["A1", "B"], ["A1", "B2"]],
    ["different words", ["one two three"], ["ONE two three"], ["one two THREE"], ["ONE two THREE"]],
    [
      "a new paragraph and an edit",
      ["A", "B", "C"],
      ["A", "New", "B", "C"],
      ["A", "B", "C!"],
      ["A", "New", "B", "C!"],
    ],
    [
      "a removal and an edit",
      ["A", "B", "C", "D"],
      ["A", "C", "D"],
      ["A", "B", "C", "D!"],
      ["A", "C", "D!"],
    ],
    ["the same edit twice", ["A"], ["A!"], ["A!"], ["A!"]],
  ])("keeps both edits for %s", (_case, start, ours, theirs, expected) => {
    expect(merge(start, ours, theirs)).toEqual(paragraphs(...expected));
  });

  it.each([
    ["the same word changed differently", ["cat"], ["dog"], ["cow"]],
    ["text added at the same spot", ["Hi"], ["Hi Bob"], ["Hi Al"]],
    ["an edit inside a removed paragraph", ["A", "Bee", "C"], ["A", "C"], ["A", "Bees", "C"]],
  ])("asks the user about %s", (_case, start, ours, theirs) => {
    expect(merge(start, ours, theirs)).toBeNull();
  });

  it("never loses text, and gives both people the same result, across random edits", () => {
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
    let mergedCount = 0;

    for (let round = 0; round < 1500; round++) {
      const start = Array.from({ length: 1 + random(4) }, () => "aab b".repeat(1 + random(3)));
      const edit = (marker: string) => {
        const lines = [...start];
        const index = random(lines.length);
        const line = lines[index]!;
        const at = random(line.length + 1);
        if (random(4) === 0) lines.splice(index, 0, marker);
        else lines[index] = line.slice(0, at) + marker + line.slice(at + random(3));
        return lines;
      };
      const ours = edit("X");
      const theirs = edit("Y");
      const result = merge(start, ours, theirs);
      if (!result) continue;
      mergedCount++;
      const text = JSON.stringify(result);
      expect(text).toContain("X");
      expect(text).toContain("Y");
      expect(merge(start, theirs, ours)).toEqual(result);
    }
    expect(mergedCount).toBeGreaterThan(500);
  });
});

describe("applying someone else's changes", () => {
  it.each([
    ["added text", ["Hello"], ["Hello there"]],
    ["repeated letters", ["aa"], ["aaa"]],
    ["removed repeated letters", ["aaaa"], ["aa"]],
    ["a new paragraph", ["One", "Two"], ["One", "New", "Two"]],
    ["a repeated paragraph", ["Same"], ["Same", "Same"]],
    ["a removed paragraph", ["One", "Two", "Three"], ["One", "Three"]],
    ["everything removed", ["One", "Two"], [""]],
    ["changes in two places", ["One", "Two", "Three"], ["1", "Two", "3"]],
  ])("matches the saved document after %s", (_case, before, after) => {
    const result = update(open(paragraphs(...before)), paragraphs(...after));
    expect(result.doc.toJSON()).toEqual(paragraphs(...after));
  });

  it("handles a paragraph becoming a list", () => {
    const list: JSONContent = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [{ type: "listItem", content: paragraphs("One").content }],
        },
      ],
    };
    expect(update(open(paragraphs("One")), list).doc.toJSON()).toEqual(list);
  });

  it("does nothing when the content is the same", () => {
    expect(applyRemoteContent(open(paragraphs("Same")), paragraphs("Same"))).toBeNull();
  });

  it("keeps the cursor next to the same text", () => {
    let state = open(paragraphs("First", "Second"));
    const insideSecond = 7 + 1 + 3; // after "Sec"
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, insideSecond)));
    state = update(state, paragraphs("First, now longer", "Second"));
    const { $from } = state.selection;
    expect($from.parent.textContent.slice(0, $from.parentOffset)).toBe("Sec");
  });

  it("doesn't let undo revert the other person's change", () => {
    let state = open(paragraphs("Mine", "Theirs"));
    state = state.apply(state.tr.insertText("!", 5));
    state = update(state, paragraphs("Mine!", "Theirs, edited"));
    undo(state, (transaction) => {
      state = state.apply(transaction);
    });
    expect(state.doc.toJSON()).toEqual(paragraphs("Mine", "Theirs, edited"));
  });
});
