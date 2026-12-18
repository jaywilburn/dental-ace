import type { AttentionChip, AttentionSeverity } from "@/lib/admin/attention-rules";

/*
  "Needs attention" for the Verify board overview (pure; no DB). Same shape
  and rendering as the admin inbox (lib/admin/attention-rules.ts); the loader
  is lib/board/attention.ts. Order: licensees past their deadline, then those
  due within the week, then deficiencies nobody has been notified about, then
  audits still running. Anything at zero is left out.
*/

export type BoardAttentionKey = "overdue" | "due-soon" | "needs-notice" | "active-audits";

export type BoardAttentionItem = {
  key: BoardAttentionKey;
  severity: AttentionSeverity;
  title: string;
  detail?: string;
  href: string;
  actionLabel: string;
  chips?: AttentionChip[];
};

export type LicenseeRef = { deficiencyId: string; name: string; licenseNumber: string };
export type BatchRef = { id: string; batchCode: string; name: string; count: number };

export type BoardAttentionInput = {
  overdue: LicenseeRef[];
  dueSoon: LicenseeRef[];
  /** Pending deficiencies with no initial notice, grouped by audit batch. */
  needsNotice: BatchRef[];
  activeAudits: BatchRef[];
};

/** Chips list at most this many licensees; the action opens the full list. */
export const CHIP_LIMIT = 12;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function licenseeChips(refs: LicenseeRef[]): AttentionChip[] {
  return refs.slice(0, CHIP_LIMIT).map((r) => ({
    key: r.deficiencyId,
    label: r.name,
    meta: r.licenseNumber,
    href: `/board/licensees/${encodeURIComponent(r.licenseNumber)}`,
  }));
}

export function boardAttentionItems(input: BoardAttentionInput): BoardAttentionItem[] {
  const items: BoardAttentionItem[] = [];

  if (input.overdue.length > 0) {
    const n = input.overdue.length;
    items.push({
      key: "overdue",
      severity: "critical",
      title: `${n} ${plural(n, "deficiency is", "deficiencies are")} past the response deadline`,
      detail: "Still missing CE hours after the deadline. Review and decide next steps",
      href: "/board/deficiencies?status=OVERDUE",
      actionLabel: "Review overdue",
      chips: licenseeChips(input.overdue),
    });
  }

  if (input.dueSoon.length > 0) {
    const n = input.dueSoon.length;
    items.push({
      key: "due-soon",
      severity: "high",
      title: `${n} ${plural(n, "deficiency is", "deficiencies are")} due within 7 days`,
      detail: "Their response deadline is coming up",
      href: "/board/deficiencies?status=DUE_SOON",
      actionLabel: "View due soon",
      chips: licenseeChips(input.dueSoon),
    });
  }

  const unnoticed = input.needsNotice.reduce((s, b) => s + b.count, 0);
  if (unnoticed > 0) {
    const first = input.needsNotice[0];
    items.push({
      key: "needs-notice",
      severity: "high",
      title: `${unnoticed} ${plural(unnoticed, "licensee has", "licensees have")} not been sent a deficiency notice`,
      detail: `In ${input.needsNotice.length} ${plural(input.needsNotice.length, "audit", "audits")}. Licensees only start their response window once notified`,
      href: `/board/notices/send?batch=${first.id}`,
      actionLabel: "Send notices",
      chips:
        input.needsNotice.length > 1
          ? input.needsNotice.map((b) => ({
              key: b.id,
              label: b.batchCode,
              meta: `${b.count} waiting`,
              href: `/board/notices/send?batch=${b.id}`,
            }))
          : undefined,
    });
  }

  if (input.activeAudits.length > 0) {
    const n = input.activeAudits.length;
    items.push({
      key: "active-audits",
      severity: "medium",
      title: `${n} ${plural(n, "audit is", "audits are")} still active`,
      detail: "Selected licensees are still being checked against their CE requirements",
      href: n === 1 ? `/board/audits/${input.activeAudits[0].id}` : "/board/audits",
      actionLabel: n === 1 ? "Open audit" : "View audits",
      chips:
        n > 1
          ? input.activeAudits.map((b) => ({
              key: b.id,
              label: b.batchCode,
              meta: `${b.count} selected`,
              href: `/board/audits/${b.id}`,
            }))
          : undefined,
    });
  }

  return items;
}
