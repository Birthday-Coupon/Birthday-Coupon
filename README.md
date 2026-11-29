# מתנת יום הולדת (Birthday Gift IL)

פלטפורמה קהילתית חינמית (RTL עברית) המחברת בין בעלי הטבות יום הולדת במועדוני לקוחות מאושרים לבין קונים בישראל — בלי לשתף סיסמאות, קופונים אישיים או פרטי אשראי.

## פריסה חיה
- **אתר חי (GitHub Pages):** https://birthday-coupon.github.io/Birthday-Coupon/
- **אוטומציית פריסה:** כל דחיפה ל-`main` מפעילה את `.github/workflows/deploy-pages.yml` (Typecheck → Unit Tests → Static Export → GitHub Pages).
- **מסד נתונים, אימות, RLS ו-Cron:** פועל על Supabase (`pg_cron` מריץ את `public.run_scheduled_maintenance()` אוטומטית מדי שעה).

## ארכיטקטורה טכנולוגית
- **Frontend & Server:** Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 (RTL עברית, נגישות WCAG 2.1 AA, עיצוב תלת-ממד פסטלי לבנדר וצהוב חמאתי).
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth + Row Level Security (RLS) מלא על כל טבלה + פונקציות RPC אטומיות למניעת מירוצים (Race Conditions).
- **התראות:** התראות in-app (טבלת `notifications` + Realtime) והתראות דפדפן דרך Service Worker. **אין שליחת מייל ואין Push ברקע** — `email_enabled` נשאר `false` בכוונה, ולכן משתמש שלא נכנס לאתר לא יקבל עדכון. שכבת מייל (Resend) טרם מומשה.
- **Deployment & Cron:** GitHub Pages (static export) + Supabase `pg_cron`. אין שרת Node בייצור, ולכן אין API routes ואין Vercel Cron.

## מכונת מצבים (State Machines — סעיף 5)
### סטטוס הטבה (`benefit_status`)
`pending_verification` → `active` ⇄ `hidden` | `active` → `reserved` → `redeemed` | `expired` | `removed`

### סטטוס בקשה (`request_status`)
- `pending` → `accepted` | `declined` | `info_requested` | `cancelled` | `expired` (72 שעות)
- `info_requested` → `pending` | `accepted` | `declined` | `cancelled` | `expired`
- `accepted` → `purchased` | `cancelled` | `expired` (7 ימים). אישור בקשה נועל את ההטבה ל-`reserved` ודוחה אוטומטית בקשות ממתינות אחרות (`accept_purchase_request` RPC).
- `purchased` → `completed` (באישור הקונה בלבד — **אין השלמה אוטומטית!**) | `disputed` (אין ביטול לאחר רכישה).
- `disputed` → `resolved_completed` | `resolved_cancelled` (מנהל בלבד).

## מדיניות הרשאות ופרטיות (RLS)
- כל הטבלאות ב-`supabase/migrations/0001_initial_schema.sql` מוגנות ב-`ENABLE ROW LEVEL SECURITY`.
- **הפרדת מידע אישי:** תאריך לידה מלא וטלפון נשמרים אך ורק ב-`user_private` (גישה לבעל החשבון בלבד), ואינם קיימים ב-`public.users`.
- **הפרדת תפקידים:** תפקידים (`user`, `content_manager`, `admin`) מנוהלים בטבלה נפרדת `user_roles`.
- **שער חוקיות:** ברירת מחדל מחמירה — חנויות `prohibited` ו-`unverified` מוצגות למידע בלבד עם `noindex` וללא אפשרות לפרסם הטבות או לשלוח בקשות.

## סדר הפעלת משימות מתוזמנות (Scheduled Jobs)
הפונקציה `public.run_scheduled_maintenance()` ב-`supabase/migrations/0002_scheduled_jobs.sql` (מופעלת אוטומטית כל שעה דרך `pg_cron` ב-Supabase, כפי שמגדירה `0003_transition_rpc_and_cron.sql`; אין צורך ב-Vercel Cron מפני שהאתר נבנה כ-static export):
1. פקיעת בקשות `pending`/`info_requested` לאחר 72 שעות.
2. פקיעת בקשות `accepted` לאחר 7 ימים והחזרת ההטבה ל-`active` אם חלון הזכאות (לפי `Asia/Jerusalem`) עדיין פתוח.
3. פתיחת בירור מנהל (`disputed`) אוטומטית לבקשות `purchased` לאחר 14 יום ללא אישור קונה.
4. פקיעת הטבות `active` שחלון הזכאות שלהן הסתיים (תוך שמירה על בקשות שכבר אושרו עד 7 ימים).
5. שליחת התראת 7 ימים לפני תום חלון זכאות לבעלי הטבות.

## הרצה מקומית ובדיקות
```bash
npm install
npm run test       # בדיקות יחידה (State Machine, Eligibility, Legality Gate, Notification/Watch view models)
npm run typecheck  # בדיקת TypeScript
npm run lint       # ESLint
npm run build      # בניית ייצור
npm run dev        # פיתוח מקומי (http://localhost:3000)
```

## חיבור ל-Supabase ופריסה

האתר נבנה כ-static export ומוגש מ-GitHub Pages. אין שרת Node בייצור, ולכן אין API routes ואין Vercel Cron — כל המשימות המתוזמנות רצות ב-`pg_cron` שבתוך Supabase.

1. צור פרויקט חדש ב-[Supabase](https://supabase.com/dashboard).
2. פתח את **SQL Editor** והרץ את **כל** קבצי `supabase/migrations/` לפי הסדר המספרי, `0001` עד `0018`. מיגרציות `0016`–`0018` (תאריך ישראל בחלון הזכאות, הרשאות צוות לדיווחים, התראת צוות על דיווח חדש) לא רצות מעצמן ושכחה שלהן משאירה את ממשק הניהול וההתראות חלקיים.
3. הרץ את `supabase/seed/stores_seed.sql` ואת `stores_seed_batch2.sql`, וודא ש-`pg_cron` פעיל (התזמון של `run_scheduled_maintenance()` מוגדר ב-`0003`).
4. ב-**Project Settings → API** העתק את `Project URL` ואת ה-`anon public key`.
5. ב-GitHub: **Settings → Secrets and variables → Actions → Variables** הגדר `NEXT_PUBLIC_SUPABASE_URL` ו-`NEXT_PUBLIC_SUPABASE_ANON_KEY`. הם נקראים בזמן build, ולכן כל שינוי בהם מחייב build מחדש.
6. ב-Supabase: **Authentication → URL Configuration** הוסף את כתובת האתר ואת `<origin>/auth/reset/` ל-Redirect URLs, אחרת קישור איפוס הסיסמה לא יחזור לאתר.
7. דחיפה ל-`main` מפעילה את `deploy-pages.yml`, ו-`ci.yml` מריץ typecheck, lint, unit tests ו-build על כל PR.

`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_PROVIDER` ו-`CRON_SECRET` ב-`.env.example` נשארו משלב תכנון קודם ואינם בשימוש: אין לקוח או workflow שקורא אותם, ואין להעביר אותם לקוד לקוח.

## מסמכים נוספים
- [הנחיות מדיניות תוכן וחוקיות לצוות הניהול](docs/CONTENT_AND_LEGAL_POLICY.md)
- [בדיקות אימות RLS](supabase/tests/rls_verification.sql)
