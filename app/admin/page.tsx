import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/auth";
import { loadDashboard } from "@/lib/dashboard/server";
import { DashboardView } from "./_dashboard/view";

export const metadata: Metadata = {
  title: "לוח בקרה", // the admin layout adds "| ניהול | <brand>"
  robots: { index: false, follow: false },
};

// A cold read of the month's orders makes up to 4 order.list calls spaced 1.1 s (cached an hour).
export const maxDuration = 60;

/**
 * /admin: the dashboard (owner request 2026-11-15): revenue of yesterday, the last 7 and 30 days in
 * an animated chart, the Telegram posts in a month calendar with each day's posts in a dialog, the
 * queue, and the SEO pages' state. The deals list moved to /admin/deals.
 */
export default async function AdminDashboard() {
  // The layout guards /admin too, but it does not re-run on client navigation (Next.js auth guide).
  await requireAdmin();
  const now = new Date();
  return <DashboardView d={await loadDashboard(now)} now={now} />;
}
