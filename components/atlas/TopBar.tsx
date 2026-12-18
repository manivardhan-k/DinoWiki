"use client";

import { Search } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { brand } from "../../config/brand";
import type { SearchTaxon } from "../../lib/content/schemas";
import { atlasPageTransition } from "./AtlasPageContent";

const SearchDialog = dynamic(() => import("../search/SearchDialog").then(module => module.SearchDialog), {
  loading: () => <span role="status">Loading search…</span>,
});

type CurrentPage = "dinosaurs" | "methodology";
const subscribe = () => () => {};
const browserReady = () => true;
const serverReady = () => false;

export function TopBar({ taxa, current }: { taxa: SearchTaxon[]; current?: CurrentPage }) {
  const [searchOpen, setSearchOpen] = useState(false);
  // The server-rendered button should not accept clicks until search can open.
  const ready = useSyncExternalStore(subscribe, browserReady, serverReady);

  useEffect(() => {
    function openWithShortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || searchOpen) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      setSearchOpen(true);
    }
    document.addEventListener("keydown", openWithShortcut);
    return () => document.removeEventListener("keydown", openWithShortcut);
  }, [searchOpen]);

  return (
    <>
      <header className="site-header">
        <div className="top-bar">
          <Link aria-label={`${brand.name} home`} className="wordmark" href="/" translate="no">{brand.name}</Link>
          <nav aria-label="Main navigation" className="top-bar__nav">
            {current === "dinosaurs" ? (
              <a aria-current="page" href="#dinosaur-index">Dinosaurs</a>
            ) : (
              <Link href="/#dinosaur-index" transitionTypes={current === "methodology" ? [atlasPageTransition] : undefined}>
                Dinosaurs
              </Link>
            )}
            <Link
              aria-current={current === "methodology" ? "page" : undefined}
              href="/methodology"
              transitionTypes={current === "dinosaurs" ? [atlasPageTransition] : undefined}
            >
              Methodology
            </Link>
          </nav>
          <button
            aria-haspopup="dialog"
            aria-keyshortcuts="/"
            className="search-trigger"
            disabled={!ready}
            onClick={() => setSearchOpen(true)}
            type="button"
          >
            <Search aria-hidden="true" size={18} strokeWidth={1.75} />
            <span>Search dinosaurs</span>
            <kbd aria-hidden="true">/</kbd>
          </button>
        </div>
      </header>
      {searchOpen && <SearchDialog taxa={taxa} open onOpenChange={setSearchOpen} />}
    </>
  );
}
