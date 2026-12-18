import { describe, it, expect } from "vitest";
import {
  certificateResult,
  companyResult,
  courseResult,
  groupResults,
  searchQuerySchema,
  userResult,
  userSearchWhere,
  type UserRow,
} from "@/lib/admin/search-rules";

describe("searchQuerySchema", () => {
  it("trims and collapses whitespace", () => {
    expect(searchQuerySchema.parse({ q: "  jane   smith " }).q).toBe("jane smith");
  });
  it("rejects queries shorter than 2 or longer than 100 characters", () => {
    expect(searchQuerySchema.safeParse({ q: " a " }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: "x".repeat(101) }).success).toBe(false);
    expect(searchQuerySchema.safeParse({}).success).toBe(false);
  });
});

describe("userSearchWhere", () => {
  it("matches a two-word query as first + last name too", () => {
    const where = userSearchWhere("jane smith");
    expect(where.OR).toHaveLength(4);
    expect(where.OR?.[3]).toEqual({
      AND: [
        { firstName: { contains: "jane", mode: "insensitive" } },
        { lastName: { contains: "smith", mode: "insensitive" } },
      ],
    });
  });
  it("uses only the three single-field matches for one word", () => {
    expect(userSearchWhere("jane").OR).toHaveLength(3);
  });
});

describe("result builders", () => {
  const user: UserRow = {
    id: "u1",
    email: "jane@example.com",
    firstName: "Jane",
    lastName: "Smith",
    staffRole: "NONE",
    protrackTier: "PRO",
    disabledAt: null,
    company: { name: "Airway Circle" },
  };

  it("describes a person by name, email and access", () => {
    expect(userResult(user)).toEqual({
      id: "u1",
      title: "Jane Smith",
      meta: "jane@example.com · Airway Circle · ProTrack Pro",
      href: "/admin/users/u1",
      tag: undefined,
    });
  });

  it("falls back to the email and flags suspended accounts", () => {
    const r = userResult({ ...user, firstName: null, lastName: null, disabledAt: new Date(), company: null, protrackTier: "FREE" });
    expect(r.title).toBe("jane@example.com");
    expect(r.meta).toBe("");
    expect(r.tag).toEqual({ label: "Suspended", tone: "critical" });
  });

  it("flags companies with no certificates", () => {
    expect(companyResult({ id: "c", name: "Co", certBalance: 0, contactEmail: null })).toMatchObject({
      meta: "0 certificates left",
      tag: { label: "No certificates" },
    });
    expect(companyResult({ id: "c", name: "Co", certBalance: 1, contactEmail: "a@b.co" }).meta).toBe(
      "1 certificate left · a@b.co",
    );
  });

  it("opens a certificate by legacy number only when that is what was searched", () => {
    const cert = {
      id: "x",
      attendeeName: "Pat Lee",
      attendeeEmail: "pat@example.com",
      legacyCertNumber: "DA245-0012",
      issuedAt: new Date("2026-03-04T12:00:00Z"),
      company: { name: "Co" },
      course: { courseIdNumber: "ACE-2026-0001" },
      event: null,
    };
    expect(certificateResult(cert, "da245-0012").href).toBe("/admin/certificates?q=da245-0012");
    expect(certificateResult(cert, "pat").href).toBe("/admin/certificates?q=pat%40example.com");
    expect(certificateResult(cert, "pat").meta).toBe("ACE-2026-0001 · Co · Mar 4, 2026");
  });

  it("tags retired and expired courses and links to the Courses tab", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    const base = {
      id: "k",
      courseIdNumber: "ACE-LEG-00023",
      expiresAt: new Date("2027-01-01T00:00:00Z"),
      retiredAt: null,
      companyId: "c1",
      company: { name: "Limitless" },
      application: { courseTitle: "Sleep" },
    };
    expect(courseResult(base, now)).toMatchObject({ href: "/admin/companies/c1?tab=courses", tag: undefined });
    expect(courseResult({ ...base, retiredAt: now }, now).tag?.label).toBe("Retired");
    expect(courseResult({ ...base, expiresAt: new Date("2026-01-01T00:00:00Z") }, now).tag?.label).toBe("Expired");
  });
});

describe("groupResults", () => {
  it("keeps a fixed order and drops empty groups", () => {
    const r = { id: "1", title: "t", meta: "m", href: "/" };
    expect(groupResults({ courses: [r], people: [r], companies: [] }).map((g) => g.key)).toEqual([
      "people",
      "courses",
    ]);
  });
});
