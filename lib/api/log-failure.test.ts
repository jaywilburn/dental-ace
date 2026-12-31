import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logFailure } from "@/lib/api/log-failure";

/*
  What an API failure may put in the logs: the error's name, Prisma's code and a
  place in our code. Student data and secrets reach an error through its message,
  its other properties and the message lines at the top of its stack.
*/

const EMAIL = "jane@example.com";
const SECRET = "dace_secret_abc123";
const cwd = process.cwd();

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** Everything logged for one failure, after the label. */
function logged(err: unknown): string {
  log.mockClear();
  logFailure("[api] request failed", err);
  expect(log.mock.calls).toEqual([["[api] request failed", expect.any(String)]]);
  return log.mock.calls[0]![1] as string;
}

/** An error whose stack has these frames below its message. */
function errorWith(message: string, frames: string[], header = "Error"): Error {
  const err = new Error(message);
  err.stack = [message ? `${header}: ${message}` : header, ...frames.map((f) => `    at ${f}`)].join("\n");
  return err;
}

describe("logFailure", () => {
  it("logs the name, the function and the place of a thrown error", () => {
    function issueSomething() {
      return new RangeError(`Bad value ${EMAIL}`);
    }
    expect(logged(issueSomething())).toMatch(
      /^RangeError at issueSomething \(lib\/api\/log-failure\.test\.ts:\d+:\d+\)$/,
    );
  });

  it("takes the first frame in our own code, not one from a package or Node", () => {
    const err = errorWith("boom", [
      `zr.request (${cwd}/node_modules/.pnpm/@prisma+client/runtime/client.js:65:7288)`,
      "processTicksAndRejections (node:internal/process/task_queues:104:5)",
      "Array.map (<anonymous>)",
      "outside (/somewhere/else/lib/api/submit.ts:1:2)",
      `async submitCertificate (file://${cwd}/lib/api/submit.ts:157:24)`,
      `withApiCaller (${cwd}/lib/api/authenticate.ts:130:16)`,
    ]);
    expect(logged(err)).toBe("Error at submitCertificate (lib/api/submit.ts:157:24)");
    expect(logged(errorWith("boom", [`Object.run [as go] (${cwd}/lib/a.ts:1:2)`]))).toBe(
      "Error at Object.run [as go] (lib/a.ts:1:2)",
    );
  });

  it("reads a frame with no function, and one from a production build", () => {
    expect(logged(errorWith("boom", [`${cwd}/lib/attend/course-attempt.ts:95:7`]))).toBe(
      "Error at lib/attend/course-attempt.ts:95:7",
    );
    const chunk = ".next/server/chunks/[root-of-the-server]__0-g3ir_._.js:2:20558";
    expect(logged(errorWith("boom", [`async o (${cwd}/${chunk})`]))).toBe(`Error at o (${chunk})`);
  });

  it("is not fooled by a message line that looks like a stack frame", () => {
    const message = [
      "Invalid input",
      `    at ${EMAIL}`,
      `    at ${SECRET} (${cwd}/lib/api/fake.ts:1:2)`,
      `    at ${cwd}/${EMAIL}:3:4`,
    ].join("\n");
    const out = logged(errorWith(message, [`real (${cwd}/lib/api/submit.ts:10:3)`]));
    expect(out).toBe("Error at real (lib/api/submit.ts:10:3)");
    // With no real frame of ours below it, there is no place to report.
    expect(logged(errorWith(message, ["node:internal/timers:1:2"]))).toBe("Error");
    // Nor when the message can no longer be told apart from the frames.
    const changed = errorWith(message, [`real (${cwd}/lib/api/submit.ts:10:3)`]);
    changed.message = "Something else";
    expect(logged(changed)).toBe("Error");
  });

  it("handles an error with an empty message", () => {
    const err = errorWith("", [`real (${cwd}/lib/api/submit.ts:10:3)`]);
    expect(logged(err)).toBe("Error at real (lib/api/submit.ts:10:3)");
  });

  it("a Prisma error: its code and our frame, never its message or meta", () => {
    const err = new Prisma.PrismaClientKnownRequestError(
      `\nInvalid \`tx.user.create()\` invocation in\n${cwd}/lib/x.ts:8:116\n\n    at ${EMAIL}\nUnique constraint failed: ${SECRET}`,
      { code: "P2002", clientVersion: "7.8.0", meta: { target: EMAIL, secret: SECRET } },
    );
    const out = logged(err);
    expect(out).toMatch(/^PrismaClientKnownRequestError P2002 at lib\/api\/log-failure\.test\.ts:\d+:\d+$/);
    expect(out).not.toContain("jane");
    expect(out).not.toContain(SECRET);
  });

  it("logs a code only when it is one of Prisma's", () => {
    for (const code of [EMAIL, `P2002 ${EMAIL}`, `P2002\n${EMAIL}`, "P20021", "ECONNRESET", 2002, null]) {
      const err = Object.assign(new Error("boom"), { code });
      err.stack = undefined;
      expect(logged(err)).toBe("Error");
    }
  });

  it("an error without a stack: the name only", () => {
    const err = new TypeError(EMAIL);
    delete err.stack;
    expect(logged(err)).toBe("TypeError");
  });

  it("something thrown that is not an error: its type only", () => {
    expect(logged(`down for ${EMAIL}`)).toBe("string");
    expect(logged({ code: "P2002", stack: EMAIL, message: SECRET })).toBe("object");
    expect(logged(undefined)).toBe("undefined");
  });
});
