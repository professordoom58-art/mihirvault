"use client";

import React, { useState } from "react";
import { Lock } from "lucide-react";

interface LockScreenProps {
  onUnlocked: () => void;
}

export function LockScreen({ onUnlocked }: LockScreenProps) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Incorrect passcode. Try again.");
        setPasscode("");
        return;
      }
      onUnlocked();
    } catch {
      setError("Network error while unlocking.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen w-full bg-finder-backdrop flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[420px] rounded-[24px] bg-[#F5F5F7] p-8 shadow-finder border border-white/20">
        <div className="flex items-center gap-2 mb-8">
          <span className="h-3.5 w-3.5 rounded-full bg-[#FF5F56]" />
          <span className="h-3.5 w-3.5 rounded-full bg-[#FFBD2E]" />
          <span className="h-3.5 w-3.5 rounded-full bg-[#27C93F]" />
        </div>

        <div className="flex flex-col items-center text-center mb-6">
          <div className="h-14 w-14 rounded-2xl bg-[#48BCFF]/15 text-[#249AE8] flex items-center justify-center mb-3">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-[24px] font-bold tracking-tight text-finder-ink">
            Vault Locked
          </h1>
          <p className="text-[13.5px] text-finder-muted mt-1">
            Enter your passcode to access your spreadsheets from this PC
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Passcode"
            autoFocus
            className="w-full rounded-xl bg-white px-4 py-3 text-[15px] text-center tracking-widest text-finder-ink border border-black/10 focus:border-[#48BCFF] focus:outline-none focus:ring-2 focus:ring-[#48BCFF]/25"
          />
          {error && (
            <p className="text-[12.5px] text-red-500 text-center font-medium">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading || !passcode.trim()}
            className="w-full rounded-xl bg-[#39AEFA] py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-[#259AE6] disabled:opacity-50 transition"
          >
            {loading ? "Unlocking..." : "Unlock Finder"}
          </button>
        </form>
      </div>
    </main>
  );
}
