"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { currentAccount } from "./api";
import { SYSTEMS } from "./catalog";
import { Wordmark } from "./wordmark";
import { useShop } from "./shop";
import { FRAGRANCES, goHome, openHomeHash } from "./links";

const ANNOUNCEMENTS = [
  "Three items or more, and 15% comes off the order.",
  "Orders of $150 or more ship free. Returns within 30 days.",
];

const OIL = [
  {
    label: "Boutique",
    href: "/#oils-boutique",
    detail: "Distinctive fragrances, composed for the room.",
  },
  {
    label: "Essentials",
    href: "/#oils-essentials",
    detail: "Familiar scents from hotels and hospitality.",
  },
];

const DISCOVERY = [
  {
    label: "Boutique Discovery Set",
    href: "/#discovery",
    detail: "The boutique fragrances, in vials. Coming soon.",
  },
  {
    label: "Essential Discovery Set",
    href: "/#discovery",
    detail: "The essential fragrances, in vials. Coming soon.",
  },
];

type Section = "oil" | "diffusers" | "discovery";

function Icon({ path, label }: { path: string; label?: string }) {
  return (
    <svg aria-hidden={!label} aria-label={label} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d={path} />
    </svg>
  );
}

const ICONS = {
  search: "M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm5.3-2.2L21 21",
  account: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm-8 9c.8-4 4-6 8-6s7.2 2 8 6",
  bag: "M5 8h14l-1 13H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
};

