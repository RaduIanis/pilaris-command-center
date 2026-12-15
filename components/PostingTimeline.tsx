"use client";

import { useEffect, useMemo, useState } from "react";
import { clockTime, timeUntil } from "@/lib/format";
import type { JobRun } from "@/lib/types";
import {
  POSTING_WINDOW_MINUTES,
  buildDayTimeline,
  formatSlotMinutes,
  slotInstant,
  type SlotEvent,
  type SlotState,
} from "@/lib/schedule";
import { Label } from "./ui";

const pct = (minutes: number) => `${(minutes / 1440) * 100}%`;

function statusWord(state: SlotState): string {
  if (state.status === "completed") return "Posted";
  if (state.status === "posting") return "Posting now";
  return "Scheduled";
}

/**
 * Slim 00:00-24:00 Bucharest timeline for today. Video slots are the large
 * dots, reddit slots the small secondary ones. Completed dots glow lime,
 * a slot inside its posting window spins and highlights its segment, and
 * the "now" marker advances every minute. Hover, tap or focus a dot to
 * read its time, channels and (when completed) the clip hook below.
 */
export function PostingTimeline({ events, runs }: { events: SlotEvent[]; runs: JobRun[] }) {
  const [now, setNow] = useState(() => new Date());
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const timeline = useMemo(() => buildDayTimeline(now, events, runs), [now, events, runs]);
  const defaultId =
    timeline.slots.find((state) => state.status === "posting")?.slot.id ??
    timeline.slots.find((state) => state.slot.minutes > timeline.nowMinutes)?.slot.id ??
    timeline.slots[timeline.slots.length - 1]?.slot.id;
  const selected =
    timeline.slots.find((state) => state.slot.id === (selectedId ?? defaultId)) ??
    timeline.slots.find((state) => state.slot.id === defaultId) ??
    timeline.slots[0];

  const nowPct = timeline.progress * 100;
  const posting = timeline.slots.filter((state) => state.status === "posting");

  return (
    <section className="panel p-5 md:p-6" aria-label="Today posting timeline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Today · Bucharest</Label>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-[8px] w-[8px] rounded-full bg-lime shadow-[0_0_8px_2px_rgba(214,255,79,0.55)]" />
            Video
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-[5px] w-[5px] rounded-full bg-lime" />
            Reddit
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-[10px] w-[10px] animate-spin rounded-full border-2 border-lime/25 border-t-lime" />
            Posting
          </span>
        </div>
      </div>

      <div className="relative mt-2 h-[112px]">
        {/* now label + marker */}
        <span
          className="tnum absolute top-0 z-20 whitespace-nowrap rounded-full border border-lime/40 bg-ink px-2 py-[3px] text-[10px] leading-none text-lime"
          style={{
            left: pct(timeline.nowMinutes),
            transform: nowPct < 10 ? "translateX(0)" : nowPct > 90 ? "translateX(-100%)" : "translateX(-50%)",
          }}
        >
          {timeline.nowLabel}
        </span>
        <span
          aria-hidden="true"
          className="absolute top-[22px] z-0 h-[64px] w-px bg-lime/60"
          style={{ left: pct(timeline.nowMinutes) }}
        />

        {/* track, progress fill and posting highlight */}
        <div aria-hidden="true" className="absolute left-0 right-0 top-[56px] h-[3px] rounded-full bg-line" />
        <div
          aria-hidden="true"
          className="absolute left-0 top-[56px] h-[3px] rounded-full bg-lime/45"
          style={{ width: pct(timeline.nowMinutes) }}
        />
        {posting.map((state) => (
          <div
            key={`seg-${state.slot.id}`}
            aria-hidden="true"
            className="absolute top-[54px] h-[7px] animate-pulse rounded-full bg-lime/25"
            style={{ left: pct(state.slot.minutes), width: pct(POSTING_WINDOW_MINUTES) }}
          />
        ))}

        {/* hour axis */}
        {[0, 6, 12, 18, 24].map((hour) => (
          <span
            key={hour}
            aria-hidden="true"
            className="tnum absolute top-[96px] text-[9px] text-muted"
            style={{
              left: pct(hour * 60),
              transform: hour === 0 ? "translateX(0)" : hour === 24 ? "translateX(-100%)" : "translateX(-50%)",
            }}
          >
            {String(hour).padStart(2, "0")}
          </span>
        ))}

        {/* slots */}
        {timeline.slots.map((state, index) => {
          const { slot } = state;
          const isVideo = slot.kind === "video";
          const isSelected = selected?.slot.id === slot.id;
          const above = index % 2 === 0;
          const labelColor =
            state.status === "upcoming" ? "text-muted" : "text-lime";
          // Keep same-side neighbour labels (10:15 above, 12:25 above) apart on narrow screens.
          const labelShift =
            slot.id === "reddit-1225" ? 11 : slot.id === "reddit-1025" ? -5 : slot.id === "video-1305" ? 11 : 0;
          // Reddit dots sit just below the track so slots 10 minutes apart
          // (10:15 video / 10:25 reddit) stay tappable at phone width.
          const dotTop = isVideo ? 57 : 70;
          const labelTop = above ? 34 : isVideo ? 68 : 86;
          return (
            <span key={slot.id}>
              <span
                aria-hidden="true"
                className={`tnum absolute z-10 whitespace-nowrap text-[10px] leading-none ${labelColor} ${
                  isSelected ? "font-semibold" : ""
                }`}
                style={{
                  left: pct(slot.minutes),
                  top: labelTop,
                  transform: `translateX(calc(-50% + ${labelShift}px))`,
                }}
              >
                {slot.time}
              </span>
              <span
                aria-hidden="true"
                className="absolute z-10 w-px bg-line"
                style={{
                  left: pct(slot.minutes),
                  top: isVideo ? (above ? 47 : 61) : 61,
                  height: isVideo ? 7 : 9,
                }}
              />
              <button
                type="button"
                aria-label={`${slot.time} ${slot.kind} slot, ${statusWord(state)}`}
                aria-pressed={isSelected}
                onPointerEnter={() => setSelectedId(slot.id)}
                onPointerDown={() => setSelectedId(slot.id)}
                onClick={() => setSelectedId(slot.id)}
                onFocus={() => setSelectedId(slot.id)}
                className={`absolute z-20 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none transition-shadow ${
                  isSelected ? "ring-1 ring-lime/60" : ""
                }`}
                style={{ left: pct(slot.minutes), top: dotTop }}
              >
                {state.status === "posting" ? (
                  <span className="relative flex items-center justify-center">
                    <span className={`animate-ping rounded-full bg-lime/25 ${isVideo ? "h-4 w-4" : "h-3 w-3"}`} />
                    <span
                      className={`absolute animate-spin rounded-full border-2 border-lime/25 border-t-lime ${
                        isVideo ? "h-[18px] w-[18px]" : "h-[13px] w-[13px]"
                      }`}
                    />
                  </span>
                ) : state.status === "completed" ? (
                  <span
                    className={`rounded-full bg-lime ${
                      isVideo
                        ? "h-3 w-3 shadow-[0_0_14px_4px_rgba(214,255,79,0.45)]"
                        : "h-2 w-2 shadow-[0_0_9px_2px_rgba(214,255,79,0.4)]"
                    }`}
                  />
                ) : (
                  <span
                    className={`rounded-full border border-[#3a3a44] bg-[#24242e] ${isVideo ? "h-3 w-3" : "h-2 w-2"}`}
                  />
                )}
              </button>
            </span>
          );
        })}
      </div>

      {selected ? (
        <div aria-live="polite" className="min-h-[52px] border-t border-line pt-3">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="tnum text-[15px] font-semibold leading-none text-[#f2f2f4]">{selected.slot.time}</span>
            <span className="text-[11px] uppercase tracking-[0.1em] text-muted">
              {selected.slot.kind === "video" ? "Video" : "Reddit"} · {selected.slot.channels.join(" · ")}
            </span>
            <span
              className={`ml-auto rounded-full border px-2 py-[3px] text-[9px] uppercase tracking-[0.1em] ${
                selected.status === "completed"
                  ? "border-lime/40 text-lime"
                  : selected.status === "posting"
                    ? "animate-pulse border-lime/40 text-lime"
                    : "border-line text-muted"
              }`}
            >
              {statusWord(selected)}
            </span>
          </div>
          {selected.status === "completed" && selected.clipHook ? (
            <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-soft">{selected.clipHook}</p>
          ) : selected.status === "completed" && selected.runAt ? (
            <p className="tnum mt-2 text-[12px] text-muted">Ran {clockTime(selected.runAt)}</p>
          ) : selected.status === "posting" ? (
            <p className="mt-2 text-[12px] text-muted">
              Posting window until {formatSlotMinutes(selected.slot.minutes + POSTING_WINDOW_MINUTES)}
            </p>
          ) : selected.slot.minutes > timeline.nowMinutes ? (
            <p className="mt-2 text-[12px] text-muted">Coming up {timeUntil(slotInstant(timeline.day, selected.slot).toISOString(), now.getTime())}</p>
          ) : (
            <p className="mt-2 text-[12px] text-muted">No post matched this slot today</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
