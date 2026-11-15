// Development-only preview of the admin dashboard (/admin) with made-up orders, posts and SEO pages,
// so the chart, the calendar and its dialog can be looked at and screenshotted without signing in,
// AliExpress or the database. A 404 in production, noindex, disallowed in robots.txt (/dev/).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AdminAccount } from "@/app/admin/admin-account";
import { AdminShell } from "@/app/admin/admin-nav";
import { DashboardView } from "@/app/admin/_dashboard/view";
import type { AffiliateOrder } from "@/lib/aliexpress/orders";
import { dashboardPeriods } from "@/lib/dashboard/revenue";
import type { CalendarPost } from "@/lib/dashboard/server";
import { nextSeoRun } from "@/lib/dashboard/seo";
import { isoToZonedLocal, PACIFIC_TIME_ZONE } from "@/lib/deals/time";
import { addDays, israelToday } from "@/lib/revenue/range";

export const metadata: Metadata = {
  title: "תצוגה מקדימה: לוח בקרה",
  robots: { index: false, follow: false },
};

const TITLES = [
  "שואב אבק רובוטי עם תחנת ריקון אוטומטית",
  "מטגנת אוויר 5 ליטר עם בקרת מגע",
  "מאוורר צוואר נייד נטען",
  "מכונת קפה אספרסו חצי אוטומטית",
  "מייבש שיער מקצועי במהירות גבוהה",
  "מנורת לילה עם חיישן תנועה",
];

const POST =
  "שקט בבית, רצפה נקייה 🏠\nשואב רובוטי שמרוקן את עצמו לתחנה.\n✅ מיפוי לייזר של כל הבית\n✅ שאיבה ושטיפה יחד\n✅ ריקון אוטומטי לשבועות\nשווה לבדוק עכשיו 👇\n🏷️ לפני הנחה: ₪1,290\n💰 אחרי הנחה: ₪890 (31% הנחה)";

export default async function DashboardPreview({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  await connection();
  // ?day=today (or a "YYYY-MM-DD") opens that day's posts in the dialog.
  const dayParam = (await searchParams).day;
  const now = new Date();
  // Made-up orders: a few a day over 30 days, a pattern rather than chance, so screenshots repeat.
  const orders: AffiliateOrder[] = [];
  for (let d = 0; d < 30; d++) {
    for (let k = 0; k < ((d * 7) % 5) + (d % 3 === 0 ? 2 : 0); k++) {
      const at = new Date(now.getTime() - d * 86_400_000 - (k * 3 + 1) * 3_600_000);
      const commission = 0.2 + ((d * 13 + k * 7) % 11) / 8;
      orders.push({
        id: `${d}-${k}`,
        status: "Payment Completed",
        paidTime: isoToZonedLocal(at.toISOString(), PACIFIC_TIME_ZONE).replace("T", " ") + ":00",
        productId: String(d),
        productTitle: null,
        productCount: 1,
        paidAmount: commission * 14,
        estimatedCommission: commission,
        finishedCommission: null,
        commissionRatePct: 7,
        currency: "USD",
        isNewBuyer: null,
      });
    }
  }
  const today = israelToday(now);
  const times = ["09:00", "12:00", "15:00", "18:00", "20:00", "22:00"];
  const posts: CalendarPost[] = [];
  for (let d = -12; d <= 5; d++) {
    const day = addDays(today, d);
    const n = d < 0 ? 2 + (Math.abs(d) % 3) : d === 0 ? 4 : 6 - (d % 2);
    for (let i = 0; i < n; i++) {
      posts.push({
        id: `${day}-${i}`,
        productId: "1005006000000000",
        day,
        time: times[i],
        status: d < 0 || (d === 0 && i < 2) ? "posted" : "scheduled",
        title: TITLES[(i + Math.abs(d)) % TITLES.length],
        image: null,
        post: POST,
        price: 890,
      });
    }
  }
  return (
    <AdminShell previewPath="/admin" account={<AdminAccount email="owner@example.com" />}>
      <DashboardView
        now={now}
        openDay={
          dayParam === "today"
            ? today
            : typeof dayParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dayParam)
              ? dayParam
              : null
        }
        d={{
          periods: dashboardPeriods(orders, now, 3.16),
          ordersError: null,
          fx: { rate: 3.16, publishedAt: now.toISOString(), source: "boi" },
          counts: {
            yesterday: { clicks: 21, searches: 64 },
            week: { clicks: 118, searches: 402 },
            month: { clicks: 509, searches: 1630 },
          },
          posts,
          pending: 9,
          seo: {
            published: 10,
            fresh: 7,
            due: 3,
            lastAttempt: new Date(now.getTime() - 8 * 3_600_000).toISOString(),
            nextRun: nextSeoRun(now),
            attention: [
              {
                slug: "אוזניות-לריצה",
                query: "אוזניות לריצה",
                title: "אוזניות לריצה עמידות למים",
                ageDays: 9,
                reason: "התוצאות ישנות וממתינות לרענון הלילי.",
              },
              {
                slug: "מחזיק-טלפון-לרכב",
                query: "מחזיק טלפון לרכב",
                title: "מחזיק טלפון לרכב",
                ageDays: null,
                reason: "עוד אין תוצאות שמורות. הרענון הלילי יאסוף אותן.",
              },
            ],
          },
        }}
      />
    </AdminShell>
  );
}
