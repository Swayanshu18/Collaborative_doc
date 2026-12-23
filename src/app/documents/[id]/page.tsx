import { notFound, redirect } from "next/navigation";
import { DocumentEditor } from "@/components/document-editor";
import { getDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { currentUser, listUsers } from "@/lib/session";

type Props = { params: Promise<{ id: string }> };

export default async function DocumentPage({ params }: Props) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const document = await getDocument(user.id, id).catch((error) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  const people = (await listUsers()).filter((person) => person.id !== document.owner.id);

  return <DocumentEditor key={document.id} document={document} user={user} people={people} />;
}
