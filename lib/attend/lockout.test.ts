import { describe, it, expect } from "vitest";
import { decideAttempt, MAX_ATTEMPTS, retakesLeftText } from "@/lib/attend/lockout";

describe("decideAttempt", () => {
  it("allows three attempts in total", () => {
    expect(MAX_ATTEMPTS).toBe(3);
  });

  it("short-circuits when a passing cert already exists", () => {
    expect(decideAttempt({ passedExists: true, failedCount: 0 })).toEqual({
      kind: "already_certified",
    });
  });

  it("allows the first attempt with two retakes left", () => {
    expect(decideAttempt({ passedExists: false, failedCount: 0 })).toEqual({
      kind: "allowed",
      isFinalAttempt: false,
      retakesLeftIfFailed: 2,
    });
  });

  it("allows the first retake with one retake left", () => {
    expect(decideAttempt({ passedExists: false, failedCount: 1 })).toEqual({
      kind: "allowed",
      isFinalAttempt: false,
      retakesLeftIfFailed: 1,
    });
  });

  it("marks the third attempt final", () => {
    expect(decideAttempt({ passedExists: false, failedCount: 2 })).toEqual({
      kind: "allowed",
      isFinalAttempt: true,
      retakesLeftIfFailed: 0,
    });
  });

  it("locks out after MAX_ATTEMPTS fails", () => {
    expect(decideAttempt({ passedExists: false, failedCount: MAX_ATTEMPTS })).toEqual({
      kind: "locked_out",
    });
  });
});

describe("retakesLeftText", () => {
  it("pluralizes", () => {
    expect(retakesLeftText(1)).toBe("You can retake the quiz 1 more time.");
    expect(retakesLeftText(2)).toBe("You can retake the quiz 2 more times.");
  });
});
