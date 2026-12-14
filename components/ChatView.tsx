"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/types";
import { clockTime, shortDate } from "@/lib/format";
import { EmptyState, PageHeader } from "./ui";
import { IconSend } from "./icons";

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<number, ChatMessage>();
  for (const message of [...current, ...incoming]) map.set(message.id, message);
  return [...map.values()].sort((a, b) => a.id - b.id);
}

export function ChatView({ initialMessages }: { initialMessages: ChatMessage[] }) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const lastId = messages.length > 0 ? messages[messages.length - 1].id : 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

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
    const timer = window.setInterval(poll, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [lastId]);

  async function send() {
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
  }

  let lastDay = "";

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col">
      <PageHeader title="Assistant" meta="Thread · replies arrive from ingest" />

      {messages.length === 0 ? (
        <div className="pb-6">
          <EmptyState
            title="No messages yet"
            hint="Write the first message below. The assistant answers by pushing reply.text to /api/ingest."
          />
        </div>
      ) : (
        <div className="flex-1 space-y-5 pb-6">
          {messages.map((message) => {
            const day = shortDate(message.created_at);
            const showDay = day !== lastDay;
            lastDay = day;
            const owner = message.sender === "owner";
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
                      <span className="label text-[9px]">{owner ? "You" : "Assistant"}</span>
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
                      {message.text}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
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
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            rows={2}
            placeholder="Write to the assistant"
            className="max-h-40 flex-1 bg-transparent px-3 py-2 text-[15px] text-[#f2f2f4] placeholder:text-muted/70 focus:outline-none"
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
          New replies appear within 10 seconds. Enter sends, Shift + Enter adds a line.
        </p>
      </form>
    </div>
  );
}
