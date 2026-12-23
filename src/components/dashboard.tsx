"use client";

import { FileUp, LogOut, Plus, Search, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { api, messageOf } from "@/lib/api-client";
import { IMPORT_EXTENSIONS, IMPORT_HINT, MAX_IMPORT_BYTES } from "@/lib/import-rules";
import { relativeTime } from "@/lib/relative-time";
import type { DocumentSummary, User } from "@/lib/types";
import { Avatar } from "./avatar";
import { Logo, LogoMark } from "./logo";
import { RoleBadge } from "./role-badge";

type Props = { user: User; documents: DocumentSummary[] };

export function Dashboard({ user, documents }: Props) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"creating" | "importing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");

  // Picks up documents shared, renamed or edited elsewhere.
  useEffect(() => {
    const refresh = () => {
      if (!window.document.hidden) router.refresh();
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  async function run(task: "creating" | "importing", action: () => Promise<string>) {
    setBusy(task);
    setError(null);
    try {
      router.push(`/documents/${await action()}`);
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(null);
    }
  }

  const createDocument = () =>
    run("creating", async () => (await api<{ id: string }>("/documents", { method: "POST" })).id);

  const importFile = (file: File) =>
    run("importing", async () => {
      if (file.size > MAX_IMPORT_BYTES) throw new Error("This file is over the 2 MB limit.");
      const body = new FormData();
      body.append("file", file);
      const { id, warnings } = await api<{ id: string; warnings: string[] }>("/documents/import", {
        method: "POST",
        body,
      });
      if (warnings.length > 0) sessionStorage.setItem(`import:${id}`, warnings.join(" "));
      return id;
    });

  async function remove(document: DocumentSummary) {
    const owned = document.role === "owner";
    const question = owned
      ? `Delete "${document.title}" for everyone? This can't be undone.`
      : `Remove "${document.title}" from your list? ${document.owner.name} will need to share it again to give you access.`;
    if (!window.confirm(question)) return;
    setError(null);
    try {
      const path = `/documents/${document.id}`;
      await api(owned ? path : `${path}/shares/${user.id}`, { method: "DELETE" });
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function signOut() {
    await api("/session", { method: "DELETE" }).catch(() => {});
    router.push("/login");
    router.refresh();
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) void importFile(file);
  }

  const query = search.trim().toLowerCase();
  const found = documents.filter((document) =>
    [document.title, document.excerpt, document.owner.name].some((text) =>
      text.toLowerCase().includes(query),
    ),
  );
  const owned = found.filter((document) => document.role === "owner");
  const shared = found.filter((document) => document.role !== "owner");

  return (
    <div
      className={dragging ? "dashboard dragging" : "dashboard"}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <header className="topbar">
        <Logo />
        <label className="search">
          <Search size={19} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search"
            aria-label="Search documents"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="topbar-user">
          <button className="button quiet" onClick={signOut} aria-label="Switch account">
            <LogOut size={17} aria-hidden="true" />
            <span className="wide-only">Switch account</span>
          </button>
          <span className="wide-only">{user.name}</span>
          <Avatar user={user} />
        </div>
      </header>

      <main>
        <section className="start">
          <div className="container">
            <h1>Start a new document</h1>
            <div className="start-options">
              <button className="start-card" onClick={createDocument} disabled={busy !== null}>
                <span className="sheet">
                  <Plus size={52} strokeWidth={1.75} aria-hidden="true" />
                </span>
                {busy === "creating" ? "Creating…" : "Blank document"}
              </button>
              <button
                className="start-card"
                onClick={() => fileInput.current?.click()}
                disabled={busy !== null}
              >
                <span className="sheet">
                  <FileUp size={44} strokeWidth={1.5} aria-hidden="true" />
                </span>
                {busy === "importing" ? "Importing…" : "Import file"}
              </button>
              <p className="muted import-hint">
                Import a file, or drop it anywhere on this page, to turn it into an editable
                document. {IMPORT_HINT}.
              </p>
            </div>
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label="Import file"
              accept={IMPORT_EXTENSIONS.join(",")}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = ""; // lets the same file be chosen again
                if (file) void importFile(file);
              }}
            />
          </div>
        </section>

        <div className="container">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {query && found.length === 0 ? (
            <p className="no-results">No documents match &ldquo;{search.trim()}&rdquo;.</p>
          ) : (
            <>
              <DocumentSection
                title="Owned by me"
                empty={query ? "No matches here." : "You haven't created any documents yet."}
                documents={owned}
                onRemove={remove}
              />
              <DocumentSection
                title="Shared with me"
                empty={
                  query
                    ? "No matches here."
                    : "When someone shares a document with you, it appears here."
                }
                documents={shared}
                onRemove={remove}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}

type SectionProps = {
  title: string;
  empty: string;
  documents: DocumentSummary[];
  onRemove: (document: DocumentSummary) => void;
};

function DocumentSection({ title, empty, documents, onRemove }: SectionProps) {
  return (
    <section className="documents">
      <h2>
        {title} <span className="count">{documents.length}</span>
      </h2>
      {documents.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul>
          {documents.map((document) => (
            <li key={document.id}>
              <div className="thumbnail" aria-hidden="true">
                <strong>{document.title}</strong>
                {document.excerpt}
              </div>
              <div className="card-details">
                <Link href={`/documents/${document.id}`} title={document.title}>
                  {document.title}
                </Link>
                <div className="card-access">
                  {document.role !== "owner" ? (
                    <>
                      <RoleBadge role={document.role} />
                      <span>From {document.owner.name}</span>
                    </>
                  ) : document.sharedWithCount > 0 ? (
                    <>
                      <Users size={15} aria-hidden="true" />
                      Shared with {document.sharedWithCount}
                    </>
                  ) : (
                    "Only you"
                  )}
                </div>
                <div className="card-footer">
                  <LogoMark size={20} />
                  <time dateTime={document.updatedAt} suppressHydrationWarning>
                    {relativeTime(document.updatedAt)}
                  </time>
                  <button
                    className="icon-button"
                    onClick={() => onRemove(document)}
                    aria-label={
                      document.role === "owner"
                        ? `Delete ${document.title}`
                        : `Remove ${document.title} from my list`
                    }
                  >
                    {document.role === "owner" ? (
                      <Trash2 size={17} aria-hidden="true" />
                    ) : (
                      <X size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
