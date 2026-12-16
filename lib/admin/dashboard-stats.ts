import "server-only";
import { prisma } from "@/lib/prisma";
import { memberDisplayName } from "@/lib/admin/company-members";
import { fillMonths, type MonthCount } from "@/lib/admin/dashboard-stats-rules";

/*
  Numbers, chart and activity feed under the dashboard's "Needs attention"
  list. Certificates per month counts passed, non-superseded issued
  certificates (the same rows the Certificate Log shows), so a failed attempt
  or a hidden legacy duplicate never inflates the chart.
*/

export type DashboardNumbers = {
  companies: number;
  certsIssued: number;
  pendingReview: number;
  lowBalance: number;
  proSubscribers: number;
  users: number;
};

export type TopCompany = {
  id: string;
  name: string;
  certs: number;
  users: number;
  certsLeft: number;
  certAlertThreshold: number;
};
export type ActivityEntry = { id: string; actor: string; summary: string; createdAt: Date };

export type DashboardStats = {
  numbers: DashboardNumbers;
  months: MonthCount[];
  topCompanies: TopCompany[];
  activity: ActivityEntry[];
};

export async function loadDashboardStats(now = new Date()): Promise<DashboardStats> {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const [
    companies, certAgg, pendingApps, pendingEvents, lowBalance, proSubscribers, users,
    monthRows, top, audit,
  ] = await Promise.all([
    prisma.company.count(),
    prisma.company.aggregate({ _sum: { totalCertsIssued: true } }),
    prisma.courseApplication.count({ where: { status: "PENDING", eventId: null } }),
    prisma.event.count({ where: { status: "PENDING" } }),
    prisma.$queryRaw<{ count: bigint }[]>`
      select count(*)::bigint as count from public.companies
      where cert_balance <= cert_alert_threshold`,
    prisma.user.count({ where: { protrackTier: "PRO" } }),
    prisma.user.count(),
    prisma.$queryRaw<{ month: string; count: number }[]>`
      select to_char(date_trunc('month', issued_at at time zone 'UTC'), 'YYYY-MM') as month,
        count(*)::int as count
      from public.issued_certificates
      where passed = true and superseded_at is null and issued_at >= ${since}
      group by 1`,
    prisma.company.findMany({
      orderBy: [{ totalCertsIssued: "desc" }, { name: "asc" }],
      take: 6,
      select: {
        id: true, name: true, totalCertsIssued: true, certBalance: true, certAlertThreshold: true,
        _count: { select: { users: true } },
      },
    }),
    prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true, summary: true, createdAt: true,
        actor: { select: { email: true, firstName: true, lastName: true } },
      },
    }),
  ]);

  return {
    numbers: {
      companies,
      certsIssued: certAgg._sum.totalCertsIssued ?? 0,
      pendingReview: pendingApps + pendingEvents,
      lowBalance: Number(lowBalance[0]?.count ?? 0),
      proSubscribers,
      users,
    },
    months: fillMonths(monthRows, now),
    topCompanies: top.map((c) => ({
      id: c.id,
      name: c.name,
      certs: c.totalCertsIssued,
      users: c._count.users,
      certsLeft: c.certBalance,
      certAlertThreshold: c.certAlertThreshold,
    })),
    activity: audit.map((a) => ({
      id: a.id,
      actor: memberDisplayName(a.actor),
      summary: a.summary,
      createdAt: a.createdAt,
    })),
  };
}
