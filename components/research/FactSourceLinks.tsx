import { Fragment } from "react";
import type { FactSource } from "../../lib/content/dino-facts";

export function FactSourceLinks({ sources }: { sources: FactSource[] }) {
  const links = sources.filter((link, i) => sources.findIndex(other => other.href === link.href) === i);
  return links.map((source, index) => (
    <Fragment key={source.href}>
      {index > 0 && " · "}
      <a href={source.href}>{source.label}</a>
    </Fragment>
  ));
}
