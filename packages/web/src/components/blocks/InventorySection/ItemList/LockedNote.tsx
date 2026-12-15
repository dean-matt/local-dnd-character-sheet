import { Lock } from "lucide-react";
import type { ReactNode } from "react";

/** A locked row's reason, after a lock. */
export function LockedNote({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-label text-secondary">
      <Lock aria-hidden="true" size={11} />
      {children}
    </span>
  );
}
