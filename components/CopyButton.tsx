"use client";

import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";

export function CopyButton({
  text,
  label,
  className = "",
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  async function run() {
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <button
      type="button"
      onClick={() => void run()}
      aria-label={copied ? `${label} copied` : label}
      className={`rounded-full border px-2.5 py-[4px] text-[10px] uppercase tracking-[0.1em] transition-colors ${
        copied ? "border-lime/50 text-lime" : "border-line text-muted hover:border-[#33333d] hover:text-soft"
      } ${className}`}
    >
      {copied ? "Copied" : label}
    </button>
  );
}
