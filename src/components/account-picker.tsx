"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "@/lib/api-client";
import type { User } from "@/lib/types";
import { Avatar } from "./avatar";

export function AccountPicker({ users }: { users: User[] }) {
  const router = useRouter();
  const [signingIn, setSigningIn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(userId: string) {
    setSigningIn(userId);
    setError(null);
    try {
      await api("/session", { method: "POST", body: { userId } });
      router.push("/");
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
      setSigningIn(null);
    }
  }

  return (
    <>
      <ul className="accounts">
        {users.map((user) => (
          <li key={user.id}>
            <button onClick={() => signIn(user.id)} disabled={signingIn !== null}>
              <Avatar user={user} />
              <span>
                <strong>{user.name}</strong>
                <span className="muted">{signingIn === user.id ? "Signing in…" : user.email}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