export function Header({ query = "" }: { query?: string }) {
  const { count, setBagOpen } = useShop();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState<Section | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notice, setNotice] = useState(0);
  const [accountHref, setAccountHref] = useState("/sign-in");
  const headerRef = useRef<HTMLElement>(null);
  const pathRef = useRef(pathname);

  useEffect(() => {
    const id = window.setInterval(() => setNotice((n) => (n + 1) % ANNOUNCEMENTS.length), 6000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    void currentAccount().then((user) => setAccountHref(user ? "/account" : "/sign-in"));
  }, []);

  useEffect(() => {
    if (pathRef.current === pathname) return;
    pathRef.current = pathname;
    setMenuOpen(false);
    setSection(null);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSection(null);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
        setSection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
    setSection(null);
  }

  function toggleSection(next: Section) {
    setSection((current) => (current === next ? null : next));
  }

  return (
    <>
      <div className="lab-type flex items-center justify-center bg-[#4a4844] px-4 py-2 text-center text-[12px] leading-snug text-white">
        <p suppressHydrationWarning className="w-full min-w-0 max-w-3xl">{ANNOUNCEMENTS[notice]}</p>
      </div>

      <header ref={headerRef} className="sticky top-0 z-40 bg-white">
        <div className="relative flex h-14 items-center border-b border-[var(--lab-rule)]">
          <button
            type="button"
            className="flex h-14 w-14 shrink-0 items-center justify-center hover:bg-[var(--lab-ground)]"
            aria-label={menuOpen ? "Close menu" : "Menu"}
            aria-expanded={menuOpen}
            aria-controls="lab-menu"
            onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
          >
            <Icon path={menuOpen ? ICONS.close : ICONS.menu} />
          </button>

          <Link href="/" aria-label="Aironé home" className="absolute left-1/2 -translate-x-1/2" onClick={(e) => { closeMenu(); goHome(e); }}>
            <Wordmark tone="ink" height={16} />
          </Link>

          <div className="ml-auto flex h-full items-center">
            <form action={FRAGRANCES} role="search" className="hidden h-full items-center gap-2 border-l border-[var(--lab-rule)] px-4 lg:flex">
              <Icon path={ICONS.search} />
              <label htmlFor="lab-search" className="sr-only">Search</label>
              <input
                id="lab-search"
                name="q"
                defaultValue={query}
                placeholder="Search scents, notes, rooms"
                className="lab-type h-full w-36 bg-transparent text-[13px] outline-none placeholder:text-[#a5a39d] lg:w-52"
              />
            </form>
            <button
              type="button"
              className="flex h-full items-center border-l border-[var(--lab-rule)] px-3 hover:bg-[var(--lab-ground)] lg:hidden"
              aria-label="Search"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((open) => !open)}
            >
              <Icon path={ICONS.search} />
            </button>
            <Link
              href={accountHref}
              aria-label="Account"
              className="flex h-full items-center border-l border-[var(--lab-rule)] px-3 hover:bg-[var(--lab-ground)] sm:px-4"
            >
              <Icon path={ICONS.account} />
            </Link>
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              aria-label={`Bag, ${count} ${count === 1 ? "item" : "items"}`}
              className="lab-type relative flex h-full items-center gap-2 border-l border-[var(--lab-rule)] px-3 text-[13px] hover:bg-[var(--lab-ground)] sm:px-4 md:px-8"
            >
              <Icon path={ICONS.bag} />
              <span className="hidden sm:inline">({count})</span>
              {count > 0 && (
                <span className="absolute top-2.5 right-1.5 flex h-4 min-w-4 items-center justify-center bg-[var(--lab-ink)] px-1 text-[10px] leading-none text-white sm:hidden">
                  {count}
                </span>
              )}
            </button>
          </div>
        </div>

        {searchOpen && (
          <form action={FRAGRANCES} role="search" className="flex h-12 items-center gap-3 border-b border-[var(--lab-rule)] px-4 lg:hidden">
            <Icon path={ICONS.search} />
            <label htmlFor="lab-search-narrow" className="sr-only">Search</label>
            <input
              id="lab-search-narrow"
              name="q"
              defaultValue={query}
              placeholder="Search scents, notes, rooms"
              autoFocus
              className="lab-type h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#a5a39d]"
            />
          </form>
        )}

        {menuOpen && (
          <nav id="lab-menu" aria-label="Main" className="absolute top-full left-0 z-40 w-full max-w-sm border-r border-b border-[var(--lab-rule)] bg-white shadow-[0_24px_40px_-24px_#14110d40]">
            <SectionButton label="Diffuser Oils" open={section === "oil"} onClick={() => toggleSection("oil")} />
            {section === "oil" && (
              <ul className="border-b border-[var(--lab-rule)]">
                {OIL.map((line) => (
                  <li key={line.label}>
                    <Link
                      href={line.href}
                      className="block px-6 py-3 hover:bg-[var(--lab-ground)]"
                      onClick={(e) => {
                        const staying = window.location.pathname === "/";
                        openHomeHash(e, line.href.slice(1));
                        if (staying) closeMenu();
                      }}
                    >
                      <span className="lab-nav text-[12px]">{line.label}</span>
                      <span className="lab-type mt-1 block text-[13px] text-[var(--lab-grey)]">{line.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <SectionButton label="Diffusers" open={section === "diffusers"} onClick={() => toggleSection("diffusers")} />
            {section === "diffusers" && (
              <ul className="border-b border-[var(--lab-rule)]">
                {SYSTEMS.map((system) => (
                  <li key={system.id}>
                    <Link
                      href={`/#system-${system.id}`}
                      className="lab-nav block px-6 py-3 text-[12px] hover:bg-[var(--lab-ground)]"
                      onClick={(e) => {
                        const staying = window.location.pathname === "/";
                        openHomeHash(e, `#system-${system.id}`);
                        if (staying) closeMenu();
                      }}
                    >
                      {system.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <SectionButton label="Discovery Set" open={section === "discovery"} onClick={() => toggleSection("discovery")} />
            {section === "discovery" && (
              <ul className="border-b border-[var(--lab-rule)]">
                {DISCOVERY.map((set) => (
                  <li key={set.label}>
                    <Link
                      href={set.href}
                      className="block px-6 py-3 hover:bg-[var(--lab-ground)]"
                      onClick={(e) => {
                        const staying = window.location.pathname === "/";
                        openHomeHash(e, set.href.slice(1));
                        if (staying) closeMenu();
                      }}
                    >
                      <span className="lab-nav text-[12px]">{set.label}</span>
                      <span className="lab-type mt-1 block text-[13px] text-[var(--lab-grey)]">{set.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </nav>
        )}
      </header>
    </>
  );
}

function SectionButton({ label, open, onClick }: { label: string; open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="lab-nav flex w-full items-center justify-between border-b border-[var(--lab-rule)] px-5 py-4 text-left text-[13px] hover:bg-[var(--lab-ground)]"
      aria-expanded={open}
      onClick={onClick}
    >
      {label}
      <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={open ? "rotate-180" : undefined}>
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}
