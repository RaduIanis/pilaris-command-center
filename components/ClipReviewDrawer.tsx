"use client";

import { useEffect, useRef, useState } from "react";
import { averageCategoryScore } from "@/lib/reviews";
import { clockTime, postedAgeLabel, shortDate } from "@/lib/format";
import { PLATFORM_LABEL, type Clip, type ClipReview, type ReviewCategory } from "@/lib/types";
import { Stars } from "./Stars";
import { Label } from "./ui";

const CATEGORY_ROWS: Array<{ key: ReviewCategory; label: string }> = [
  { key: "hook", label: "Hook" },
  { key: "sound", label: "Sound / Music" },
  { key: "visuals", label: "Visuals / Footage" },
  { key: "text", label: "Text / Font" },
  { key: "pacing", label: "Length / Pacing" },
];

export type ReviewDraft = {
  hook: number;
  sound: number;
  visuals: number;
  text: number;
  pacing: number;
  overall: number;
  note: string;
};

/**
 * Detailed per-clip review drawer: five category star rows, a separate
 * overall star row and a free-text note ("what you liked / what to
 * change"). Opens with the saved review pre-filled; saving POSTs to
 * /api/clips/:id/review and shows the saved timestamp. One review per clip,
 * editable — saving again updates the same row.
 */
export function ClipReviewDrawer({
  clip,
  review,
  onClose,
  onSave,
}: {
  clip: Clip;
  review: ClipReview | null;
  onClose: () => void;
  onSave: (draft: ReviewDraft) => Promise<ClipReview>;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [scores, setScores] = useState<Record<ReviewCategory, number>>({
    hook: review?.hook_score ?? 0,
    sound: review?.sound_score ?? 0,
    visuals: review?.visuals_score ?? 0,
    text: review?.text_score ?? 0,
    pacing: review?.pacing_score ?? 0,
  });
  const [overall, setOverall] = useState(review?.overall_score ?? 0);
  const [overallTouched, setOverallTouched] = useState(review?.overall_score !== null && review?.overall_score !== undefined);
  const [note, setNote] = useState(review?.note ?? "");
  const [savedReview, setSavedReview] = useState<ClipReview | null>(review);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const categoryAverage = averageCategoryScore({
    hook: scores.hook || null,
    sound: scores.sound || null,
    visuals: scores.visuals || null,
    text: scores.text || null,
    pacing: scores.pacing || null,
  });
  const effectiveOverall = overallTouched ? overall : (categoryAverage ?? overall);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await onSave({
        hook: scores.hook,
        sound: scores.sound,
        visuals: scores.visuals,
        text: scores.text,
        pacing: scores.pacing,
        overall: effectiveOverall,
        note,
      });
      setSavedReview(saved);
      setOverallTouched(saved.overall_score !== null);
      setOverall(saved.overall_score ?? 0);
    } catch {
      setError("The review did not save. Check the connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const channels = (["tiktok", "youtube", "instagram"] as const)
    .flatMap((platform) => {
      const metric = clip.stats[platform];
      return metric.views === null ? [] : [`${PLATFORM_LABEL[platform]} ${metric.views.toLocaleString("en")}`];
    })
    .join(" · ");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Review: ${clip.hook}`}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/85 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-2xl border border-line bg-panel sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.12em] text-muted">
              Clip review · {postedAgeLabel(clip.posted_at)}
            </div>
            <p className="mt-1 line-clamp-2 text-[15px] leading-snug text-[#f2f2f4]">{clip.hook}</p>
            {channels ? <p className="tnum mt-1 text-[11px] text-muted">{channels}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close review"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#33333d] bg-panel text-soft transition-colors hover:border-lime/50 hover:text-lime"
          >
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M2 2l16 16M18 2L2 18" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          <div className="space-y-3">
            {CATEGORY_ROWS.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-soft">{row.label}</span>
                <Stars
                  label={row.label}
                  rating={scores[row.key]}
                  size={18}
                  onRate={(value) =>
                    setScores((current) => ({ ...current, [row.key]: current[row.key] === value ? 0 : value }))
                  }
                />
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <div>
              <span className="text-[13px] font-medium text-[#f2f2f4]">Overall</span>
              {categoryAverage !== null ? (
                <span className="tnum ml-2 text-[11px] text-muted">category average {categoryAverage}/5</span>
              ) : null}
            </div>
            <Stars
              label="Overall"
              rating={effectiveOverall}
              size={20}
              onRate={(value) => {
                setOverallTouched(true);
                setOverall(value);
              }}
            />
          </div>

          <div className="mt-4">
            <Label className="mb-2 text-[9px]">Note — what you liked / what to change</Label>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="Ce ți-a plăcut / ce să schimb…"
              aria-label="Review note — what you liked / what to change"
              className="w-full rounded-xl border border-line bg-ink px-3 py-3 text-[14px] leading-relaxed text-[#f2f2f4] placeholder:text-muted/70 focus:border-lime/50 focus:outline-none"
            />
          </div>

          {error ? (
            <p className="mt-3 rounded-xl border border-[#ff8080]/30 px-3 py-2 text-[12px] text-[#ff8080]">
              {error}
            </p>
          ) : null}
          {savedReview ? (
            <p className="mt-3 text-[11px] text-muted">
              Saved · updated {shortDate(savedReview.updated_at)} {clockTime(savedReview.updated_at)}
              {savedReview.overall_score !== null ? ` · overall ${savedReview.overall_score}/5` : ""}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-line px-4 py-2 text-[12px] text-muted transition-colors hover:text-soft"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-full bg-lime px-5 py-2 text-[12px] font-medium text-ink transition-opacity disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save review"}
          </button>
        </div>
      </div>
    </div>
  );
}
