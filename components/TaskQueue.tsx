"use client";

import { useEffect, useState } from "react";
import type { Task } from "@/lib/types";
import { clockTime, shortDate, timeAgo } from "@/lib/format";
import { IconSend } from "./icons";
import { OdometerNumber } from "./OdometerNumber";

/** Small queue where the owner leaves a short task for Buffy and sees its status. */
export function TaskQueue({ initialTasks }: { initialTasks: Task[] }) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/tasks?limit=20", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { tasks: Task[] };
        if (!cancelled) setTasks(data.tasks);
      } catch {
        /* the next poll will retry */
      }
    };
    const timer = window.setInterval(poll, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  async function add() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!response.ok) throw new Error("task failed");
      const data = (await response.json()) as { task: Task };
      setTasks((current) => [data.task, ...current.filter((task) => task.id !== data.task.id)].slice(0, 20));
      setText("");
    } catch {
      setError("The task did not save. Try again.");
    } finally {
      setSending(false);
    }
  }

  const pending = tasks.filter((task) => task.status === "pending").length;

  return (
    <section>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="label">Queue a task for Buffy</div>
        <span className="tnum text-[11px] text-muted">
          {pending > 0 ? (
            <>
              <OdometerNumber value={pending} /> pending
            </>
          ) : tasks.length > 0 ? (
            "all done"
          ) : (
            "no tasks yet"
          )}
        </span>
      </div>

      <div className="panel p-4 md:p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
          className="flex items-center gap-2"
        >
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={1000}
            placeholder="Short task, e.g. post n14 or refresh stats"
            aria-label="Task for Buffy"
            className="min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 py-[10px] text-[14px] text-[#f2f2f4] placeholder:text-muted/70 focus:border-lime/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || text.trim().length === 0}
            className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-lime px-4 text-[13px] font-medium text-ink transition-opacity disabled:opacity-30"
          >
            Queue
            <IconSend />
          </button>
        </form>

        {error ? <p className="mt-2 text-[12px] text-[#ff8080]">{error}</p> : null}

        {tasks.length === 0 ? (
          <p className="mt-4 text-[13px] text-muted">
            No tasks yet. Write a short one above; Buffy sees it on GET /api/tasks/pending.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {tasks.map((task) => (
              <li key={task.id} className="flex items-start gap-3 py-3">
                <span
                  className={`mt-[6px] h-[6px] w-[6px] shrink-0 rounded-full ${
                    task.status === "done" ? "bg-lime" : "animate-pulse bg-[#ffb347]"
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] leading-snug ${task.status === "done" ? "text-soft" : "text-[#f2f2f4]"}`}>
                    {task.body}
                  </p>
                  {task.result ? (
                    <p className="mt-1 text-[12px] leading-snug text-muted">{task.result}</p>
                  ) : null}
                  <p className="mt-1 text-[10px] uppercase tracking-[0.1em] text-muted">
                    {task.status === "pending"
                      ? `pending · queued ${timeAgo(task.created_at)}`
                      : `done ${task.done_at ? `${shortDate(task.done_at)} ${clockTime(task.done_at)}` : ""}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
