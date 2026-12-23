"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";

type ButtonProps = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
};

function ToolbarButton({ icon: Icon, label, onClick, active, disabled }: ButtonProps) {
  return (
    <button
      type="button"
      className="tool"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keeps the text selection when the button is clicked.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

export function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      blockquote: editor.isActive("blockquote"),
      heading: editor.isActive("heading") ? Number(editor.getAttributes("heading").level) : 0,
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    }),
  });
  const edit = () => editor.chain().focus();

  function setBlockStyle(value: string) {
    const level = Number(value);
    if (level === 0) edit().setParagraph().run();
    else
      edit()
        .setHeading({ level: level as 1 | 2 | 3 })
        .run();
  }

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <ToolbarButton
        icon={Undo2}
        label="Undo (Ctrl+Z)"
        onClick={() => edit().undo().run()}
        disabled={!state.canUndo}
      />
      <ToolbarButton
        icon={Redo2}
        label="Redo (Ctrl+Y)"
        onClick={() => edit().redo().run()}
        disabled={!state.canRedo}
      />
      <span className="divider" />
      <select
        aria-label="Text style"
        value={state.heading}
        onChange={(event) => setBlockStyle(event.target.value)}
      >
        <option value={0}>Normal text</option>
        <option value={1}>Heading 1</option>
        <option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option>
      </select>
      <span className="divider" />
      <ToolbarButton
        icon={Bold}
        label="Bold (Ctrl+B)"
        active={state.bold}
        onClick={() => edit().toggleBold().run()}
      />
      <ToolbarButton
        icon={Italic}
        label="Italic (Ctrl+I)"
        active={state.italic}
        onClick={() => edit().toggleItalic().run()}
      />
      <ToolbarButton
        icon={Underline}
        label="Underline (Ctrl+U)"
        active={state.underline}
        onClick={() => edit().toggleUnderline().run()}
      />
      <ToolbarButton
        icon={Strikethrough}
        label="Strikethrough (Ctrl+Shift+S)"
        active={state.strike}
        onClick={() => edit().toggleStrike().run()}
      />
      <span className="divider" />
      <ToolbarButton
        icon={List}
        label="Bulleted list (Ctrl+Shift+8)"
        active={state.bulletList}
        onClick={() => edit().toggleBulletList().run()}
      />
      <ToolbarButton
        icon={ListOrdered}
        label="Numbered list (Ctrl+Shift+7)"
        active={state.orderedList}
        onClick={() => edit().toggleOrderedList().run()}
      />
      <ToolbarButton
        icon={Quote}
        label="Quote (Ctrl+Shift+B)"
        active={state.blockquote}
        onClick={() => edit().toggleBlockquote().run()}
      />
      <span className="divider" />
      <ToolbarButton
        icon={RemoveFormatting}
        label="Clear formatting"
        onClick={() => edit().unsetAllMarks().clearNodes().run()}
      />
    </div>
  );
}
