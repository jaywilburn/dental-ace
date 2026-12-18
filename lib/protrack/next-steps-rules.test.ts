import { describe, it, expect } from "vitest";
import { categoryTag, nextSteps, MAX_CATEGORY_STEPS, type NextStepsInput } from "@/lib/protrack/next-steps-rules";
import type { CategoryProgress, RequirementProgress } from "@/lib/protrack/progress";

const cat = (name: string, required: number, earned: number): CategoryProgress => ({
  name,
  format: "ANY",
  required,
  earned,
  completed: Math.min(required, earned),
  needed: Math.max(0, required - earned),
  status: earned >= required ? "complete" : earned > 0 ? "in_progress" : "not_started",
});

function progress(over: Partial<RequirementProgress> = {}): RequirementProgress {
  return {
    totalRequired: 24,
    totalCompleted: 16.5,
    totalEarned: 16.5,
    remaining: 7.5,
    pct: 69,
    categories: [cat("Infection Control", 3, 2), cat("Ethics", 3, 1), cat("Jurisprudence", 1, 1)],
    status: "in_progress",
    ...over,
  };
}

function input(over: Partial<NextStepsInput> = {}): NextStepsInput {
  return {
    progress: progress(),
    stateName: "Texas",
    renewalDate: new Date("2027-09-30T12:00:00Z"),
    pending: { count: 0 },
    isFree: false,
    proPriceLabel: "$7/mo or $67/yr",
    ...over,
  };
}

describe("nextSteps", () => {
  it("is empty for a Pro member who is complete with nothing pending", () => {
    const done = progress({
      remaining: 0,
      totalCompleted: 24,
      totalEarned: 24,
      pct: 100,
      status: "complete",
      categories: [cat("Infection Control", 3, 3)],
    });
    expect(nextSteps(input({ progress: done }))).toEqual([]);
  });

  it("orders hours, short categories, pending, upgrade", () => {
    const steps = nextSteps(
      input({
        isFree: true,
        pending: {
          count: 1,
          first: { courseTitle: "Medical Emergencies", hours: 2, completedAt: new Date("2026-02-14T12:00:00Z") },
        },
      }),
    );
    expect(steps.map((s) => s.key)).toEqual([
      "hours",
      "category-Infection Control",
      "category-Ethics",
      "pending",
      "upgrade",
    ]);
  });

  it("names the short categories in the hours step", () => {
    const [hours] = nextSteps(input());
    expect(hours.title).toBe("Complete 7.5 more hours before Sep 30, 2027");
    expect(hours.detail).toBe("Include Infection Control and Ethics.");
    expect(hours.href).toBe("/protrack/upload");
  });

  it("caps category steps and uses singular hours", () => {
    const many = progress({
      categories: [cat("A", 2, 1), cat("B", 2, 1), cat("C", 2, 1), cat("D", 2, 1)],
    });
    const steps = nextSteps(input({ progress: many })).filter((s) => s.key.startsWith("category-"));
    expect(steps).toHaveLength(MAX_CATEGORY_STEPS);
    expect(steps[0].title).toBe("A is 1 hour short");
    expect(steps[0].detail).toBe("1 of 2 required hours so far.");
  });

  it("describes the first pending certificate and links to the filtered list", () => {
    const step = nextSteps(
      input({
        pending: {
          count: 2,
          first: { courseTitle: "Medical Emergencies", hours: 2, completedAt: new Date("2026-02-14T12:00:00Z") },
        },
      }),
    ).find((s) => s.key === "pending")!;
    expect(step.title).toBe("2 certificates are waiting for verification");
    expect(step.detail).toBe("Medical Emergencies (2 hours), completed Feb 14, 2026.");
    expect(step.href).toBe("/protrack/certificates?status=pending");
  });

  it("offers the upgrade only on the Free plan, with the real price", () => {
    expect(nextSteps(input({ isFree: false })).some((s) => s.key === "upgrade")).toBe(false);
    const up = nextSteps(input({ isFree: true })).find((s) => s.key === "upgrade")!;
    expect(up.detail).toContain("$7/mo or $67/yr");
    expect(up.href).toBe("/protrack/upgrade?gate=pro");
  });

  it("never links to a course catalog and has no em dashes", () => {
    const steps = nextSteps(input({ isFree: true, pending: { count: 1 } }));
    for (const s of steps) {
      expect(s.href).toMatch(/^\/protrack\//);
      expect(`${s.title} ${s.detail ?? ""} ${s.actionLabel}`).not.toContain("—");
    }
  });
});

describe("categoryTag", () => {
  it("reads complete, not started and hours left", () => {
    expect(categoryTag(cat("A", 3, 3))).toEqual({ label: "Complete", cls: "status-complete" });
    expect(categoryTag(cat("A", 3, 0))).toEqual({ label: "Not started", cls: "status-short" });
    expect(categoryTag(cat("A", 3, 2))).toEqual({ label: "1 hr left", cls: "status-progress" });
    expect(categoryTag(cat("A", 3, 0.5))).toEqual({ label: "2.5 hrs left", cls: "status-progress" });
  });
});
