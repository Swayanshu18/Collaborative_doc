import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Collaborator } from "./types";

const key = new PluginKey<DecorationSet>("remoteCursors");

function caret({ user }: Collaborator): HTMLElement {
  const element = document.createElement("span");
  element.className = "remote-caret";
  element.style.setProperty("--person", user.color);
  // Drawn by CSS, so the name never becomes part of copied or read-aloud text.
  element.dataset.name = user.name;
  return element;
}

function decorate(doc: Node, collaborators: Collaborator[]): DecorationSet {
  // The other person's document can briefly be longer than ours.
  const clamp = (position: number) => Math.min(position, doc.content.size);

  return DecorationSet.create(
    doc,
    collaborators.flatMap((collaborator) => {
      if (!collaborator.cursor) return [];
      const { id, color } = collaborator.user;
      const anchor = clamp(collaborator.cursor.anchor);
      const head = clamp(collaborator.cursor.head);
      const decorations = [
        // The key includes the position, so the name shows again each time they move.
        Decoration.widget(head, () => caret(collaborator), { key: `${id}:${head}`, side: -1 }),
      ];
      if (anchor !== head) {
        decorations.push(
          Decoration.inline(Math.min(anchor, head), Math.max(anchor, head), {
            style: `background-color: ${color}33`,
          }),
        );
      }
      return decorations;
    }),
  );
}

/** Draws other people's cursors and selections. They aren't part of the document. */
export const RemoteCursors = Extension.create({
  name: "remoteCursors",
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, decorations) {
          const collaborators = transaction.getMeta(key) as Collaborator[] | undefined;
          return collaborators
            ? decorate(transaction.doc, collaborators)
            : decorations.map(transaction.mapping, transaction.doc);
        },
      },
      props: { decorations: (state) => key.getState(state) },
    }),
  ],
});

export function showRemoteCursors(view: EditorView, collaborators: Collaborator[]) {
  view.dispatch(view.state.tr.setMeta(key, collaborators).setMeta("addToHistory", false));
}
