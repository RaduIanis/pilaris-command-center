import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { Shell } from "@/components/Shell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await isAuthed())) redirect("/login");

  let clips: Array<{ id: string; hook: string; caption: string | null; format: string | null; posted_at: string }> = [];
  try {
    const store = await getStore();
    const list = await store.listClips();
    clips = list.map((clip) => ({
      id: clip.id,
      hook: clip.hook,
      caption: clip.caption,
      format: clip.format,
      posted_at: clip.posted_at,
    }));
  } catch {
    clips = [];
  }

  return <Shell clips={clips}>{children}</Shell>;
}
