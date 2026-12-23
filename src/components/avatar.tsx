import type { User } from "@/lib/types";

export function Avatar({ user }: { user: User }) {
  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .join("");
  return (
    <span className="avatar" style={{ background: user.color }} aria-hidden="true">
      {initials}
    </span>
  );
}
