import { describe, expect, it } from "vitest";
import {
  companyCertResult,
  companyCourseResult,
  companyCourseSearchWhere,
  companyEventResult,
  companyEventSearchWhere,
} from "./search-rules";

const now = new Date("2026-12-16T12:00:00Z");

describe("company search filters", () => {
  it("are always scoped to the signed-in company", () => {
    expect(companyCourseSearchWhere("air", "co-1")).toMatchObject({ companyId: "co-1", retiredAt: null, eventId: null });
    expect(companyEventSearchWhere("summit", "co-1")).toMatchObject({ companyId: "co-1" });
  });
});

describe("company search results", () => {
  it("a course opens its application page and flags expiry", () => {
    const base = {
      id: "c1",
      applicationId: "a1",
      courseIdNumber: "ACE-2026-00004",
      application: { courseTitle: "Airway" },
    };
    expect(companyCourseResult({ ...base, expiresAt: new Date("2027-01-01") }, now)).toEqual({
      id: "c1",
      title: "Airway",
      meta: "ACE-2026-00004",
      href: "/company/applications/a1",
      tag: undefined,
    });
    expect(companyCourseResult({ ...base, expiresAt: new Date("2026-01-01") }, now).tag?.label).toBe("Expired");
  });

  it("a draft event continues in the wizard by id; others open the event page", () => {
    const draft = companyEventResult({ id: "e1", name: "", eventIdNumber: null, eventDate: null, status: "DRAFT" });
    expect(draft).toMatchObject({ title: "Untitled event", meta: "Event", href: "/company/events/new?eventId=e1" });
    const approved = companyEventResult({
      id: "e2",
      name: "Summit",
      eventIdNumber: "ACE-EVT-2026-00003",
      eventDate: "2026-05-01",
      status: "APPROVED",
    });
    expect(approved).toMatchObject({ href: "/company/events/e2", tag: undefined });
  });

  it("a certificate opens the log filtered to that attendee", () => {
    const r = companyCertResult({
      id: "x",
      attendeeName: "Jane Smith",
      attendeeEmail: "jane+1@example.com",
      issuedAt: new Date("2026-03-02T12:00:00Z"),
      course: { courseIdNumber: "ACE-1", application: { courseTitle: "Airway" } },
      event: null,
    });
    expect(r.href).toBe("/company/certificates?q=jane%2B1%40example.com");
    expect(r.meta).toBe("jane+1@example.com · Airway · Mar 2, 2026");
  });
});
