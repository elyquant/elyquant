"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND } from "@/config/brand";
import { NAV } from "@/config/nav";
import { CaBox } from "@/components/site/CaCopy";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { Mark } from "@/components/site/Mark";
import { NavWallet } from "@/components/wallet/WalletButton";

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="hdr">
      <div className="wrap">
        <div className="hdr-bar">
          <Link href="/" className="brand" aria-label={`${BRAND.name} home`}>
            <Mark size={22} />
            <span className="wordmark">{BRAND.name}</span>
          </Link>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href || path.startsWith(`${n.href}/`) || (n.href === "/rounds" && path.startsWith("/round/")) ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="hdr-tools">
            <CaBox compact className="hdr-ca" testid="ca-header" />
            <NavWallet />
            <button type="button" className="menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-btn">
              {open ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
            </button>
          </div>
        </div>
        <div className={`drawer ${open ? "open" : ""}`} aria-hidden={!open}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} tabIndex={open ? 0 : -1}>
              {n.label}
            </Link>
          ))}
          <div style={{ marginTop: 16 }}>
            <CaBox testid="ca-drawer" />
          </div>
        </div>
      </div>
    </header>
  );
}
