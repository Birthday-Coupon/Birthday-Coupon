"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Flag,
  LifeBuoy,
  Megaphone,
  PlusCircle,
  Scale,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { useAppData } from "@/lib/data/app-context";
import { LegalityBadge } from "@/components/Badges";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  ContactMessage,
  LegalityStatus,
  Report,
  ReportCategory,
  StoreSuggestion,
} from "@/lib/types";

type AdminTab =
  | "analytics"
  | "stores"
  | "contacts"
  | "suggestions"
  | "disputes"
  | "takedowns"
  | "reports"
  | "banner"
  | "logs";

interface PageViewRow {
  path: string;
  session_id: string;
  created_at: string;
}

const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  agreement_breach: "הפרת סיכום",
  fraud: "חשד להונאה",
  harassment: "הטרדה",
  offensive_content: "תוכן פוגעני",
  other: "אחר",
};

const REPORT_STATUS_LABELS: Record<Report["status"], string> = {
  open: "פתוח",
  in_review: "בטיפול",
  resolved: "טופל",
  dismissed: "נדחה",
};

const REPORT_STATUS_STYLES: Record<Report["status"], string> = {
  open: "bg-rose-100 text-rose-900",
  in_review: "bg-amber-100 text-amber-900",
  resolved: "bg-emerald-100 text-emerald-900",
  dismissed: "bg-slate-200 text-slate-800",
};

// Sample rows for demo mode, so the moderation queue can be inspected without
// a Supabase project. They mirror the demo users in seed-stores.ts.
const DEMO_REPORTS: Report[] = [
  {
    id: "report-demo-1",
    reporter_id: "demo-buyer-1",
    reported_user_id: "demo-owner-1",
    request_id: null,
    message_id: null,
    category: "fraud",
    description: "סוכם על הנחה של 20% אבל בקופה נאמר שאין כזו הטבה, וביקשו שאעביר תשלום בהעברה אישית.",
    status: "open",
    assigned_admin_id: null,
    admin_note: null,
    created_at: "2026-11-27T09:15:00Z",
    resolved_at: null,
  },
  {
    id: "report-demo-2",
    reporter_id: "demo-owner-1",
    reported_user_id: "demo-buyer-1",
    request_id: null,
    message_id: null,
    category: "harassment",
    description: "אחרי שהבקשה נדחתה המשיך לשלוח הודעות בצ׳אט גם אחרי שביקשתי שיפסיק.",
    status: "in_review",
    assigned_admin_id: "demo-admin-1",
    admin_note: "נפתח בירור מול שני הצדדים.",
    created_at: "2026-11-25T18:40:00Z",
    resolved_at: null,
  },
  {
    id: "report-demo-3",
    reporter_id: "demo-buyer-1",
    reported_user_id: null,
    request_id: null,
    message_id: null,
    category: "offensive_content",
    description: "בתיאור ההטבה הופיעו מילים פוגעניות.",
    status: "resolved",
    assigned_admin_id: "demo-admin-1",
    admin_note: "התוכן הוסר והבעלים קיבל אזהרה.",
    created_at: "2026-11-20T11:05:00Z",
    resolved_at: "2026-11-21T08:30:00Z",
  },
];

const DEMO_USER_NAMES: Record<string, string> = {
  "demo-buyer-1": "איתי ק. (הדגמה)",
  "demo-owner-1": "נועה מ. (הדגמה)",
  "demo-admin-1": "מנהל מערכת (הדגמה)",
};

