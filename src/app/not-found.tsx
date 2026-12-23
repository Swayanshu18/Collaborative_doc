import Link from "next/link";

export default function NotFound() {
  return (
    <main className="message-page">
      <h1>Document not found</h1>
      <p className="muted">
        It may have been deleted, or it hasn&apos;t been shared with the account you&apos;re using.
      </p>
      <Link className="button primary" href="/">
        Go to your documents
      </Link>
    </main>
  );
}
