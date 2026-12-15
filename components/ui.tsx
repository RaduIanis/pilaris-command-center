import type { ReactNode } from "react";

type Tone = "neutral" | "accent" | "danger" | "muted";

const toneClass: Record<Tone, string> = {
  neutral: "border-line text-soft",
  accent: "border-lime/40 text-lime",
  danger: "border-[#ff8080]/40 text-[#ff8080]",
  muted: "border-line text-muted",
};

export function Label({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`label ${className}`}>{children}</div>;
}

export function Pill({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-[5px] text-[10px] font-medium uppercase tracking-[0.12em] ${toneClass[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Delta({
  value,
  direction,
}: {
  value: string;
  direction: "up" | "down" | "flat";
}) {
  const color = direction === "up" ? "text-lime" : "text-muted";
  const mark = direction === "up" ? "up" : direction === "down" ? "down" : "flat";
  return (
    <span className={`tnum inline-flex items-center gap-1 text-[13px] ${color}`}>
      {mark === "up" ? (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M5 2 L9 8 L1 8 Z" fill="currentColor" />
        </svg>
      ) : mark === "down" ? (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M5 8 L1 2 L9 2 Z" fill="currentColor" />
        </svg>
      ) : (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <rect x="1" y="4.5" width="8" height="1.5" fill="currentColor" />
        </svg>
      )}
      {value}
    </span>
  );
}

export function PageHeader({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
      <div>
        <Label className="mb-2">{meta ?? "Pilaris"}</Label>
        <h1 className="text-[26px] font-medium tracking-[-0.03em] md:text-[32px]">{title}</h1>
      </div>
      {action}
    </header>
  );
}

export function EmptyState({
  title,
  hint,
}: {
  title: string;
  hint: string;
}) {
  return (
    <div className="rounded-panel border border-dashed border-line px-5 py-8 text-center">
      <p className="text-[15px] text-soft">{title}</p>
      <p className="mx-auto mt-2 max-w-[46ch] text-[13px] leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

export function SectionLabel({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <Label>{children}</Label>
      {right}
    </div>
  );
}
