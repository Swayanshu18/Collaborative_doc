"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, messageOf } from "@/lib/api-client";
import type { Share, ShareRole, User } from "@/lib/types";
import { Avatar } from "./avatar";

type Props = {
  documentId: string;
  title: string;
  owner: User;
  people: User[];
  onClose: () => void;
};

export function ShareDialog({ documentId, title, owner, people, onClose }: Props) {
  const path = `/documents/${documentId}/shares`;
  const dialog = useRef<HTMLDialogElement>(null);
  const [shares, setShares] = useState<Share[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    api<Share[]>(path).then(setShares, (cause) => setError(messageOf(cause)));
  }, [path]);

  async function run(action: () => Promise<Share[]>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      setShares(await action());
      return true;
    } catch (cause) {
      setError(messageOf(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const grant = (body: { email: string; role: ShareRole }) =>
    run(() => api<Share[]>(path, { method: "POST", body }));

  const revoke = (userId: string) =>
    run(async () => {
      await api(`${path}/${userId}`, { method: "DELETE" });
      return api<Share[]>(path);
    });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await grant({ email, role })) setEmail("");
  }

  const sharedIds = new Set(shares?.map((share) => share.user.id));
  const suggestions = people.filter((person) => !sharedIds.has(person.id));

  return (
    <dialog ref={dialog} className="share-dialog" aria-labelledby="share-title" onClose={onClose}>
      <header>
        <h2 id="share-title">Share &ldquo;{title || "Untitled document"}&rdquo;</h2>
        <button className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}>
          <X size={19} aria-hidden="true" />
        </button>
      </header>

      <form onSubmit={submit}>
        <label className="email-field">
          Email
          <input
            type="email"
            required
            autoFocus
            list="share-people"
            placeholder="name@ajaia.test"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <datalist id="share-people">
          {suggestions.map((person) => (
            <option key={person.id} value={person.email}>
              {person.name}
            </option>
          ))}
        </datalist>
        <label>
          Access
          <select value={role} onChange={(event) => setRole(event.target.value as ShareRole)}>
            <option value="editor">Can edit</option>
            <option value="viewer">View only</option>
          </select>
        </label>
        <button className="button primary" disabled={busy}>
          Share
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <h3>People with access</h3>
      <ul className="people">
        <li>
          <Avatar user={owner} />
          <span className="person">
            <strong>{owner.name}</strong>
            <span className="muted">{owner.email}</span>
          </span>
          <span className="muted">Owner</span>
        </li>
        {shares?.map(({ user, role: current }) => (
          <li key={user.id}>
            <Avatar user={user} />
            <span className="person">
              <strong>{user.name}</strong>
              <span className="muted">{user.email}</span>
            </span>
            <select
              aria-label={`Access for ${user.name}`}
              value={current}
              disabled={busy}
              onChange={(event) =>
                grant({ email: user.email, role: event.target.value as ShareRole })
              }
            >
              <option value="editor">Can edit</option>
              <option value="viewer">View only</option>
            </select>
            <button
              className="icon-button"
              aria-label={`Remove ${user.name}`}
              disabled={busy}
              onClick={() => revoke(user.id)}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
