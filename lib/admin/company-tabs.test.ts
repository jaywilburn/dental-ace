import { describe, it, expect } from "vitest";
import {
  certBalanceState,
  companyOkMessage,
  companyTabHref,
  resolveCompanyTab,
  visibleCompanyTabs,
} from "@/lib/admin/company-tabs";

describe("resolveCompanyTab", () => {
  it("defaults to overview", () => {
    expect(resolveCompanyTab({}, true)).toBe("overview");
    expect(resolveCompanyTab({ tab: "nonsense" }, true)).toBe("overview");
  });

  it("returns to the tab of the action that just ran", () => {
    expect(resolveCompanyTab({ ok: "course-retired" }, true)).toBe("courses");
    expect(resolveCompanyTab({ ok: "course-added" }, true)).toBe("courses");
    expect(resolveCompanyTab({ ok: "draft-discarded" }, true)).toBe("courses");
    expect(resolveCompanyTab({ ok: "credits" }, true)).toBe("billing");
    expect(resolveCompanyTab({ ok: "balance" }, true)).toBe("billing");
    expect(resolveCompanyTab({ ok: "feature" }, true)).toBe("settings");
    expect(resolveCompanyTab({ ok: "renamed" }, true)).toBe("settings");
    expect(resolveCompanyTab({ ok: "api-revoked" }, true)).toBe("settings");
    expect(resolveCompanyTab({ ok: "unknown" }, true)).toBe("overview");
  });

  it("lets an explicit tab win over the ok code", () => {
    expect(resolveCompanyTab({ tab: "billing", ok: "course-added" }, true)).toBe("billing");
  });

  it("falls back to overview when the events tab is hidden", () => {
    expect(resolveCompanyTab({ tab: "events" }, false)).toBe("overview");
    expect(resolveCompanyTab({ tab: "events" }, true)).toBe("events");
  });
});

describe("visibleCompanyTabs", () => {
  it("hides the events tab when there is nothing to show", () => {
    expect(visibleCompanyTabs(false)).toEqual(["overview", "courses", "billing", "settings"]);
    expect(visibleCompanyTabs(true)).toContain("events");
  });
});

describe("companyTabHref", () => {
  it("keeps the overview URL bare", () => {
    expect(companyTabHref("c1", "overview")).toBe("/admin/companies/c1");
    expect(companyTabHref("c1", "courses")).toBe("/admin/companies/c1?tab=courses");
  });
});

describe("companyOkMessage", () => {
  it("keeps the existing banner copy", () => {
    expect(companyOkMessage("credits")).toBe("Application credits updated.");
    expect(companyOkMessage("balance")).toBe("Certificate balance updated.");
    expect(companyOkMessage("feature", { title: "Event surveys", on: true })).toBe(
      "Event surveys turned on for this company.",
    );
    expect(companyOkMessage("api-revoked")).toBe("Access revoked. It stopped working immediately.");
    expect(companyOkMessage("whatever")).toBe("Change saved.");
  });
});

describe("certBalanceState", () => {
  it("flags empty and low balances", () => {
    expect(certBalanceState(0, 10)).toBe("empty");
    expect(certBalanceState(10, 10)).toBe("low");
    expect(certBalanceState(11, 10)).toBe("ok");
  });
});