function LoadErrorCard({
  what,
  message,
  onRetry,
}: {
  what: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="clay-card border border-rose-200 p-6 text-center">
      <p className="text-sm font-extrabold text-rose-900">טעינת {what} נכשלה</p>
      <p className="mt-2 text-xs text-rose-800">
        הנתונים חסרים או חלקיים, ולכן אפס אינו אומר שאין נתונים. השגיאה מהשרת: {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-full bg-rose-100 px-4 py-2 text-xs font-bold text-rose-900"
      >
        ניסיון טעינה חוזר
      </button>
    </div>
  );
}

export default function AdminPage() {
  const {
    mode,
    currentUser,
    stores,
    disputes,
    takedowns,
    adminLogs,
    reviewStoreLegality,
    resolveDispute,
    setSystemBanner,
  } = useAppData();

  const [tab, setTab] = useState<AdminTab>("analytics");
  const [pageViews, setPageViews] = useState<PageViewRow[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [storeSuggestions, setStoreSuggestions] = useState<StoreSuggestion[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [userNames, setUserNames] = useState<Record<string, string>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [legalityStatus, setLegalityStatus] = useState<LegalityStatus>("conditional");
  const [quotedClause, setQuotedClause] = useState("");
  const [conditions, setConditions] = useState("");
  const [takedownFlag, setTakedownFlag] = useState(false);

  const [bannerText, setBannerText] = useState("");
  const [bannerSeverity, setBannerSeverity] = useState<"info" | "warning" | "urgent">("info");
  const [feedback, setFeedback] = useState<string | null>(null);

  const isStaff =
    currentUser?.roles.includes("admin") || currentUser?.roles.includes("content_manager");

  useEffect(() => {
    if (mode !== "supabase" || !isStaff) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setReportsError(null);
    setContactsError(null);
    setSuggestionsError(null);
    setAnalyticsError(null);
    void Promise.all([
      supabase.from("contact_messages").select("*").order("created_at", { ascending: false }),
      supabase.from("store_suggestions").select("*").order("created_at", { ascending: false }),
      supabase
        .from("page_views")
        .select("path, session_id, created_at")
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase.from("reports").select("*").order("created_at", { ascending: false }).limit(200),
    ]).then(async ([cRes, sRes, pvRes, rRes]) => {
      if (cRes.error) {
        setContactMessages([]);
        setContactsError(cRes.error.message);
      } else if (cRes.data) {
        setContactMessages(cRes.data as ContactMessage[]);
      }
      if (sRes.error) {
        setStoreSuggestions([]);
        setSuggestionsError(sRes.error.message);
      } else if (sRes.data) {
        setStoreSuggestions(sRes.data as StoreSuggestion[]);
      }
      if (pvRes.error) {
        setPageViews([]);
        setAnalyticsError(pvRes.error.message);
      } else if (pvRes.data) {
        setPageViews(pvRes.data as PageViewRow[]);
      }
      if (rRes.error) {
        // A failed read used to be indistinguishable from an empty queue, so a
        // moderation backlog could look like "nothing to do".
        setReports([]);
        setReportsError(rRes.error.message);
      } else if (rRes.data) {
        const rows = rRes.data as Report[];
        setReports(rows);
        const ids = [
          ...new Set(
            rows
              .flatMap((r) => [r.reporter_id, r.reported_user_id])
              .filter((id): id is string => Boolean(id))
          ),
        ];
        if (ids.length === 0) return;
        const { data: people } = await supabase
          .from("users")
          .select("id, display_name")
          .in("id", ids);
        if (people) {
          setUserNames(
            Object.fromEntries(
              (people as { id: string; display_name: string }[]).map((p) => [p.id, p.display_name])
            )
          );
        }
      }
    });
  }, [mode, isStaff, reloadKey]);

  useEffect(() => {
    if (mode !== "demo") return;
    setReportsError(null);
    setReports(DEMO_REPORTS);
    setUserNames(DEMO_USER_NAMES);
  }, [mode]);

  const handleReplyContact = async (msg: ContactMessage) => {
    const reply = (replyDrafts[msg.id] ?? "").trim();
    if (!reply) return;
    const now = new Date().toISOString();
    if (mode === "supabase") {
      const supabase = createSupabaseBrowserClient();
      await supabase
        ?.from("contact_messages")
        .update({ status: "resolved", admin_reply: reply, handled_by: currentUser?.id, resolved_at: now })
        .eq("id", msg.id);
      if (msg.user_id) {
        await supabase?.from("notifications").insert({
          user_id: msg.user_id,
          type: "contact_reply",
          title: `מענה מהנהלת האתר: ${msg.subject}`,
          body: reply,
          link: "/contact",
        });
      }
    }
    setContactMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, status: "resolved", admin_reply: reply, resolved_at: now } : m))
    );
    setFeedback("התגובה נשמרה והפנייה סומנה כטופלה.");
  };

  const handleReviewSuggestion = async (sug: StoreSuggestion, status: "approved" | "rejected") => {
    const note = (replyDrafts[sug.id] ?? "").trim() || (status === "approved" ? "אושר להוספה למאגר!" : "אינו עומד בתנאי שער החוקיות");
    const now = new Date().toISOString();
    if (mode === "supabase") {
      const supabase = createSupabaseBrowserClient();
      await supabase
        ?.from("store_suggestions")
        .update({ status, admin_note: note, reviewed_by: currentUser?.id, reviewed_at: now })
        .eq("id", sug.id);
      if (sug.user_id) {
        await supabase?.from("notifications").insert({
          user_id: sug.user_id,
          type: "store_suggestion_reviewed",
          title: `עדכון להצעת החנות ${sug.store_name}`,
          body: note,
          link: "/suggest-store",
        });
      }
    }
    setStoreSuggestions((prev) =>
      prev.map((s) => (s.id === sug.id ? { ...s, status, admin_note: note, reviewed_at: now } : s))
    );
    setFeedback(`סטטוס ההצעה עבור ${sug.store_name} עודכן.`);
  };

  const updateReport = async (report: Report, status: Report["status"]) => {
    const note = (replyDrafts[report.id] ?? "").trim();
    const now = new Date().toISOString();
    const resolvedAt = status === "resolved" || status === "dismissed" ? now : null;
    if (mode === "supabase") {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase!
        .from("reports")
        .update({
          status,
          admin_note: note || null,
          assigned_admin_id: currentUser?.id ?? null,
          resolved_at: resolvedAt,
        })
        .eq("id", report.id);
      if (error) {
        setFeedback(`עדכון הדיווח נכשל: ${error.message}`);
        return;
      }
      if (status === "resolved" || status === "dismissed") {
        await supabase!.from("notifications").insert({
          user_id: report.reporter_id,
          type: "report_reviewed",
          title: "עדכון על הדיווח שלך",
          body:
            note ||
            (status === "resolved"
              ? "הדיווח טופל על ידי צוות האתר."
              : "הדיווח נבדק ולא נמצאה הפרה."),
          link: "/safety",
        });
      }
    }
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id ? { ...r, status, admin_note: note || null, resolved_at: resolvedAt } : r
      )
    );
    setReplyDrafts((prev) => {
      const next = { ...prev };
      delete next[report.id];
      return next;
    });
    setFeedback("סטטוס הדיווח עודכן.");
  };

  if (!currentUser || !isStaff) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <div className="clay-card p-8">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-extrabold text-[#241938]">אין הרשאת גישה לממשק הניהול</h1>
          <p className="mt-2 text-sm text-[#5a4c73]">
            גישה לממשק הניהול מותרת רק לבעלי תפקיד <code>admin</code> או <code>content_manager</code> בטבלת <code>user_roles</code> (ועם אימות דו-שלבי בייצור).
          </p>
          <Link href="/" className="clay-btn-primary mt-5 inline-block px-5 py-2.5 text-sm font-bold">
            חזרה לדף הבית
          </Link>
        </div>
      </div>
    );
  }

  const startEditStore = (storeId: string) => {
    const s = stores.find((item) => item.id === storeId);
    if (!s) return;
    setEditingStoreId(storeId);
    setLegalityStatus(s.legality_status);
    setQuotedClause(s.terms_quoted_clause ?? "");
    setConditions(s.legality_conditions ?? "");
    setTakedownFlag(s.takedown_requested);
  };

  const saveStoreReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStoreId) return;
    const res = await reviewStoreLegality({
      storeId: editingStoreId,
      legalityStatus,
      quotedClause,
      conditions,
      takedownRequested: takedownFlag,
    });
    if (res.ok) {
      setFeedback("בדיקת התקנון והסיווג עודכנו ונרשמו ביומן admin_logs (הבדיקה הבאה בעוד 90 יום).");
      setEditingStoreId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="clay-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fef6d8] text-[#4a3204]">
            <Wrench className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold text-[#241938]">ממשק ניהול ובקרה</h1>
            <p className="text-xs text-[#5a4c73]">
              כל פעולה מתועדת אוטומטית ב-<code>admin_logs</code> • מחובר/ת כ: {currentUser.display_name}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        {[
          { key: "analytics" as const, label: `סטטיסטיקות וכניסות (${pageViews.length})`, icon: BarChart3 },
          { key: "stores" as const, label: `תור בדיקת חנויות (${stores.length})`, icon: Scale },
          { key: "contacts" as const, label: `פניות משתמשים (${contactMessages.length})`, icon: LifeBuoy },
          { key: "suggestions" as const, label: `הצעות לחנויות (${storeSuggestions.length})`, icon: PlusCircle },
          { key: "disputes" as const, label: `מחלוקות (${disputes.length})`, icon: ShieldAlert },
          { key: "takedowns" as const, label: `בקשות הסרה (${takedowns.length})`, icon: ClipboardList },
          {
            key: "reports" as const,
            label: `דיווחים פתוחים (${reports.filter((r) => r.status === "open" || r.status === "in_review").length})`,
            icon: Flag,
          },
          { key: "banner" as const, label: "באנר מערכת", icon: Megaphone },
          { key: "logs" as const, label: `יומן פעולות (${adminLogs.length})`, icon: CheckCircle2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
                tab === t.key
                  ? "bg-[#4b2e83] text-white"
                  : "bg-white border border-[#e6dcfb] text-[#4b2e83] hover:bg-[#f3ecff]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div role="status" className="mt-4 rounded-2xl bg-emerald-100 p-3 text-xs font-bold text-emerald-900">
          {feedback}
        </div>
      )}

      <div className="mt-6">
        {tab === "analytics" && (() => {
          if (analyticsError) {
            return (
              <LoadErrorCard
                what="הסטטיסטיקות"
                message={analyticsError}
                onRetry={() => setReloadKey((key) => key + 1)}
              />
            );
          }
          const nowMs = Date.now();
          const dayAgo = nowMs - 86_400_000;
          const weekAgo = nowMs - 7 * 86_400_000;
          const monthAgo = nowMs - 30 * 86_400_000;

          const viewsToday = pageViews.filter((v) => new Date(v.created_at).getTime() >= dayAgo);
          const viewsWeek = pageViews.filter((v) => new Date(v.created_at).getTime() >= weekAgo);
          const viewsMonth = pageViews.filter((v) => new Date(v.created_at).getTime() >= monthAgo);
          const uniqueMonth = new Set(viewsMonth.map((v) => v.session_id)).size;

          const pathCounts = new Map<string, number>();
          for (const v of viewsMonth) {
            pathCounts.set(v.path, (pathCounts.get(v.path) ?? 0) + 1);
          }
          const topPaths = [...pathCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10);
          const maxCount = topPaths[0]?.[1] ?? 1;

          return (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="clay-card p-5">
                  <p className="text-xs font-bold text-[#66548a]">צפיות ב-24 שעות אחרונות</p>
                  <p className="mt-2 text-3xl font-extrabold text-[#4b2e83]">{viewsToday.length}</p>
                </div>
                <div className="clay-card p-5">
                  <p className="text-xs font-bold text-[#66548a]">צפיות ב-7 ימים אחרונים</p>
                  <p className="mt-2 text-3xl font-extrabold text-[#4b2e83]">{viewsWeek.length}</p>
                </div>
                <div className="clay-card p-5">
                  <p className="text-xs font-bold text-[#66548a]">צפיות ב-30 ימים אחרונים</p>
                  <p className="mt-2 text-3xl font-extrabold text-[#4b2e83]">{viewsMonth.length}</p>
                </div>
                <div className="clay-card p-5">
                  <p className="text-xs font-bold text-[#66548a]">ביקורים ייחודיים (30 יום)</p>
                  <p className="mt-2 text-3xl font-extrabold text-[#8a5a00]">{uniqueMonth}</p>
                </div>
              </div>

              <div className="clay-card p-6">
                <h2 className="text-base font-extrabold text-[#241938]">
                  העמודים והחנויות הכי נצפים (30 ימים אחרונים)
                </h2>
                {topPaths.length === 0 ? (
                  <p className="mt-4 text-sm text-[#5a4c73]">
                    עדיין אין נתוני צפיות — הנתונים יתחילו להצטבר אוטומטית מהביקור הבא באתר (עמוד הניהול עצמו אינו נספר).
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {topPaths.map(([p, count]) => (
                      <li key={p} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span dir="ltr" className="text-[#241938]">{p}</span>
                          <span className="text-[#4b2e83]">{count} צפיות</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#efe7fe]">
                          <div
                            className="h-full rounded-full bg-gradient-to-l from-[#4b2e83] to-[#f6d469]"
                            style={{ width: `${Math.max(6, Math.round((count / maxCount) * 100))}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })()}

        {tab === "stores" && (
          <div className="space-y-4">
            {stores.map((s) => (
              <div key={s.id} className="clay-card p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-bold text-[#241938]">{s.name_he}</h2>
                      <LegalityBadge
                        status={s.legality_status}
                        takedownRequested={s.takedown_requested}
                      />
                    </div>
                    <p className="mt-1 text-xs text-[#66548a]">
                      בדיקה אחרונה: {s.last_reviewed_at?.slice(0, 10) ?? "—"} • בדיקה הבאה:{" "}
                      {s.next_review_at?.slice(0, 10) ?? "—"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEditStore(s.id)}
                    className="rounded-full bg-[#efe7fe] px-4 py-2 text-xs font-bold text-[#4b2e83] hover:bg-[#4b2e83] hover:text-white"
                  >
                    עדכון סיווג / תקנון
                  </button>
                </div>

                {editingStoreId === s.id && (
                  <form onSubmit={saveStoreReview} className="mt-4 space-y-3 border-t border-[#efe7fe] pt-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold text-[#4b2e83] mb-1">סיווג חוקיות</label>
                        <select
                          value={legalityStatus}
                          onChange={(e) => setLegalityStatus(e.target.value as LegalityStatus)}
                          className="w-full rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] px-3 py-2 text-sm"
                        >
                          <option value="allowed">מותר (allowed)</option>
                          <option value="conditional">מותנה (conditional)</option>
                          <option value="prohibited">אסור (prohibited)</option>
                          <option value="unverified">לא נבדק (unverified)</option>
                        </select>
                      </div>
                      <label className="flex items-center gap-2 self-end pb-2 text-xs font-bold text-rose-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={takedownFlag}
                          onChange={(e) => setTakedownFlag(e.target.checked)}
                          className="h-4 w-4 accent-rose-700"
                        />
                        הסרה לבקשת חנות (יבטל בקשות פתוחות!)
                      </label>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4b2e83] mb-1">ציטוט תומך מהתקנון</label>
                      <textarea
                        rows={2}
                        required
                        value={quotedClause}
                        onChange={(e) => setQuotedClause(e.target.value)}
                        className="w-full rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] p-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4b2e83] mb-1">תנאים המוצגים למשתמש</label>
                      <textarea
                        rows={2}
                        value={conditions}
                        onChange={(e) => setConditions(e.target.value)}
                        className="w-full rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] p-2.5 text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button type="submit" className="clay-btn-primary px-5 py-2 text-xs font-bold">
                        שמירה ותיעוד בדיקה
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStoreId(null)}
                        className="rounded-full px-4 py-2 text-xs font-semibold text-[#5a4c73]"
                      >
                        ביטול
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "contacts" && (
          <div className="space-y-4">
            {contactsError ? (
              <LoadErrorCard
                what="הפניות"
                message={contactsError}
                onRetry={() => setReloadKey((key) => key + 1)}
              />
            ) : contactMessages.length === 0 ? (
              <div className="clay-card p-8 text-center text-sm text-[#5a4c73]">
                אין פניות משתמשים כרגע.
              </div>
            ) : (
              contactMessages.map((m) => (
                <div key={m.id} className="clay-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-[#241938]">{m.subject}</h2>
                    <span className="rounded-full bg-[#fef6d8] px-3 py-0.5 text-xs font-bold text-[#4a3204]">
                      {m.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#66548a]">
                    מאת: <strong>{m.sender_name}</strong> • קטגוריה: {m.category} • {m.created_at.slice(0, 10)}
                  </p>
                  <p className="text-sm text-[#382759] whitespace-pre-wrap">{m.message}</p>
                  {m.admin_reply ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950">
                      <strong>תגובה שנשלחה:</strong> {m.admin_reply}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={replyDrafts[m.id] ?? ""}
                        onChange={(e) => setReplyDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                        placeholder="כתוב תגובה למשתמש..."
                        className="flex-1 rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReplyContact(m)}
                        className="clay-btn-primary px-5 py-2 text-xs font-bold"
                      >
                        שלח מענה וסמן כטופל
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "suggestions" && (
          <div className="space-y-4">
            {suggestionsError ? (
              <LoadErrorCard
                what="הצעות החנויות"
                message={suggestionsError}
                onRetry={() => setReloadKey((key) => key + 1)}
              />
            ) : storeSuggestions.length === 0 ? (
              <div className="clay-card p-8 text-center text-sm text-[#5a4c73]">
                אין הצעות לחנויות חדשות כרגע.
              </div>
            ) : (
              storeSuggestions.map((s) => (
                <div key={s.id} className="clay-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-[#241938]">{s.store_name}</h2>
                    <span className="rounded-full bg-[#e7dbfd] px-3 py-0.5 text-xs font-bold text-[#3b226b]">
                      {s.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#66548a]">
                    הוצע ע״י: <strong>{s.submitter_name}</strong> •{" "}
                    <a href={s.website_url} target="_blank" rel="noopener noreferrer" className="underline text-[#4b2e83]">
                      אתר החנות
                    </a>
                    {s.terms_url && (
                      <>
                        {" "}•{" "}
                        <a href={s.terms_url} target="_blank" rel="noopener noreferrer" className="underline text-[#4b2e83]">
                          קישור לתקנון
                        </a>
                      </>
                    )}
                  </p>
                  <p className="text-sm text-[#382759]">{s.benefit_details}</p>
                  {s.status === "pending" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={replyDrafts[s.id] ?? ""}
                        onChange={(e) => setReplyDrafts((p) => ({ ...p, [s.id]: e.target.value }))}
                        placeholder="הערה למשתמש (אופציונלי)..."
                        className="flex-1 min-w-[200px] rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReviewSuggestion(s, "approved")}
                        className="rounded-full bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-900"
                      >
                        אישור הצעה
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewSuggestion(s, "rejected")}
                        className="rounded-full bg-rose-100 px-4 py-2 text-xs font-bold text-rose-900"
                      >
                        דחייה
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "disputes" && (
          <div className="space-y-4">
            {disputes.length === 0 ? (
              <div className="clay-card p-8 text-center text-sm text-[#5a4c73]">
                אין מחלוקות פתוחות כרגע.
              </div>
            ) : (
              disputes.map((d) => (
                <div key={d.id} className="clay-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-[#241938]">
                      {d.store_name_he} — {d.product_name}
                    </h2>
                    <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-900">
                      {d.status}
                    </span>
                  </div>
                  <p className="text-sm text-[#4e3f69]">
                    נפתח ע״י: <strong>{d.opened_by_name}</strong> • סיבה: {d.reason}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/requests/view?id=${d.request_id}`}
                      className="rounded-full border border-[#dfd2fb] px-4 py-1.5 text-xs font-bold text-[#4b2e83]"
                    >
                      צפייה ב-request_events ובצ׳אט
                    </Link>
                    {d.status === "open" && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void resolveDispute(d.id, "resolved_completed", "אושרה השלמה על ידי מנהל")
                          }
                          className="rounded-full bg-emerald-100 px-4 py-1.5 text-xs font-bold text-emerald-900"
                        >
                          סגירה כהושלמה
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void resolveDispute(d.id, "resolved_cancelled", "בוטלה על ידי מנהל")
                          }
                          className="rounded-full bg-slate-200 px-4 py-1.5 text-xs font-bold text-slate-800"
                        >
                          סגירה כמבוטלת
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "takedowns" && (
          <div className="space-y-3">
            {takedowns.length === 0 ? (
              <div className="clay-card p-8 text-center text-sm text-[#5a4c73]">
                אין בקשות הסרה או תיקון מחנויות כרגע.
              </div>
            ) : (
              takedowns.map((t) => (
                <div key={t.id} className="clay-card p-5 text-sm">
                  <p className="font-bold text-[#241938]">
                    {t.store_name_submitted} ({t.request_type === "takedown" ? "הסרה" : "תיקון"})
                  </p>
                  <p className="text-xs text-[#5a4c73]">
                    איש קשר: {t.contact_name} ({t.contact_role}) • {t.contact_email}
                  </p>
                  <p className="mt-2 text-[#382759]">{t.details}</p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "reports" && (
          <div className="space-y-4">
            {reportsError ? (
              <LoadErrorCard
                what="הדיווחים"
                message={reportsError}
                onRetry={() => setReloadKey((key) => key + 1)}
              />
            ) : reports.length === 0 ? (
              <div className="clay-card p-8 text-center text-sm text-[#5a4c73]">
                אין דיווחי משתמשים כרגע.
              </div>
            ) : (
              [...reports]
                .sort((a, b) => {
                  const weight = (status: Report["status"]) =>
                    status === "open" ? 0 : status === "in_review" ? 1 : 2;
                  return weight(a.status) - weight(b.status);
                })
                .map((r) => (
                  <div key={r.id} className="clay-card p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold text-[#241938]">
                        {REPORT_CATEGORY_LABELS[r.category] ?? r.category}
                      </h2>
                      <span
                        className={`rounded-full px-3 py-0.5 text-xs font-bold ${REPORT_STATUS_STYLES[r.status]}`}
                      >
                        {REPORT_STATUS_LABELS[r.status]}
                      </span>
                    </div>
                    <p className="text-xs text-[#66548a]">
                      מדווח/ת: <strong>{userNames[r.reporter_id] ?? "משתמש/ת"}</strong>
                      {r.reported_user_id && (
                        <>
                          {" "}• על: <strong>{userNames[r.reported_user_id] ?? "משתמש/ת"}</strong>
                        </>
                      )}{" "}
                      • {r.created_at.slice(0, 10)}
                    </p>
                    <p className="text-sm text-[#382759] whitespace-pre-wrap">{r.description}</p>
                    {r.admin_note && (
                      <div className="rounded-xl border border-[#dfd2fb] bg-[#f3ecff] p-3 text-xs text-[#3b226b]">
                        <strong>הערת מודרציה:</strong> {r.admin_note}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {r.request_id && (
                        <Link
                          href={`/requests/view?id=${r.request_id}`}
                          className="rounded-full border border-[#dfd2fb] px-4 py-1.5 text-xs font-bold text-[#4b2e83]"
                        >
                          צפייה בבקשה
                        </Link>
                      )}
                      {(r.status === "open" || r.status === "in_review") && (
                        <>
                          <input
                            value={replyDrafts[r.id] ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((p) => ({ ...p, [r.id]: e.target.value }))
                            }
                            placeholder="הערת מודרציה (תישלח למדווח/ת)..."
                            className="flex-1 min-w-[200px] rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] px-3 py-2 text-xs"
                          />
                          {r.status === "open" && (
                            <button
                              type="button"
                              onClick={() => void updateReport(r, "in_review")}
                              className="rounded-full bg-amber-100 px-4 py-2 text-xs font-bold text-amber-900"
                            >
                              קח לטיפול
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void updateReport(r, "resolved")}
                            className="rounded-full bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-900"
                          >
                            טופל — סגירה
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateReport(r, "dismissed")}
                            className="rounded-full bg-slate-200 px-4 py-2 text-xs font-bold text-slate-800"
                          >
                            דחייה
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        )}

        {tab === "banner" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await setSystemBanner(bannerText, bannerSeverity, true);
              setFeedback("באנר המערכת עודכן ופורסם בראש האתר.");
              setBannerText("");
            }}
            className="clay-card p-6 space-y-4 max-w-xl"
          >
            <h2 className="text-lg font-bold text-[#241938]">פרסום הודעת מערכת (באנר עליון)</h2>
            <textarea
              required
              rows={2}
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="הודעה חשובה לכלל המשתמשים..."
              className="w-full rounded-2xl border border-[#dfd2fb] bg-[#fbf9ff] p-3 text-sm"
            />
            <select
              value={bannerSeverity}
              onChange={(e) => setBannerSeverity(e.target.value as "info" | "warning" | "urgent")}
              className="rounded-xl border border-[#dfd2fb] bg-[#fbf9ff] px-3 py-2 text-sm"
            >
              <option value="info">מידע (צהוב רך)</option>
              <option value="warning">אזהרה</option>
              <option value="urgent">דחוף (אדום)</option>
            </select>
            <button type="submit" className="clay-btn-primary px-6 py-2.5 text-sm font-bold block">
              עדכון באנר פעיל
            </button>
          </form>
        )}

        {tab === "logs" && (
          <div className="clay-card p-5">
            <h2 className="text-base font-bold text-[#241938] mb-3">יומן פעולות מנהל (admin_logs)</h2>
            <ul className="space-y-2 text-xs">
              {adminLogs.map((log) => (
                <li key={log.id} className="rounded-xl bg-[#f7f3ff] p-3 flex flex-wrap justify-between gap-2">
                  <span>
                    <strong>{log.admin_name}</strong> — <code>{log.action}</code> ({log.target_type}:{" "}
                    {log.target_id})
                  </span>
                  <span className="text-[#66548a]">{log.created_at.slice(0, 16).replace("T", " ")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
