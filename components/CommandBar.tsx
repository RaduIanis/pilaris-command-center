"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { copyText } from "@/lib/clipboard";
import { timeAgo } from "@/lib/format";

export type CommandClip = {
  id: string;
  hook: string;
  caption: string | null;
  format: string | null;
  posted_at: string;
};

type Item = { id: string; group: string; label: string; hint?: string; run: () => void };

const PAGES = [
  { href: "/", label: "Overview", hint: "Views, charts, top clips" },
  { href: "/clips", label: "Clips", hint: "Metric table per channel" },
  { href: "/schedule", label: "Schedule", hint: "Cron jobs" },
  { href: "/chat", label: "Chat", hint: "Thread with Buffy" },
];

export function CommandBar({
  open,
  onOpenChange,
  clips,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clips: CommandClip[];
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const noteTimer = useRef<number | null>(null);

  // Ctrl/Cmd + K opens and closes the bar from any page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    setNote(null);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    return () => {
      if (noteTimer.current) window.clearTimeout(noteTimer.current);
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const matches = (...values: Array<string | null | undefined>) =>
      !q || values.some((value) => (value ?? "").toLowerCase().includes(q));
    const list: Item[] = [];

    const close = () => onOpenChange(false);
    const flash = (text: string) => {
      setNote(text);
      if (noteTimer.current) window.clearTimeout(noteTimer.current);
      noteTimer.current = window.setTimeout(() => onOpenChange(false), 650);
    };
    const openClip = (clip: CommandClip) => {
      close();
      const url = `/clips?q=${encodeURIComponent(clip.hook)}`;
      if (pathname.startsWith("/clips")) window.location.assign(url);
      else router.push(url);
    };
    const copy = async (text: string, what: string) => {
      const ok = await copyText(text);
      if (ok) flash(`${what} copied to clipboard`);
      else setNote("Copy failed in this browser");
    };

    for (const page of PAGES) {
      if (page.href === "/" ? pathname === "/" : pathname.startsWith(page.href)) continue;
      if (matches(page.label, page.hint)) {
        list.push({
          id: `page:${page.href}`,
          group: "Pages",
          label: `Go to ${page.label}`,
          hint: page.hint,
          run: () => {
            close();
            router.push(page.href);
          },
        });
      }
    }

    if (matches("export csv download clips spreadsheet")) {
      list.push({
        id: "action:export",
        group: "Actions",
        label: "Export clips as CSV",
        hint: "views, likes, comments, shares, saves per channel",
        run: () => {
          close();
          window.location.assign("/api/clips/export");
        },
      });
    }

    const matching = clips.filter((clip) =>
      matches(clip.hook, clip.caption, clip.format, clip.id),
    );
    for (const clip of matching.slice(0, q ? 6 : 4)) {
      list.push({
        id: `open:${clip.id}`,
        group: "Clips",
        label: `Open clip: ${clip.hook}`,
        hint: [clip.format, timeAgo(clip.posted_at)].filter(Boolean).join(" · "),
        run: () => openClip(clip),
      });
      list.push({
        id: `hook:${clip.id}`,
        group: "Copy",
        label: `Copy hook: ${clip.hook}`,
        run: () => void copy(clip.hook, "Hook"),
      });
      if (clip.caption) {
        list.push({
          id: `caption:${clip.id}`,
          group: "Copy",
          label: `Copy caption: ${clip.caption}`,
          run: () => void copy(clip.caption as string, "Caption"),
        });
      }
    }

    return list;
  }, [clips, onOpenChange, pathname, query, router]);

  const active = Math.min(index, Math.max(0, items.length - 1));

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-cmd-index="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  if (!open) return null;

  const runItem = (item: Item | undefined) => {
    if (item) item.run();
  };

  let lastGroup = "";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/70 p-4 pt-[10vh]"
      onMouseDown={() => onOpenChange(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command bar"
        className="w-full max-w-[620px] overflow-hidden rounded-panel border border-line bg-panel shadow-[0_24px_70px_rgba(0,0,0,0.6)]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="shrink-0 text-muted" aria-hidden="true">
            <circle cx="7" cy="7" r="4.8" />
            <path d="M10.6 10.6L14 14" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setIndex((current) => (items.length === 0 ? 0 : (current + 1) % items.length));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setIndex((current) => (items.length === 0 ? 0 : (current - 1 + items.length) % items.length));
              } else if (event.key === "Enter") {
                event.preventDefault();
                runItem(items[active]);
              } else if (event.key === "Escape") {
                event.preventDefault();
                onOpenChange(false);
              }
            }}
            placeholder="Search clips, pages or actions…"
            aria-label="Command bar input"
            className="flex-1 bg-transparent py-4 text-[15px] text-[#f2f2f4] placeholder:text-muted/70 focus:outline-none"
          />
          <kbd className="rounded border border-line px-1.5 py-[3px] font-sans text-[10px] text-muted">ESC</kbd>
        </div>

        <ul ref={listRef} className="max-h-[56vh] overflow-y-auto py-2">
          {items.length === 0 ? (
            <li className="px-4 py-6 text-center text-[13px] text-muted">
              Nothing matches “{query.trim()}”.
            </li>
          ) : (
            items.map((item, position) => {
              const header = item.group !== lastGroup ? item.group : null;
              lastGroup = item.group;
              return (
                <Fragment key={item.id}>
                  {header ? <li className="label px-4 pb-1 pt-3 text-[9px]">{header}</li> : null}
                  <li data-cmd-index={position}>
                    <button
                      type="button"
                      onMouseEnter={() => setIndex(position)}
                      onClick={() => runItem(item)}
                      className={`flex w-full items-center justify-between gap-4 px-4 py-[9px] text-left text-[13px] transition-colors ${
                        position === active ? "bg-[#1a1d12] text-[#f2f2f4]" : "text-soft"
                      }`}
                    >
                      <span className="min-w-0 truncate">{item.label}</span>
                      {item.hint ? (
                        <span className="hidden shrink-0 text-[11px] text-muted sm:inline">{item.hint}</span>
                      ) : null}
                    </button>
                  </li>
                </Fragment>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[10px] text-muted">
          <span>{note ?? "↑ ↓ move · Enter run · Esc close"}</span>
          <span className="tnum">Ctrl/⌘ K</span>
        </div>
      </div>
    </div>
  );
}
