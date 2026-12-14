"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError("That password does not match.");
        setBusy(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8">
      <label htmlFor="password" className="label mb-2 block">
        Password
      </label>
      <input
        id="password"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        autoComplete="current-password"
        autoFocus
        className="w-full rounded-xl border border-line bg-[#0e0e12] px-4 py-3 text-[15px] tracking-[0.12em] focus:border-lime/50 focus:outline-none"
        placeholder="••••••••"
      />
      {error ? <p className="mt-3 text-[12px] text-[#ff8080]">{error}</p> : null}
      <button
        type="submit"
        disabled={busy || password.length === 0}
        className="mt-4 w-full rounded-xl bg-lime px-4 py-3 text-[14px] font-medium text-ink transition-opacity disabled:opacity-30"
      >
        {busy ? "Checking" : "Unlock"}
      </button>
    </form>
  );
}
