import { describe, expect, it } from "vitest";
import { emailIs } from "@/lib/attend/email-match";

describe("emailIs", () => {
  it("escapes underscore, percent and backslash, so they match only themselves", () => {
    expect(emailIs("jane_doe@x.com").equals).toBe("jane\\_doe@x.com");
    expect(emailIs("50%off@x.com").equals).toBe("50\\%off@x.com");
    expect(emailIs("a\\b@x.com").equals).toBe("a\\\\b@x.com");
    expect(emailIs("a_b_c%@x.com").equals).toBe("a\\_b\\_c\\%@x.com");
  });

  it("lowercases, matches any case, and leaves an ordinary address alone", () => {
    expect(emailIs("Jane.Doe+ce@X.com")).toEqual({ equals: "jane.doe+ce@x.com", mode: "insensitive" });
  });
});
