"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/types";
import { clockTime, shortDate } from "@/lib/format";
import { EmptyState, PageHeader } from "./ui";
import { Markdown } from "./Markdown";
import { IconSend } from "./icons";

export const CHAT_SEEN_KEY = "pilaris_chat_seen";
export const CHAT_SEEN_EVENT = "pilaris-chat-seen";

const POLL_MS = 3000;

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<number, ChatMessage>();
  for (const message of [...current, ...incoming]) map.set(message.id, message);
  return [...map.values()].sort((a, b) => a.id - b.id);
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-[4px]" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="h-[5px] w-[5px] animate-pulse rounded-full bg-muted"
          style={{ animationDelay: `${index * 160}ms` }}
        />
      ))}
    </span>
  );
}

export function ChatView({ initialMessages }: { initialMessages: ChatMessage[] }) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const lastId = messages.length > 0 ? messages[messages.length - 1].id : 0;
  const waiting = messages.some((message) => message.role === "owner" && message.status === "pending");

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, waiting]);

  // Everything on screen counts as read: clear the sidebar badge and remember the last id.
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      const newest = messages[messages.length - 1].id;
      const stored = Number(window.localStorage.getItem(CHAT_SEEN_KEY) ?? "0");
      if (!Number.isFinite(stored) || newest > stored) {
        window.localStorage.setItem(CHAT_SEEN_KEY, String(newest));
      }
    } catch {
      /* private mode: the badge simply stays as it is */
    }
    window.dispatchEvent(new Event(CHAT_SEEN_EVENT));
  }, [messages]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch(`/api/chat?after=${lastId}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { messages: ChatMessage[] };
        if (!cancelled && data.messages.length > 0) {
          setMessages((current) => mergeMessages(current, data.messages));
        }
      } catch {
        /* the next poll will retry */
      }
    };
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [lastId]);

  const send = useCallback(async () => {
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    setError(null);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: value }),
      });
      if (!response.ok) throw new Error("send failed");
      const data = (await response.json()) as { message: ChatMessage };
      setMessages((current) => mergeMessages(current, [data.message]));
      setText("");
    } catch {
      setError("Message did not send. Try again.");
    } finally {
      setSending(false);
    }
  }, [sending, text]);

  let lastDay = "";

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-[760px] flex-col">
      <PageHeader title="Assistant" meta="Thread · Buffy answers from the queue" />

      {messages.length === 0 ? (
        <div className="flex-1 pb-6">
          <EmptyState
            title="No messages yet"
            hint="Write the first message below. Buffy reads it with GET /api/chat/pending and answers with POST /api/chat/reply."
          />
        </div>
      ) : (
        <div className="flex-1 space-y-5 pb-6" aria-live="polite">
          {messages.map((message) => {
            const day = shortDate(message.created_at);
            const showDay = day !== lastDay;
            lastDay = day;
            const owner = message.role === "owner";
            return (
              <div key={message.id}>
                {showDay ? (
                  <div className="mb-4 flex items-center gap-3">
                    <span className="h-px flex-1 bg-line" />
                    <span className="label text-[9px]">{day}</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                ) : null}
                <div className={`flex ${owner ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[92%] sm:max-w-[80%] ${owner ? "text-right" : ""}`}>
                    <div
                      className={`mb-1 flex items-center gap-2 ${
                        owner ? "justify-end" : "justify-start"
                      }`}
                    >
                      <span className="label text-[9px]">{owner ? "You" : "Buffy"}</span>
                      <span className="tnum text-[10px] text-muted">
                        {clockTime(message.created_at)}
                      </span>
                    </div>
                    <div
                      className={`rounded-panel border px-4 py-3 text-left text-[14px] leading-relaxed ${
                        owner
                          ? "border-[#2c3020] bg-[#171a12] text-[#e9eddc]"
                          : "border-line bg-panel text-soft"
                      }`}
                    >
                      <Markdown text={message.body} />
                    </div>
                    {owner && message.status === "pending" ? (
                      <div className="mt-1 text-[10px] uppercase tracking-[0.1em] text-muted">
                        waiting for Buffy
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {waiting ? (
            <div className="flex justify-start">
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <span className="label text-[9px]">Buffy</span>
                </div>
                <div className="flex items-center gap-2 rounded-panel border border-line bg-panel px-4 py-3 text-[13px] text-muted">
                  <span>Buffy writing…</span>
                  <TypingDots />
                </div>
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="sticky bottom-[72px] z-10 pb-2 md:bottom-4"
      >
        {error ? <p className="mb-2 text-[12px] text-[#ff8080]">{error}</p> : null}
        <div className="flex items-end gap-2 rounded-panel border border-line bg-panel p-2 focus-within:border-lime/40">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder="Write to Buffy"
            aria-label="Message to Buffy"
            className="max-h-40 flex-1 overflow-y-auto bg-transparent px-3 py-2 text-[15px] text-[#f2f2f4] placeholder:text-muted/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || text.trim().length === 0}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime text-ink transition-opacity disabled:opacity-30"
          >
            <IconSend />
          </button>
        </div>
        <p className="mt-2 text-[10px] text-muted">
          Enter sends, Shift + Enter adds a line. New replies show up within a few seconds.
        </p>
      </form>
    </div>
  );
}
