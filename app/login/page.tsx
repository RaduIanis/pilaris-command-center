import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";
import { Label } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isAuthed()) redirect("/");

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-8 flex items-center gap-2">
          <span className="h-2 w-2 bg-lime" />
          <span className="text-[14px] font-semibold tracking-[0.2em]">PILARIS</span>
          <span className="label ml-auto text-[9px]">Command center</span>
        </div>

        <div className="panel p-6">
          <Label>Private</Label>
          <h1 className="mt-3 text-[24px] font-medium tracking-[-0.03em]">Enter the password</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            One password opens the command center. The session stays signed on this device for 30 days.
          </p>
          <LoginForm />
        </div>

        <p className="mt-5 text-[11px] leading-relaxed text-muted">
          Pilaris hosting operations · built for one owner
        </p>
      </div>
    </main>
  );
}
