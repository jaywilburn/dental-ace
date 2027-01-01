import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
  The three signed-in routes hand over to lib/api, which has its own tests. These
  cover what only the route files do: ask for a token, pass on the ID from the
  URL, and turn a body that is not JSON into a 422 instead of a 500.
*/

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const { findUnique, courseResponse, certificateResponse } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  courseResponse: vi.fn(),
  certificateResponse: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { apiCredential: { findUnique } } }));
vi.mock("@/lib/api/courses", async (original) => ({
  ...(await original<typeof import("@/lib/api/courses")>()),
  courseResponse,
}));
vi.mock("@/lib/api/certificates", async (original) => ({
  ...(await original<typeof import("@/lib/api/certificates")>()),
  certificateResponse,
}));

import { GET as getCertificate } from "@/app/api/v1/certificates/[id]/route";
import { POST as postCertificate } from "@/app/api/v1/certificates/route";
import { GET as getCourse } from "@/app/api/v1/courses/[courseId]/route";
import { signApiToken } from "@/lib/api/access-token";
import { apiJson } from "@/lib/api/respond";
import { __resetRateLimit } from "@/lib/rate-limit";

const caller = { credentialId: "cred-1", companyId: "company-1", mode: "LIVE" };

const signedIn = () => ({ authorization: `Bearer ${signApiToken("cred-1")}` });
const request = (init: RequestInit) => new Request("http://localhost:3000/api/v1", init);

const course = (headers: HeadersInit) =>
  getCourse(request({ headers }), { params: Promise.resolve({ courseId: "ACE-2026-00062" }) });
const certificate = (headers: HeadersInit) =>
  getCertificate(request({ headers }), { params: Promise.resolve({ id: "cert-1" }) });
const submit = (headers: HeadersInit, body?: string) =>
  postCertificate(request({ method: "POST", headers, body }));

beforeEach(() => {
  findUnique.mockResolvedValue({ id: "cred-1", companyId: "company-1", mode: "LIVE", revokedAt: null });
  courseResponse.mockImplementation(async () => apiJson({ from: "course" }));
  certificateResponse.mockImplementation(async () => apiJson({ from: "certificate" }));
});

afterEach(() => {
  vi.resetAllMocks();
  __resetRateLimit();
});

describe("the signed-in /api/v1 routes", () => {
  it("refuse a call without a token", async () => {
    for (const call of [course, certificate, submit]) {
      const res = await call({});
      expect(res.status).toBe(401);
      expect((await res.json()).error.code).toBe("invalid_token");
    }
    expect(courseResponse).not.toHaveBeenCalled();
    expect(certificateResponse).not.toHaveBeenCalled();
  });

  it("GET /courses/{course_id} asks for the course in the URL, as the credential's company", async () => {
    expect(await (await course(signedIn())).json()).toEqual({ from: "course" });
    expect(courseResponse).toHaveBeenCalledExactlyOnceWith(caller, "ACE-2026-00062");
  });

  it("GET /certificates/{id} asks for the certificate in the URL, as the credential's company", async () => {
    expect(await (await certificate(signedIn())).json()).toEqual({ from: "certificate" });
    expect(certificateResponse).toHaveBeenCalledExactlyOnceWith(caller, "cert-1");
  });

  it("POST /certificates answers a body that is not a JSON object with 422", async () => {
    for (const body of ["{nope", "", undefined, "[]", "null"]) {
      const res = await submit(signedIn(), body);
      expect(res.status, String(body)).toBe(422);
      expect((await res.json()).error).toMatchObject({
        code: "invalid_request",
        fields: { body: ["Send a JSON object."] },
      });
    }
  });
});
