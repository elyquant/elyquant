"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide motion that needs JavaScript. Loops (grain, pulse, ring) are CSS keyframes.
 *   [data-reveal]   rises once in view (.in); --delay staggers siblings; the .sheet rises over the sky the same way
 *   .statement .w   words light one by one as the statement scrolls through the view (scrubbed both ways)
 *   .hdr            gets .scrolled (frosted pill) after 24 px
 *   .btn            the mint fill grows from the pointer (--x/--y)
 * Everything is visible by default: hidden start states apply only under html.motion, which MOTION_BOOT sets before paint
 * (and removes again if this script never starts). With prefers-reduced-motion nothing moves. A hidden tab shows everything.
 */

const SEL = "[data-reveal]";

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __nvMotion?: boolean }).__nvMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const header = document.querySelector<HTMLElement>(".hdr");
    const onScrollHeader = () => header?.classList.toggle("scrolled", window.scrollY > 24);
    window.addEventListener("scroll", onScrollHeader, { passive: true });
    onScrollHeader();

    const onPointer = (e: PointerEvent) => {
      const b = (e.target as HTMLElement | null)?.closest?.(".btn") as HTMLElement | null;
      if (!b) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty("--x", `${e.clientX - r.left}px`);
      b.style.setProperty("--y", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointerover", onPointer);
    document.addEventListener("pointermove", onPointer, { passive: true });

    if (reduced) {
      root.classList.remove("motion");
      return () => {
        window.removeEventListener("scroll", onScrollHeader);
        document.removeEventListener("pointerover", onPointer);
        document.removeEventListener("pointermove", onPointer);
      };
    }
    root.classList.add("motion");

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          e.target.classList.add("in");
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.04 },
    );
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.matches(SEL) && !watched.has(n)) {
            watched.add(n);
            io.observe(n);
          }
          observe(n);
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    const onScroll = () => {
      const vh = window.innerHeight || 800;
      document.querySelectorAll<HTMLElement>(".statement").forEach((s) => {
        const r = s.getBoundingClientRect();
        const k = Math.min(1, Math.max(0, (vh * 0.9 - r.top) / (vh * 0.6)));
        const words = s.querySelectorAll<HTMLElement>(".w");
        const lit = Math.round(k * words.length);
        words.forEach((w, i) => w.classList.toggle("on", i < lit));
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
      document.querySelectorAll<HTMLElement>(".statement .w").forEach((w) => w.classList.add("on"));
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScrollHeader);
      document.removeEventListener("visibilitychange", onHide);
      document.removeEventListener("pointerover", onPointer);
      document.removeEventListener("pointermove", onPointer);
    };
  }, [path]);

  return null;
}
