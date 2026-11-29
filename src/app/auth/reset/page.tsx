"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, KeyRound, Mail } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAppData } from "@/lib/data/app-context";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function ResetPasswordPage() {
  const { mode } = useAppData();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // A recovery link comes back either as ?code= (PKCE) or with the token in the
  // URL hash. Detect it, exchange it once, then show the new-password form.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setReady(true);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const hash = window.location.hash;
    const recoveryToken = hash.includes("type=recovery") || hash.includes("access_token");
    if (!code && !recoveryToken) {
      setReady(true);
      return;
    }

    setRecovery(true);
    if (!code) {
      setReady(true);
      return;
    }
    void supabase.auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
      if (exchangeError) {
        setError(
          `קישור האיפוס אינו תקף או שפג תוקפו (${exchangeError.message}). אפשר לבקש קישור חדש.`
        );
        setRecovery(false);
      }
      setReady(true);
    });
  }, []);

  const handleRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    if (mode === "demo") {
      setError("מצב הדגמה פעיל — אין שליחת מיילים. חברו Supabase כדי לאפס סיסמה באמת.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("חיבור השרת אינו מוגדר, ולכן לא ניתן לשלוח קישור איפוס.");
      return;
    }
    setLoading(true);
    try {
      const { error: requestError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}${BASE_PATH}/auth/reset/`,
      });
      if (requestError) {
        setError(`שליחת המייל נכשלה: ${requestError.message}`);
      } else {
        setInfo("אם קיים חשבון עם הכתובת הזו, נשלח אליו קישור לאיפוס הסיסמה.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("חיבור השרת אינו מוגדר, ולכן לא ניתן לעדכן סיסמה.");
      return;
    }
    if (password.length < 8) {
      setError("הסיסמה צריכה להיות באורך 8 תווים לפחות.");
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(`עדכון הסיסמה נכשל: ${updateError.message}`);
      } else {
        setPassword("");
        setInfo("הסיסמה עודכנה. אפשר להתחבר איתה עכשיו.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="clay-card p-6 sm:p-8">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#d4bdf7] to-[#f6d469] text-[#3b226b]">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-[#241938]">
            {recovery ? "בחירת סיסמה חדשה" : "איפוס סיסמה"}
          </h1>
          <p className="mt-1 text-sm text-[#5a4c73]">
            {recovery
              ? "בחרו סיסמה חדשה לחשבון. שאר הפרטים נשארים כפי שהם."
              : "נשלח קישור לכתובת האימייל של החשבון, והקישור יפתח את המסך הזה."}
          </p>
        </div>

        {!ready && (
          <p className="mt-6 text-center text-xs text-[#5a4c73]">בודק את הקישור…</p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-center gap-2 rounded-2xl bg-rose-100 p-3 text-xs font-bold text-rose-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div
            role="status"
            className="mt-5 flex items-center gap-2 rounded-2xl bg-emerald-100 p-3 text-xs font-bold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{info}</span>
          </div>
        )}

        {ready && recovery && (
          <form onSubmit={handleUpdate} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="reset-password"
                className="block text-xs font-bold text-[#4b2e83] mb-1"
              >
                סיסמה חדשה
              </label>
              <input
                id="reset-password"
                type="password"
                required
                minLength={8}
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-2xl border border-[#dfd2fb] bg-[#fbf9ff] px-4 py-2.5 text-sm"
              />
              <p className="mt-1 text-xs text-[#5a4c73]">8 תווים לפחות.</p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="clay-btn-primary w-full py-3 text-sm font-bold disabled:opacity-60"
            >
              {loading ? "שומר…" : "שמירת הסיסמה החדשה"}
            </button>
          </form>
        )}

        {ready && !recovery && (
          <form onSubmit={handleRequest} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="reset-email"
                className="block text-xs font-bold text-[#4b2e83] mb-1"
              >
                כתובת אימייל
              </label>
              <input
                id="reset-email"
                type="email"
                required
                dir="ltr"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-2xl border border-[#dfd2fb] bg-[#fbf9ff] px-4 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="clay-btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-60"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              {loading ? "שולח…" : "שליחת קישור איפוס"}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-xs text-[#5a4c73]">
          <Link href="/auth/login" className="font-bold text-[#4b2e83] underline">
            חזרה להתחברות
          </Link>
        </p>
      </div>
    </div>
  );
}
