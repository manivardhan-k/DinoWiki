import type { ReactNode } from "react";

export function AtlasPageContent({ children, className }: { children: ReactNode; className: string }) {
  return <main className={className} id="main-content" tabIndex={-1}>{children}</main>;
}
