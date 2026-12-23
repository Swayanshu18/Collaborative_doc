import { redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { listDocuments } from "@/lib/documents";
import { currentUser } from "@/lib/session";

export const metadata = { title: "Documents · Ajaia Docs" };

export default async function HomePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return <Dashboard user={user} documents={await listDocuments(user.id)} />;
}
