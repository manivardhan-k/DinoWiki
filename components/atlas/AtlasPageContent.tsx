import * as React from "react";
import type {} from "react/canary";

export const atlasPageTransition = "atlas-page-transition";

const crossfade = { [atlasPageTransition]: "atlas-page-fade", default: "none" };

export function AtlasPageContent({ children, className }: { children: React.ReactNode; className: string }) {
  const content = <main className={className} id="main-content" tabIndex={-1}>{children}</main>;
  const { ViewTransition } = React;

  // Next's app router provides ViewTransition. The component can also render with stable React.
  return ViewTransition ? (
    <ViewTransition default="none" enter={crossfade} exit={crossfade}>{content}</ViewTransition>
  ) : content;
}
