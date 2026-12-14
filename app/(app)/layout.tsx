import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { Shell } from "@/components/Shell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await isAuthed())) redirect("/login");
  return <Shell>{children}</Shell>;
}
