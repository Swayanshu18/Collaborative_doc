import { AccountPicker } from "@/components/account-picker";
import { Logo } from "@/components/logo";
import { listUsers } from "@/lib/session";

export const metadata = { title: "Sign in · Ajaia Docs" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  return (
    <main className="login">
      <Logo />
      <h1>Choose an account</h1>
      <p className="muted">
        These are demo accounts with no passwords. Switch between them to see sharing from each
        side.
      </p>
      <AccountPicker users={await listUsers()} />
    </main>
  );
}
