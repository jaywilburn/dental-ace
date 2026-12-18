import { describe, expect, it } from "vitest";
import { errorReference, supportMailto } from "./reference";

describe("errorReference", () => {
  it("returns the digest Next attaches to a server error", () => {
    expect(errorReference("2841937465")).toBe("2841937465");
    expect(errorReference("  2841937465 ")).toBe("2841937465");
    expect(errorReference("1234567890@E394")).toBe("1234567890@E394");
  });

  it("returns null when there is nothing to show", () => {
    // Errors thrown in the browser carry no digest.
    expect(errorReference(undefined)).toBeNull();
    expect(errorReference(null)).toBeNull();
    expect(errorReference("")).toBeNull();
    expect(errorReference(12345)).toBeNull();
  });

  it("refuses anything that is not a short plain token", () => {
    expect(errorReference("<img src=x onerror=alert(1)>")).toBeNull();
    expect(errorReference("two words")).toBeNull();
    expect(errorReference("line\nbreak")).toBeNull();
    expect(errorReference("a".repeat(65))).toBeNull();
    expect(errorReference("abc")).toBeNull();
  });
});

describe("supportMailto", () => {
  it("is a plain link to the public address without a reference", () => {
    expect(supportMailto(null)).toBe("mailto:info@dentalace.org");
  });

  it("puts the reference in the subject, encoded", () => {
    expect(supportMailto("2841937465")).toBe(
      "mailto:info@dentalace.org?subject=Error%20reference%202841937465",
    );
    expect(supportMailto("1234567890@E394")).toBe(
      "mailto:info@dentalace.org?subject=Error%20reference%201234567890%40E394",
    );
  });
});
