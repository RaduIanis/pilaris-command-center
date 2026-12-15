"use client";

/**
 * Loading shapes and the genuine-failure state.
 *
 * While the live feed has not landed yet, the dashboard renders only these
 * shimmering shapes (sized like the real numbers/labels they replace) — no
 * cached numbers, no zeros, no dashes and no "connecting" text. Once real
 * data arrives the parent swaps the skeleton for the real content wrapped
 * in `.data-fade-in`. If the fetch genuinely fails before any data arrived,
 * `LoadError` shows a small retry prompt instead of fake numbers.
 */
export function SkeletonBar({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton-shimmer block rounded-md ${className}`} />;
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="panel px-5 py-6 text-center">
      <p className="text-[14px] text-soft">Couldn’t load the live numbers.</p>
      <p className="mt-1 text-[12px] text-muted">Check the connection and try again.</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-full border border-lime/50 px-4 py-2 text-[12px] text-lime transition-colors hover:bg-[#1a1d12]"
      >
        Retry
      </button>
    </div>
  );
}
