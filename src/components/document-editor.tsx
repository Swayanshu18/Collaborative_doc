"use client";

import { Placeholder } from "@tiptap/extensions";
import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { CloudAlert, CloudCheck, CloudUpload, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { ApiError, api, messageOf } from "@/lib/api-client";
import { Autosave, type SaveStatus } from "@/lib/autosave";
import { documentExtensions } from "@/lib/content";
import { applyRemoteContent, mergeRemoteContent } from "@/lib/remote-changes";
import { RemoteCursors, showRemoteCursors } from "@/lib/remote-cursors";
import type { Collaborator, Cursor, DocumentDetail, DocumentUpdate, User } from "@/lib/types";
import { Avatar } from "./avatar";
import { LogoMark } from "./logo";
import { RoleBadge } from "./role-badge";
import { ShareDialog } from "./share-dialog";
import { Toolbar } from "./toolbar";

type Props = {
  document: DocumentDetail;
  user: User;
  /** Accounts the document can be shared with. */
  people: User[];
};

const CHECK_INTERVAL_MS = 1000;
/** How often to report in when the cursor hasn't moved, so others know this person is still here. */
const HEARTBEAT_MS = 4000;

const STATUS_LABELS: Record<SaveStatus["state"], string> = {
  saved: "Saved",
  saving: "Saving…",
  retrying: "Not saved, retrying…",
  conflict: "Not saved",
  stopped: "Editing paused",
};

const STATUS_ICONS = {
  saved: CloudCheck,
  saving: CloudUpload,
  retrying: CloudAlert,
  conflict: CloudAlert,
  stopped: CloudAlert,
};

export function DocumentEditor({ document: initial, user, people }: Props) {
  const router = useRouter();
  const path = `/documents/${initial.id}`;

  const [role, setRole] = useState(initial.role);
  const [title, setTitle] = useState(initial.title);
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  const [notice, setNotice] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const canEdit = role !== "viewer";

  const editorRef = useRef<Editor | null>(null);
  /** The document as last saved or loaded. Merging needs to know what both sides started from. */
  const base = useRef<Node | null>(null);
  /** A cursor can arrive before the text it sits in, so cursors are placed again after new text. */
  const cursorsOutdated = useRef(false);

  const [autosave] = useState(
    () =>
      new Autosave<JSONContent>({
        version: initial.version,
        onStatus: setStatus,
        async send(content, baseVersion) {
          const saved = await api<{ version: number }>(path, {
            method: "PATCH",
            body: { content, baseVersion },
            actingUser: user.id,
          });
          base.current = editorRef.current?.schema.nodeFromJSON(content) ?? null;
          return saved;
        },
        async merge() {
          const latest = await api<DocumentDetail>(path, { actingUser: user.id });
          const editor = editorRef.current;
          if (!editor || editor.isDestroyed || !base.current) return null;
          const transaction = mergeRemoteContent(editor.state, base.current, latest.content);
          if (!transaction) return null;
          editor.view.dispatch(transaction);
          base.current = editor.schema.nodeFromJSON(latest.content);
          cursorsOutdated.current = true;
          return { content: editor.getJSON(), version: latest.version };
        },
      }),
  );

  const editor = useEditor({
    extensions: [
      ...documentExtensions,
      RemoteCursors,
      Placeholder.configure({ placeholder: "Start writing…" }),
    ],
    content: initial.content,
    editable: canEdit,
    immediatelyRender: false, // the page is server-rendered first
    onUpdate: ({ editor }) => autosave.change(editor.getJSON()),
    editorProps: {
      attributes: { "aria-label": "Document content", role: "textbox", "aria-multiline": "true" },
      handleClick(view, _position, event) {
        const link = (event.target as HTMLElement).closest("a");
        if (!link || (view.editable && !event.ctrlKey && !event.metaKey)) return false;
        window.open(link.href, "_blank", "noopener,noreferrer");
        return true;
      },
    },
  });

  const StatusIcon = STATUS_ICONS[status.state];
  const lostAccess = status.state === "stopped";
  useEffect(() => {
    editor?.setEditable(canEdit && !lostAccess, false);
  }, [editor, canEdit, lostAccess]);

  const savedTitle = useRef(initial.title);
  const titleSave = useRef<Promise<void> | null>(null);

  useEffect(() => {
    editorRef.current = editor;
    base.current ??= editor?.state.doc ?? null;
  }, [editor]);

  const showUpdate = useCallback(
    (update: Pick<DocumentUpdate, "role" | "title" | "content" | "version">) => {
      setRole(update.role);
      if (window.document.activeElement?.id !== "document-title" && !titleSave.current) {
        savedTitle.current = update.title;
        setTitle(update.title);
      }
      if (update.content && editor) {
        const transaction = applyRemoteContent(editor.state, update.content);
        if (transaction) editor.view.dispatch(transaction);
        base.current = editor.state.doc;
        cursorsOutdated.current = true;
        autosave.reset(update.version);
      }
    },
    [autosave, editor],
  );

  // While this window is visible, shows what others save and where they are, and reports this
  // person's cursor. Hidden tabs pause, and catch up as soon as they are shown again.
  useEffect(() => {
    if (!editor || lostAccess) return;
    let checking = false;
    let active = true;
    let hasCursor = false; // nobody has a cursor until they click into the text
    let reported = { cursor: "", at: 0 };
    let shownCursors: string | null = null;

    function show(people: Collaborator[]) {
      const serialised = JSON.stringify(people);
      if (serialised === shownCursors && !cursorsOutdated.current) return;
      cursorsOutdated.current = false;
      shownCursors = serialised;
      setCollaborators(people);
      showRemoteCursors(editor!.view, people);
    }

    function cursorToReport(): Cursor | null | undefined {
      hasCursor ||= editor!.isFocused;
      const { anchor, head } = editor!.state.selection;
      const cursor = canEdit && hasCursor ? { anchor, head } : null;
      const serialised = JSON.stringify(cursor);
      const now = Date.now();
      if (serialised === reported.cursor && now - reported.at < HEARTBEAT_MS) return undefined;
      reported = { cursor: serialised, at: now };
      return cursor;
    }

    async function check() {
      if (checking || window.document.hidden) return;
      checking = true;
      try {
        const update = await api<DocumentUpdate>(`${path}/sync`, {
          method: "POST",
          body: { knownVersion: autosave.currentVersion, cursor: cursorToReport() },
          actingUser: user.id,
        });
        if (!active) return;
        if (!autosave.hasUnsavedChanges && update.version >= autosave.currentVersion) {
          // Skipped while there are local edits. Saving those merges both sides.
          showUpdate(update);
        }
        show(update.collaborators);
      } catch (error) {
        if (active && error instanceof ApiError && error.status >= 400 && error.status < 500) {
          show([]);
          setStatus({ state: "stopped", message: error.message });
        }
      } finally {
        checking = false;
      }
    }

    void check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    window.document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      clearInterval(timer);
      window.document.removeEventListener("visibilitychange", check);
    };
  }, [autosave, canEdit, editor, lostAccess, path, showUpdate, user.id]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (autosave.hasUnsavedChanges) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      void autosave.flush();
    };
  }, [autosave]);

  useEffect(() => {
    const key = `import:${initial.id}`;
    const warnings = sessionStorage.getItem(key);
    if (!warnings) return;
    setNotice(`Imported with changes. ${warnings}`);
    return () => sessionStorage.removeItem(key);
  }, [initial.id]);

  function saveTitle() {
    if (title === savedTitle.current) return;
    titleSave.current = api<{ title: string }>(path, {
      method: "PATCH",
      body: { title },
      actingUser: user.id,
    })
      .then(
        (saved) => {
          savedTitle.current = saved.title;
          setTitle(saved.title);
        },
        (error) => {
          setTitle(savedTitle.current);
          setNotice(`Couldn't rename the document. ${messageOf(error)}`);
        },
      )
      .finally(() => {
        titleSave.current = null;
      });
  }

  async function leave(event: MouseEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return; // opens in a new tab
    event.preventDefault();
    await titleSave.current;
    const saved = await autosave.flush();
    if (saved || window.confirm("Your latest changes aren't saved. Leave anyway?")) {
      router.push("/");
    }
  }

  async function keepTheirs() {
    try {
      showUpdate(await api<DocumentDetail>(path, { actingUser: user.id }));
    } catch (error) {
      setNotice(messageOf(error));
    }
  }

  return (
    <div className="editor-page">
      <title>{`${title || "Untitled document"} · Ajaia Docs`}</title>
      <div className="editor-chrome">
        <header className="editor-header">
          <Link href="/" className="home-link" aria-label="Back to documents" onClick={leave}>
            <LogoMark size={38} />
          </Link>
          <div className="title-area">
            <div className="title-row">
              <input
                id="document-title"
                className="title-input"
                aria-label="Document title"
                value={title}
                maxLength={200}
                readOnly={!canEdit || lostAccess}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={saveTitle}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    // Tiptap's own focus command waits a frame, so a quick first letter would land in the title.
                    editor?.commands.setTextSelection(0);
                    editor?.view.focus();
                  }
                }}
              />
              {canEdit && (
                <span className={`save-status ${status.state}`} role="status">
                  <StatusIcon size={17} aria-hidden="true" />
                  {STATUS_LABELS[status.state]}
                </span>
              )}
            </div>
            <div className="title-meta">
              <RoleBadge role={role} />
              {role !== "owner" && <span className="muted">Shared by {initial.owner.name}</span>}
            </div>
          </div>
          {collaborators.length > 0 && (
            <ul className="collaborators" aria-label="Also here now">
              {collaborators.map(({ user: person }) => (
                <li key={person.id} title={person.name} style={{ borderColor: person.color }}>
                  <Avatar user={person} />
                  <span className="visually-hidden">{person.name}</span>
                </li>
              ))}
            </ul>
          )}
          {role === "owner" && (
            <button className="button share" onClick={() => setSharing(true)}>
              <UserPlus size={18} aria-hidden="true" />
              Share
            </button>
          )}
          <Avatar user={user} />
        </header>

        {canEdit && editor && <Toolbar editor={editor} />}

        {status.state === "conflict" && (
          <div className="banner warning" role="alert">
            <p>{status.message} Choose which version to keep.</p>
            <button className="button" onClick={keepTheirs}>
              Use their version
            </button>
            <button className="button" onClick={() => autosave.overwrite(status.currentVersion)}>
              Keep mine
            </button>
          </div>
        )}
        {status.state === "stopped" && (
          <div className="banner warning" role="alert">
            <p>
              {status.message}
              {autosave.hasUnsavedChanges && " Copy any unsaved text before you reload."}
            </p>
            <button className="button" onClick={() => window.location.reload()}>
              Reload page
            </button>
          </div>
        )}
        {status.state === "retrying" && (
          <div className="banner warning" role="alert">
            <p>{status.message} Keep this page open, and your changes will be saved.</p>
          </div>
        )}
        {notice && (
          <div className="banner" role="status">
            <p>{notice}</p>
            <button className="button" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        )}
      </div>

      <main className="page">
        <EditorContent editor={editor} />
      </main>

      {sharing && (
        <ShareDialog
          documentId={initial.id}
          title={title}
          owner={initial.owner}
          people={people}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}
