"use client";

import { useState } from "react";
import Link from "next/link";
import { brand } from "../../config/brand";
import type { SearchTaxon } from "../../lib/content/schemas";
import { SearchDialog } from "../search/SearchDialog";

export function TopBar({ taxa }: { taxa: SearchTaxon[] }) {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <>
      <header className="top-bar">
        <Link aria-label={`${brand.name} home`} className="wordmark" href="/">
          <span className="wordmark__monogram" aria-hidden="true">DW</span>
          <span>
            <strong>{brand.name}</strong>
            <small>{brand.isWorkingName ? "Working title" : "Paleontology atlas"}</small>
          </span>
        </Link>
        <p className="top-bar__descriptor">{brand.descriptor}</p>
        <button
          aria-haspopup="dialog"
          className="search-trigger"
          onClick={() => setSearchOpen(true)}
          type="button"
        >
          <span>Search the index</span>
          <kbd>/</kbd>
        </button>
      </header>
      <SearchDialog taxa={taxa} open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
