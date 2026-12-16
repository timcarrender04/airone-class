"use client";

import { toast } from "@heroui/react";
import Link from "next/link";
import { INSTAGRAM_URL, NEWSLETTER } from "./catalog";
import { Wordmark } from "./wordmark";
import { FRAGRANCES, goHome, openHomeHash } from "./links";

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "About Aironé",
    links: [
      { label: "Our story", href: "/#about" },
      { label: "The System", href: "/#system" },
      { label: "Fragrances", href: FRAGRANCES },
      { label: "Subscription", href: "/#oils" },
    ],
  },
  {
    title: "Client care",
    links: [
      { label: "Order status", href: "/account" },
      { label: "Shipping", href: "/#oils" },
      { label: "Your account", href: "/account" },
      { label: "Create an account", href: "/sign-up" },
      { label: "Your refills", href: "/account/refills" },
    ],
  },
  {
    title: "Follow",
    links: [{ label: "Instagram", href: INSTAGRAM_URL }],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-[var(--lab-rule)] bg-white">
      <div className="lab-gutter mx-auto grid max-w-6xl gap-10 py-12 md:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.4fr)]">
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <p className="lab-title text-[13px]">{col.title}</p>
            <ul className="mt-4 flex flex-col gap-2 text-[13px] text-[var(--lab-grey)]">
              {col.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="hover:text-[var(--lab-ink)] hover:underline"
                    onClick={(e) => {
                      if (link.href.startsWith("/#")) openHomeHash(e, link.href.slice(1));
                    }}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div>
          <p className="lab-title text-[13px]">Join the list</p>
          <p className="lab-type mt-4 text-[12px] leading-relaxed text-[var(--lab-grey)]">{NEWSLETTER.body}</p>
          <form
            className="mt-4 flex border border-[var(--lab-rule-strong)] bg-white"
            onSubmit={(e) => {
              e.preventDefault();
              toast("Thank you.", { description: "The list is not open yet." });
              e.currentTarget.reset();
            }}
          >
            <label htmlFor="lab-newsletter" className="sr-only">Email</label>
            <input
              id="lab-newsletter"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="lab-type h-10 min-w-0 flex-1 bg-transparent px-3 text-[13px] outline-none"
            />
            <button type="submit" className="lab-btn h-10">Sign up</button>
          </form>
        </div>
      </div>
      <div className="lab-gutter mx-auto flex max-w-6xl items-center justify-between gap-4 border-t border-[var(--lab-rule)] py-5">
        <Link href="/" aria-label="Aironé home" onClick={goHome}>
          <Wordmark tone="ink" height={12} />
        </Link>
        <p className="lab-type text-[11px] text-[var(--lab-grey)]">© Aironé</p>
      </div>
    </footer>
  );
}
