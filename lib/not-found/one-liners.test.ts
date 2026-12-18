import { describe, expect, it } from "vitest";
import { ONE_LINERS, oneLinerAt, randomOneLinerIndex } from "./one-liners";

/*
  Word stems a joke must not contain, because they are the platform's own
  vocabulary for a real record. "This page earned 0.0 CE hours." shipped in
  the first draft and reads as a fact when a board user has just looked up a
  licensee, so the list covers units and outcomes, not only verdicts.
*/
const RECORD_WORDS =
  /accredit|audit|invalid|expir|revok|den(y|ied)|fail|certificat|licens|\bCE\b|credit|hour|course|approv|reject|pass|laps|suspend|deficien|complian|void|quiz/i;

describe("404 one-liners", () => {
  it("has several distinct lines to rotate through", () => {
    expect(ONE_LINERS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(ONE_LINERS).size).toBe(ONE_LINERS.length);
  });

  it.each(ONE_LINERS)("follows the brand copy rules: %s", (line) => {
    // Plain ASCII only. That rules out em and en dashes and every emoji
    // (CLAUDE.md, Brand Rules) without a list of code points to keep current.
    expect(line).toMatch(/^[\x20-\x7E]+$/);
    // A complete sentence.
    expect(line).toMatch(/^[A-Z].*\.$/);
    // The headline reserves two lines; 55 characters is what fits in two at
    // phone width. A longer line still shows, it just nudges the buttons down.
    expect(line.length).toBeLessThanOrEqual(55);
  });

  it.each(ONE_LINERS)("cannot be read as a statement about a real record: %s", (line) => {
    expect(line).not.toMatch(RECORD_WORDS);
  });

  it("the record-word guard catches the phrasings it exists for", () => {
    for (const bad of [
      "This page is not accredited.",
      "This page earned 0.0 CE hours.",
      "This course did not pass its quiz.",
      "This link fails every check.",
      "This page expires today.",
      "Your credits are gone.",
    ]) {
      expect(bad).toMatch(RECORD_WORDS);
    }
  });

  it("wraps any index onto the list", () => {
    expect(oneLinerAt(0)).toBe(ONE_LINERS[0]);
    expect(oneLinerAt(ONE_LINERS.length)).toBe(ONE_LINERS[0]);
    expect(oneLinerAt(ONE_LINERS.length + 2)).toBe(ONE_LINERS[2]);
    expect(oneLinerAt(-1)).toBe(ONE_LINERS[ONE_LINERS.length - 1]);
  });

  it("picks a random index inside the list", () => {
    expect(randomOneLinerIndex(() => 0)).toBe(0);
    expect(randomOneLinerIndex(() => 0.999999)).toBe(ONE_LINERS.length - 1);
    expect(randomOneLinerIndex(() => 0.5)).toBe(Math.floor(ONE_LINERS.length / 2));
  });
});
