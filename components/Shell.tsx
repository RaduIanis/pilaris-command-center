"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { IconChat, IconClips, IconOverview, IconSchedule } from "./icons";

const NAV = [
  { href: "/", label: "Overview", Icon: IconOverview },
  { href: "/clips", label: "Clips", Icon: IconClips },
  { href: "/schedule", label: "Schedule", Icon: IconSchedule },
  { href: "/chat", label: "Chat", Icon: IconChat },
];

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";

  return (
    <div className="min-h-dvh bg-ink">
      <aside className="fixed left-0 top-0 z-20 hidden h-dvh w-[236px] flex-col border-r border-line px-6 py-7 md:flex">
        <Link href="/" className="block">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 bg-lime" />
            <span className="text-[15px] font-semibold tracking-[0.18em]">PILARIS</span>
          </div>
          <div className="label mt-2 pl-4 text-[9px] tracking-[0.2em] text-muted">
            Command center
          </div>
        </Link>

        <nav className="mt-10 flex flex-col gap-1">
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-[10px] text-[14px] transition-colors ${
                  active ? "bg-[#181a12] text-[#f2f2f4]" : "text-muted hover:text-soft"
                }`}
              >
                <Icon className={active ? "text-lime" : "text-muted"} />
                {label}
                {active ? <span className="ml-auto h-1 w-1 rounded-full bg-lime" /> : null}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto">
          <div className="mb-3 border-t border-line pt-4">
            <div className="label mb-1">Signed in</div>
            <div className="text-[13px] text-soft">Owner · Android</div>
          </div>
          <form action="/api/logout" method="post">
            <button
              type="submit"
              className="text-[12px] text-muted transition-colors hover:text-soft"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="md:pl-[236px]">
        <div className="flex items-center justify-between px-5 pb-2 pt-5 md:hidden">
          <Link href="/" className="flex items-center gap-2">
            <span className="h-2 w-2 bg-lime" />
            <span className="text-[13px] font-semibold tracking-[0.18em]">PILARIS</span>
          </Link>
          <form action="/api/logout" method="post">
            <button type="submit" className="label text-[10px]">
              Sign out
            </button>
          </form>
        </div>

        <main className="mx-auto w-full max-w-[1060px] px-5 pb-28 pt-4 md:px-10 md:pb-16 md:pt-10">
          {children}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink md:hidden">
        <div className="grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex flex-col items-center gap-[6px] py-3 text-[10px] uppercase tracking-[0.1em] ${
                  active ? "text-lime" : "text-muted"
                }`}
              >
                <Icon size={19} />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
