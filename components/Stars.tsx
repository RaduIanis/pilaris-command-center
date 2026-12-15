"use client";

import { IconStar } from "./icons";

/** Five-star row. `rating` 0 means unrated. Clicking a star reports 1..5. */
export function Stars({
  rating,
  onRate,
  size = 15,
  label = "Rate",
}: {
  rating: number;
  onRate?: (value: number) => void;
  size?: number;
  label?: string;
}) {
  return (
    <div className="flex items-center gap-[3px]" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onRate?.(value)}
          aria-label={`${label} ${value} of 5`}
          aria-pressed={rating >= value}
          className={`transition-colors ${rating >= value ? "text-lime" : "text-[#3a3a44] hover:text-muted"} ${
            onRate ? "cursor-pointer" : "cursor-default"
          }`}
        >
          <IconStar filled={rating >= value} size={size} />
        </button>
      ))}
    </div>
  );
}
