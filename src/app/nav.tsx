"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const LINKS = [
  ["/", "Dashboard"],
  ["/allocate", "Income"],
  ["/expenses", "Expenses"],
  ["/bills", "Bills"],
  ["/envelopes", "Envelopes"],
  ["/accounts", "Accounts"],
  ["/import", "Import"],
  ["/rules", "Rules"],
  ["/goals", "Goals"],
  ["/subscriptions", "Subscriptions"],
  ["/insights", "Insights"],
  ["/data", "Your data"],
] as const;

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    setDark(t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  function flip() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    setDark(!dark);
  }
  return (
    <button type="button" onClick={flip} className="theme-toggle" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
      <span aria-hidden>{dark ? "☀️" : "🌙"}</span>
    </button>
  );
}

export function Nav() {
  const path = usePathname();
  const active = useRef<HTMLAnchorElement>(null);

  // On a phone the link row scrolls sideways; keep the current page in view.
  useEffect(() => {
    active.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [path]);

  return (
    <header className="site-header sticky top-0 z-20">
      <nav aria-label="Main" className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5 sm:px-6">
        <span className="flex shrink-0 items-center gap-2 text-lg font-extrabold tracking-tight">
          <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-brand text-sm text-white">₹</span>
          Finance
        </span>
        <div className="flex gap-1 overflow-x-auto py-0.5 [scrollbar-width:none]">
          {LINKS.map(([href, label]) => {
            const current = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} ref={current ? active : undefined} aria-current={current ? "page" : undefined} className="nav-link">
                {label}
              </Link>
            );
          })}
        </div>
        <ThemeToggle />
      </nav>
    </header>
  );
}
