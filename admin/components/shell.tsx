"use client";

import { Button } from "@heroui/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { signOut } from "@/lib/api";
import { useStaff } from "./session";
import { Wordmark } from "./wordmark";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/orders", label: "Orders" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/inventory", label: "Inventory" },
  { href: "/customers", label: "Customers" },
  { href: "/reorder", label: "Reorder" },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export function Shell({ children }: { children: ReactNode }) {
  const staff = useStaff();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMenuOpen(false)}
            className="nav-link rounded px-3 py-2 text-[13px] transition-colors"
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      {/* Sidebar (desktop) */}
      <aside className="side hidden border-r lg:block">
        <div className="sticky top-0 flex h-screen flex-col justify-between px-4 py-6">
          <div>
            <Link href="/" className="mb-8 flex items-center gap-3 px-3">
              <Wordmark height={14} />
              <span className="eyebrow side-muted !text-[10px]">Ops</span>
            </Link>
            {nav}
          </div>
          <div className="border-t border-[var(--side-line)] px-3 pt-4">
            <p className="truncate text-[13px]">{staff.email}</p>
            <p className="eyebrow side-muted mt-0.5 !text-[10px]">{staff.role}</p>
            <Button
              size="sm"
              variant="ghost"
              className="side-muted mt-3 -ml-2"
              onPress={async () => {
                await signOut().catch(() => undefined);
                router.replace("/sign-in");
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className="side sticky top-0 z-20 flex items-center justify-between border-b px-4 py-3 lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <Wordmark height={13} />
          <span className="eyebrow side-muted !text-[10px]">Ops</span>
        </Link>
        <Button size="sm" variant="ghost" className="text-[var(--side-text)]" onPress={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
          {menuOpen ? "Close" : "Menu"}
        </Button>
      </header>
      {menuOpen && <div className="side border-b px-3 py-3 lg:hidden">{nav}</div>}

      <main className="min-w-0 px-4 py-6 sm:px-8 lg:px-10 lg:py-9">
        <div className="mx-auto max-w-[1240px]">{children}</div>
      </main>
    </div>
  );
}
