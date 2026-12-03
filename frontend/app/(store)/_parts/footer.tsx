"use client";

import { toast } from "@heroui/react";
import Link from "next/link";
import { INSTAGRAM_URL, NEWSLETTER } from "./catalog";
import { Wordmark } from "./wordmark";
import { FRAGRANCES } from "./links";

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "About Aironé",
    links: [
      { label: "Our story", href: "/#about" },
      { label: "The System", href: "/#system" },
      { label: "Fragrances", href: FRAGRANCES },
      { label: "Subscription", href: "/#subscription" },
    ],
  },
  {
    title: "Client care",
    links: [
      { label: "Order status", href: "/sign-in" },
      { label: "Shipping", href: "/#subscription" },
      { label: "Your account", href: "/sign-in" },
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
                  <Link href={link.href} className="hover:text-[var(--lab-ink)] hover:underline">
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
              toast("Thank you.", { description: "Draft: the list is not connected yet." });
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
        <Wordmark tone="ink" height={12} />
        <p className="lab-type text-[11px] text-[var(--lab-grey)]">© Aironé</p>
      </div>
    </footer>
  );
}
