"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="message-page">
      <h1>This page couldn&apos;t load</h1>
      <p className="muted">Your saved documents aren&apos;t affected.</p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
