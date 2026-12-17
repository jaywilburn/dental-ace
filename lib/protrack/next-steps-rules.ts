import { formatHours, type RequirementProgress } from "@/lib/protrack/progress";

/*
  "Your next steps" on the ProTrack dashboard (pure; no DB). A short personal
  checklist built only from the licensee's own data, each item with one
  action. Order: hours still needed before renewal, the categories that are
  short (at most MAX_CATEGORY_STEPS), certificates waiting for verification,
  then the Pro upgrade for Free accounts. Every action opens an existing
  ProTrack page; ProTrack has no course catalog, so nothing links to one.
*/

export type StepTone = "teal" | "warn" | "muted";
export type StepIcon = "clock" | "alert" | "file" | "star";

export type NextStep = {
  key: string;
  tone: StepTone;
  icon: StepIcon;
  title: string;
  detail?: string;
  href: string;
  actionLabel: string;
};

export const MAX_CATEGORY_STEPS = 2;

export type NextStepsInput = {
  progress: RequirementProgress;
  stateName: string;
  renewalDate: Date;
  pending: { count: number; first?: { courseTitle: string; hours: number; completedAt: Date } };
  isFree: boolean;
  /** "$7/mo or $67/yr", from the billing catalog. */
  proPriceLabel: string;
};

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function hours(n: number): string {
  return `${formatHours(n)} ${n === 1 ? "hour" : "hours"}`;
}

export function nextSteps(input: NextStepsInput): NextStep[] {
  const { progress } = input;
  const steps: NextStep[] = [];
  const short = progress.categories.filter((c) => c.needed > 0);

  if (progress.remaining > 0) {
    const names = short.map((c) => c.name);
    steps.push({
      key: "hours",
      tone: "teal",
      icon: "clock",
      title: `Complete ${formatHours(progress.remaining)} more ${progress.remaining === 1 ? "hour" : "hours"} before ${dateFmt.format(input.renewalDate)}`,
      detail:
        names.length > 0
          ? `Include ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}.`
          : "Any approved CE course counts toward your total.",
      href: "/protrack/upload",
      actionLabel: "Upload certificate",
    });
  }

  for (const c of short.slice(0, MAX_CATEGORY_STEPS)) {
    steps.push({
      key: `category-${c.name}`,
      tone: "warn",
      icon: "alert",
      title: `${c.name} is ${hours(c.needed)} short`,
      detail: `${formatHours(c.earned)} of ${formatHours(c.required)} required hours so far.`,
      href: "/protrack/states",
      actionLabel: "See requirement",
    });
  }

  if (input.pending.count > 0) {
    const n = input.pending.count;
    const f = input.pending.first;
    steps.push({
      key: "pending",
      tone: "muted",
      icon: "file",
      title: `${n} ${n === 1 ? "certificate is" : "certificates are"} waiting for verification`,
      detail: f
        ? `${f.courseTitle} (${hours(f.hours)}), completed ${dateFmt.format(f.completedAt)}.`
        : undefined,
      href: "/protrack/certificates?status=pending",
      actionLabel: "View status",
    });
  }

  if (input.isFree) {
    steps.push({
      key: "upgrade",
      tone: "teal",
      icon: "star",
      title: "Upgrade to Pro for renewal reminders and a board-ready PDF",
      detail: `Get deadline alerts and export your full CE history anytime, for ${input.proPriceLabel}.`,
      href: "/protrack/upgrade?gate=pro",
      actionLabel: "Upgrade to Pro",
    });
  }

  return steps;
}

/** The status tag on a category card. */
export function categoryTag(c: { needed: number; status: "complete" | "in_progress" | "not_started" }): {
  label: string;
  cls: "status-complete" | "status-short" | "status-progress";
} {
  if (c.status === "complete" || c.needed <= 0) return { label: "Complete", cls: "status-complete" };
  if (c.status === "not_started") return { label: "Not started", cls: "status-short" };
  return { label: `${formatHours(c.needed)} ${c.needed === 1 ? "hr" : "hrs"} left`, cls: "status-progress" };
}
