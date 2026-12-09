"use client";

import { useEffect, useRef, useState } from "react";

/*
 * A number that counts up to its value the first time it is seen, and flashes when a live value changes later. Without
 * JavaScript the server-rendered text is the final value; with reduced motion the value is shown at once.
 */
export function CountUp({ value, digits = 0, prefix = "", suffix = "", group = true, testid }: { value: number | null; digits?: number; prefix?: string; suffix?: string; group?: boolean; testid?: string }) {
  const fmt = (n: number) => `${prefix}${group ? n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) : n.toFixed(digits)}${suffix}`;
  const [anim, setAnim] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (value === null || seen || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver((en) => {
      if (!en[0]?.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const from = value * 0.6;
      const tick = (now: number) => {
        const k = Math.min(1, (now - t0) / 1100);
        const e = 1 - Math.pow(1 - k, 3);
        if (k < 1) {
          setAnim(from + (value - from) * e);
          raf = requestAnimationFrame(tick);
        } else {
          setAnim(null);
          setSeen(true);
        }
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, seen]);
  const v = anim ?? value;
  return (
    <span ref={ref} key={seen ? String(value) : "first"} className={seen ? "flash" : ""} data-testid={testid}>
      {v === null ? "—" : fmt(v)}
    </span>
  );
}
