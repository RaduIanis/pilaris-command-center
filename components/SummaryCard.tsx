"use client";

import { useState } from "react";
import type { Summary } from "@/lib/types";
import { longDate } from "@/lib/format";
import { IconArrow } from "./icons";
import { Label } from "./ui";

export function SummaryCard({ summaries }: { summaries: Summary[] }) {
  const [index, setIndex] = useState(0);
  const current = summaries[index];
  const canOlder = index < summaries.length - 1;
  const canNewer = index > 0;

  return (
    <section className="panel p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <Label>Daily note</Label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIndex((value) => Math.min(summaries.length - 1, value + 1))}
            disabled={!canOlder}
            aria-label="Older note"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-muted transition-colors hover:text-soft disabled:opacity-30"
          >
            <IconArrow direction="left" />
          </button>
          <button
            type="button"
            onClick={() => setIndex((value) => Math.max(0, value - 1))}
            disabled={!canNewer}
            aria-label="Newer note"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-muted transition-colors hover:text-soft disabled:opacity-30"
          >
            <IconArrow direction="right" />
          </button>
        </div>
      </div>

      {current ? (
        <>
          <div className="mt-2 text-[13px] text-soft">{longDate(`${current.date}T12:00:00Z`)}</div>
          <p className="mt-4 max-w-[68ch] whitespace-pre-line text-[14px] leading-[1.75] text-soft md:text-[15px]">
            {current.text}
          </p>
        </>
      ) : (
        <div className="mt-4">
          <p className="text-[14px] text-soft">No note for this day yet.</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            The assistant writes one at 21:00, or you can push <code className="text-soft">summary.text</code> to{" "}
            <code className="text-soft">/api/ingest</code>.
          </p>
        </div>
      )}
    </section>
  );
}
