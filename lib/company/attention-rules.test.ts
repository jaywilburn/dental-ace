import { describe, expect, it } from "vitest";
import { companyAttentionItems, resumableApplicationDraft, type CompanyAttentionInput } from "./attention-rules";

const base: CompanyAttentionInput = {
  certBalance: 100,
  certAlertThreshold: 25,
  liveLinks: 3,
  missingQuiz: [],
  rejected: [],
  drafts: [],
};

describe("companyAttentionItems", () => {
  it("is empty when nothing needs attention (all clear)", () => {
    expect(companyAttentionItems(base)).toEqual([]);
  });

  it("flags paused links as critical when the balance is 0 and links are live", () => {
    const [item] = companyAttentionItems({ ...base, certBalance: 0 });
    expect(item).toMatchObject({ key: "links-paused", severity: "critical", href: "/company/buy/certs" });
    expect(item.detail).toContain("3 links");
  });

  it("a zero balance with no live links is high, not critical", () => {
    const [item] = companyAttentionItems({ ...base, certBalance: 0, liveLinks: 0 });
    expect(item).toMatchObject({ key: "no-certs", severity: "high" });
  });

  it("flags a balance at or under the alert level as low, and only one balance row ever shows", () => {
    const items = companyAttentionItems({ ...base, certBalance: 25 });
    expect(items.map((i) => i.key)).toEqual(["low-balance"]);
    expect(items[0].title).toBe("Low certificate balance: 25 left, alert at 25");
    expect(companyAttentionItems({ ...base, certBalance: 26 })).toEqual([]);
  });

  it("missing quiz asks the provider to contact AADB and lists the courses", () => {
    const [item] = companyAttentionItems({
      ...base,
      missingQuiz: [
        { id: "c1", title: "Airway Basics", courseIdNumber: "ACE-LEG-00001" },
        { id: "c2", title: "Sedation", courseIdNumber: "ACE-LEG-00002" },
      ],
    });
    expect(item.title).toBe("2 courses have no quiz, so attendees cannot get a certificate");
    expect(item.href.startsWith("mailto:info@dentalace.org")).toBe(true);
    expect(item.chips?.map((c) => c.meta)).toEqual(["ACE-LEG-00001", "ACE-LEG-00002"]);
  });

  it("one rejection links straight to it; several link to the list with chips", () => {
    const one = companyAttentionItems({
      ...base,
      rejected: [{ kind: "event", id: "e1", title: "Spring Summit" }],
    })[0];
    expect(one).toMatchObject({ href: "/company/events/e1", actionLabel: "Revise", detail: "Spring Summit" });
    expect(one.chips).toBeUndefined();

    const many = companyAttentionItems({
      ...base,
      rejected: [
        { kind: "application", id: "a1", title: "Course A" },
        { kind: "event", id: "e1", title: "Spring Summit" },
      ],
    })[0];
    expect(many.title).toBe("2 submissions were not approved, revise and resubmit for free");
    expect(many.chips?.map((c) => c.href)).toEqual(["/company/applications/a1", "/company/events/e1"]);
  });

  it("an event draft continues by its explicit id, an application draft through the wizard", () => {
    const [ev] = companyAttentionItems({ ...base, drafts: [{ kind: "event", id: "e9", title: "Fall Event" }] });
    expect(ev.href).toBe("/company/events/new?eventId=e9");
    const [app] = companyAttentionItems({ ...base, drafts: [{ kind: "application", id: "a9", title: "Course" }] });
    expect(app.href).toBe("/company/applications/new");
  });

  it("orders turned-away attendees first and drafts last", () => {
    const keys = companyAttentionItems({
      ...base,
      certBalance: 0,
      missingQuiz: [{ id: "c1", title: "A", courseIdNumber: "X" }],
      rejected: [{ kind: "application", id: "a1", title: "B" }],
      drafts: [{ kind: "application", id: "a2", title: "C" }],
    }).map((i) => i.key);
    expect(keys).toEqual(["links-paused", "missing-quiz", "rejected", "drafts"]);
  });
});

describe("resumableApplicationDraft", () => {
  it("lists the newest application draft when it has content", () => {
    expect(
      resumableApplicationDraft({ id: "a1", courseTitle: "Implants 101", applicationData: { courseTitle: "Implants 101" } }),
    ).toEqual({ kind: "application", id: "a1", title: "Implants 101" });
  });

  it("lists nothing when the newest draft is empty, since Continue would open a blank form", () => {
    expect(resumableApplicationDraft({ id: "a2", courseTitle: null, applicationData: {} })).toBeNull();
    expect(resumableApplicationDraft(null)).toBeNull();
  });

  it("names an untitled draft", () => {
    expect(resumableApplicationDraft({ id: "a3", courseTitle: null, applicationData: { organizationName: "X" } })?.title).toBe(
      "Untitled course",
    );
  });
});
