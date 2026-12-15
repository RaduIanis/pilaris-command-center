"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { ChatMessage } from "@/lib/types";
import { CommandBar, type CommandClip } from "./CommandBar";
import { IconChat, IconClips, IconOverview, IconSchedule } from "./icons";
import { OdometerNumber } from "./OdometerNumber";

const NAV = [
  { href: "/", label: "Overview", Icon: IconOverview },
  { href: "/clips", label: "Clips", Icon: IconClips },
  { href: "/schedule", label: "Schedule", Icon: IconSchedule },
  { href: "/chat", label: "Chat", Icon: IconChat },
];

const SEEN_KEY = "pilaris_chat_seen";
const SEEN_EVENT = "pilaris-chat-seen";
const UNREAD_POLL_MS = 15000;

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function Shell({ children, clips }: { children: ReactNode; clips: CommandClip[] }) {
  const pathname = usePathname() ?? "/";
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const onChat = pathname.startsWith("/chat");

  // Unread badge: count Buffy replies newer than the last chat message the owner has seen.
  useEffect(() => {
    if (onChat) {
      setUnread(0);
      return;
    }
    let cancelled = false;
    const check = async () => {
      let seen = 0;
      try {
        const raw = Number(window.localStorage.getItem(SEEN_KEY) ?? "0");
        seen = Number.isFinite(raw) && raw > 0 ? raw : 0;
      } catch {
        seen = 0;
      }
      try {
        const response = await fetch(`/api/chat?after=${seen}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { messages: ChatMessage[] };
        if (cancelled) return;
        setUnread(data.messages.filter((message) => message.role === "buffy").length);
      } catch {
        /* the next poll will retry */
      }
    };
    void check();
    const timer = window.setInterval(check, UNREAD_POLL_MS);
    const onSeen = () => setUnread(0);
    window.addEventListener(SEEN_EVENT, onSeen);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(SEEN_EVENT, onSeen);
    };
  }, [onChat, pathname]);

  function openPalette() {
    setPaletteOpen(true);
  }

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

        <button
          type="button"
          onClick={openPalette}
          className="mt-8 flex items-center gap-2 rounded-xl border border-line px-3 py-[9px] text-left text-[12px] text-muted transition-colors hover:border-[#33333d] hover:text-soft"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="7" cy="7" r="4.8" />
            <path d="M10.6 10.6L14 14" />
          </svg>
          <span className="flex-1">Search</span>
          <span className="tnum text-[10px] text-muted">⌘K</span>
        </button>

        <nav className="mt-5 flex flex-col gap-1">
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            const showBadge = href === "/chat" && unread > 0;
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
                {showBadge ? (
                  <span
                    className="tnum ml-auto min-w-[18px] rounded-full bg-lime px-[5px] py-[1px] text-center text-[10px] font-semibold leading-[16px] text-ink"
                    aria-label={`${unread} unread replies`}
                  >
                    {unread > 9 ? "9+" : <OdometerNumber value={unread} />}
                  </span>
                ) : null}
                {active ? (
                  <span className={`${showBadge ? "" : "ml-auto"} h-1 w-1 rounded-full bg-lime`} />
                ) : null}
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
          <div className="flex items-center gap-4">
            <button type="button" onClick={openPalette} className="label text-[10px]">
              Search
            </button>
            <form action="/api/logout" method="post">
              <button type="submit" className="label text-[10px]">
                Sign out
              </button>
            </form>
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1060px] px-5 pb-28 pt-4 md:px-10 md:pb-16 md:pt-10">
          {children}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink md:hidden">
        <div className="grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            const showBadge = href === "/chat" && unread > 0;
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex flex-col items-center gap-[6px] py-3 text-[10px] uppercase tracking-[0.1em] ${
                  active ? "text-lime" : "text-muted"
                }`}
              >
                <span className="relative">
                  <Icon size={19} />
                  {showBadge ? (
                    <span className="absolute -right-[9px] -top-[4px] h-[7px] w-[7px] rounded-full bg-lime" />
                  ) : null}
                </span>
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

      <CommandBar open={paletteOpen} onOpenChange={setPaletteOpen} clips={clips} />
    </div>
  );
}
