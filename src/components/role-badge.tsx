import type { Role } from "@/lib/types";

const LABELS: Record<Role, string> = { owner: "Owner", editor: "Can edit", viewer: "View only" };

export function RoleBadge({ role }: { role: Role }) {
  return <span className={`badge ${role}`}>{LABELS[role]}</span>;
}
