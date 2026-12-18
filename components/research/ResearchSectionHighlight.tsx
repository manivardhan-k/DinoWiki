"use client";

import { useEffect } from "react";

export function ResearchSectionHighlight() {
  useEffect(() => {
    // Native fragment navigation handles new targets. Replay the outline when the hash is already active.
    function replayOnRepeatedJump(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link?.hash || link.href !== window.location.href || (link.target && link.target !== "_self")) return;

      const highlight = document.querySelector(":target")?.getAnimations().find(animation =>
        animation instanceof CSSAnimation && animation.animationName === "research-section-highlight");
      if (highlight) {
        highlight.currentTime = 0;
        highlight.play();
      }
    }

    document.addEventListener("click", replayOnRepeatedJump);
    return () => document.removeEventListener("click", replayOnRepeatedJump);
  }, []);

  return null;
}
