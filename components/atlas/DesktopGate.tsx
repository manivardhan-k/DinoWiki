import type { ReactNode } from "react";

export function DesktopGate({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="desktop-interface">{children}</div>
      <aside className="desktop-required">
        <p className="eyebrow">Desktop field station</p>
        <h1>A wider view is required.</h1>
        <p>
          DinoWiki’s reconstruction workspace is designed for screens at least 1024 pixels wide.
          Reopen this page on a laptop or desktop to examine the specimen and its evidence together.
        </p>
      </aside>
    </>
  );
}
