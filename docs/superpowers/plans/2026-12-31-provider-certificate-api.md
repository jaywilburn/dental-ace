# Provider Certificate API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let AROMS's server fetch a course quiz, submit a student's answers, and get the official AADB certificate back.

**Architecture:** Four JSON route handlers under `app/api/v1`, kept thin, over services in `lib/api/`. Grading, attempt limits and issuing move out of `submitAttendance` into one shared function that the attendee page and the API both call. Access comes from admin-created credentials exchanged for a one-hour signed token.

**Tech Stack:** Next.js 16.2 App Router route handlers, Prisma 7 + Postgres, Zod 4, Vitest, pdfkit, Supabase Storage, Resend. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-provider-certificate-api-design.md`. Read it with this plan. It holds the exact request and response shapes.

## Global Constraints

- Branch `feat/provider-certificate-api` from `origin/main`. Finish with a PR, never a push to `main`.
- **`.env.local` points at the LIVE database and a live email key.** Never run `prisma migrate dev`, `prisma db push`, a seed, or `pnpm dev` without `RESEND_API_KEY=""`. Apply migrations to live only after Jay says so.
- Never create `middleware.ts` or `proxy.ts`. Route handlers set `export const runtime = "nodejs"`.
- No em dashes and no emojis in user-facing copy. The platform is "DentalACE One"; the accreditation feature is "DentalACE".
- `pnpm typecheck`, `pnpm lint` and `pnpm test` are clean before every commit.
- Every company-facing course query adds `retiredAt: null`. Every issued-certificate query adds `supersededAt: null`. Every prior-attempt query adds `attemptResetAt: null`.
- Every path that issues a certificate holds the company row lock and calls `queueBalanceCrossingAlert`.
- The company always comes from the credential, never from the request.
- Never log secrets, tokens, answers, student names or student emails.
- Fixed values: token 3600 s, PDF link 900 s, 20 sign-ins per 10 min per IP, 120 calls per min per credential, `attempt_id` 1 to 100 characters, 3 attempts, pass at 3 of 5.

## Review Focus

1. A name, `attempt_id` or course ID containing a NUL or other control character: 422 or 404, never a Postgres error and a 500. (Tasks 5, 6)
2. State codes sent as `"tx"` or `"ZZ"`: `tx` is stored as `TX`, and `ZZ` gets a 422 naming the field. (Task 6)
3. A body that is empty, not JSON, or a JSON array: a JSON 422, never an HTML error page. (Tasks 4, 6)
4. An unexpected failure mid-request: a JSON 500 `server_error`, and the same `attempt_id` can be sent again safely. (Tasks 4, 9)
5. Balance is 0 and AROMS, following our guide, stops at the course call and never submits: the provider and AADB are still alerted. (Task 5)

## File Structure

| File | Responsibility |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261231120000_api_credentials/`, `sql-migrations/0022_api_credentials_rls.sql` | Data changes |
| `lib/api/credential-secret.ts` | Make, hash and check client secrets (pure) |
| `lib/api/access-token.ts` | Sign and verify the one-hour token (pure) |
| `lib/api/respond.ts` | JSON responses, error codes, the catch-all wrapper |
| `lib/api/authenticate.ts` | Sign-in exchange and Bearer check |
| `lib/api/quiz.ts` | `quiz_version`, public questions, answers by ID (pure) |
| `lib/api/submission-schema.ts` | POST body validation (pure) |
| `lib/api/courses.ts` | Load a company's course; the course response |
| `lib/api/certificates.ts` | Certificate response, PDF link, fetch by ID |
| `lib/api/submit.ts` | The submit flow |
| `lib/api/sample.ts` | Test-mode sample certificate |
| `lib/attend/course-attempt.ts` | Shared: grade, record, issue |
| `lib/attend/course-delivery.ts` | Shared: render, store, email |
| `lib/admin/api-credentials.ts`, `components/admin/api-access-panel.tsx` | Admin create and revoke |
| `app/api/v1/{auth/token,courses/[courseId],certificates,certificates/[id]}/route.ts` | Thin handlers |

## Before Task 1

- [ ] Ask Jay whether another session is using this working tree. The local files are an older copy of what is already on `origin/main` (checked 2026-12-31), but discard nothing: `git stash push -u -m "pre provider-api"`, then `git switch -c feat/provider-certificate-api origin/main`. Restore the spec and this plan with `git checkout stash@{0}^3 -- docs/superpowers/specs/2026-12-31-provider-certificate-api-design.md docs/superpowers/plans/2026-12-31-provider-certificate-api.md`. Leave the stash in place and tell Jay it exists.
- [ ] Run `pnpm install && pnpm typecheck && pnpm test`. Expected: clean. Commit the two documents.

---

### Task 1: Credentials data model, secrets and tokens

**Files:**
- Modify: `prisma/schema.prisma`, `lib/admin/deletion.ts`
- Create: `prisma/migrations/20261231120000_api_credentials/migration.sql`, `sql-migrations/0022_api_credentials_rls.sql`, `lib/api/credential-secret.ts`, `lib/api/access-token.ts`
- Test: `lib/api/credential-secret.test.ts`, `lib/api/access-token.test.ts`

**Interfaces, produces:**
- Prisma `enum ApiCredentialMode { LIVE TEST }`
- Prisma `model ApiCredential` (`api_credentials`): `id`, `companyId`, `clientId` (unique), `secretHash`, `secretLast4`, `label`, `mode`, `createdById`, `createdAt`, `lastUsedAt?`, `revokedById?`, `revokedAt?`. Index on `companyId`. All foreign keys `Restrict`.
- `IssuedCertificate.apiCredentialId?` (FK) and `apiAttemptId?`, with `@@unique([companyId, apiAttemptId])`
- `AdminAuditAction.API_CREDENTIAL_CREATED`, `API_CREDENTIAL_REVOKED`, with schema comments like their neighbours
- `generateCredential(mode: ApiCredentialMode): { clientId: string; secret: string; secretHash: string; secretLast4: string }`
- `secretMatches(secret: string, secretHash: string): boolean`
- `API_TOKEN_SECONDS = 3600`; `signApiToken(credentialId: string, nowSeconds?: number): string`; `verifyApiToken(token: string, nowSeconds?: number): string | null`

- [ ] **Step 1: Write the failing tests**

```ts
// credential-secret.test.ts
it("creates a live credential whose secret matches only its own hash", () => {
  const a = generateCredential("LIVE");
  const b = generateCredential("LIVE");
  expect(a.clientId).toMatch(/^dace_live_[\w-]{16,}$/);
  expect(a.secret).toMatch(/^dacesk_[\w-]{43}$/); // 32 random bytes, base64url
  expect(a.secretLast4).toBe(a.secret.slice(-4));
  expect(a.secretHash).not.toContain(a.secret);
  expect(secretMatches(a.secret, a.secretHash)).toBe(true);
  expect(secretMatches(b.secret, a.secretHash)).toBe(false);
  expect(secretMatches("", a.secretHash)).toBe(false);
});
it("marks a test client id", () => expect(generateCredential("TEST").clientId).toMatch(/^dace_test_/));

// access-token.test.ts (set process.env.SESSION_SECRET to 32+ characters)
it("round-trips until it expires", () => {
  const t = signApiToken("cred-1", 1000);
  expect(verifyApiToken(t, 1000 + 3599)).toBe("cred-1");
  expect(verifyApiToken(t, 1000 + 3600)).toBeNull();
});
it("rejects tampering and garbage", () => {
  const t = signApiToken("cred-1", 1000);
  for (const bad of [t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), "", ".", "a.b", "x"]) expect(verifyApiToken(bad, 1000)).toBeNull();
});
it("rejects a certificate claim token", () => expect(verifyApiToken(signCertClaimToken("cred-1", 1000), 1000)).toBeNull());
```

- [ ] **Step 2:** Run `pnpm vitest run lib/api`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Write both modules. The secret hash is SHA-256 hex, compared with `timingSafeEqual`. The token follows `lib/protrack/cert-claim-token.ts`, with the HMAC over `apitoken:${payload}` and payload `{ credId, exp }`.
- [ ] **Step 4:** Edit the schema and write the migration by hand in the style of `20261216120000_review_approvals`. The RLS file enables row level security with **no** policies and revokes all on the table from `anon` and `authenticated`. Say why in a comment: it holds secret hashes, so not even admins read it through supabase-js.
- [ ] **Step 5:** In `lib/admin/deletion.ts`, count the company's `apiCredential` rows into `companyHasActivity`. Otherwise deleting that account's company would hit the foreign key.
- [ ] **Step 6:** Check that the migration matches the schema, using a throwaway database only:

```bash
docker run -d --name ace-api-test -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17
git show origin/main:prisma/schema.prisma > /tmp/ace-main.prisma
pnpm exec prisma migrate diff --from-schema /tmp/ace-main.prisma --to-schema prisma/schema.prisma --script
```

Expected: the printed SQL is equivalent to the hand-written migration. `migrate diff` between two schema files connects to no database.
- [ ] **Step 7:** Run `pnpm exec prisma generate && pnpm typecheck && pnpm test`. Expected: PASS. Commit `feat(api): credentials table, secrets and access tokens`.

### Task 2: One shared issuing path

**Files:**
- Create: `lib/attend/course-attempt.ts`, `lib/attend/course-delivery.ts`
- Modify: `lib/attend/actions.ts`, `lib/attend/issue.ts` (optional `apiCredentialId` and `apiAttemptId` on `IssueCertInput`), `lib/attend/actions.test.ts` (mock setup only)
- Test: `lib/attend/course-attempt.test.ts`

**Interfaces, produces:**

```ts
export type AttemptCourse = {
  id: string; companyId: string; courseIdNumber: string; attendeeLinkToken: string;
  company: { name: string };
  application: { courseTitle: string | null; ceHours: unknown; courseType: string | null; deliveryMethod: string | null };
};
export type AttemptAttendee = {
  name: string;
  email: string; // as entered; lowercased only for storage and matching
  licenseNumber: string | null; licenseType: string | null; licenseStates: string[];
};
export type CourseAttemptInput = {
  course: AttemptCourse; attendee: AttemptAttendee;
  questions: QuizQuestion[]; answers: AttendeeAnswer[];
  courseFormat: string; completedAt: Date;
  api?: { credentialId: string; attemptId: string };
};
export type CourseAttemptOutcome =
  | { status: "passed"; certificateId: string }
  | { status: "failed"; score: number; correct: boolean[]; retakesLeft: number }
  | { status: "already_certified"; certificateId: string }
  | { status: "locked_out" } | { status: "balance_exhausted" } | { status: "course_retired" }
  | { status: "repeat" }; // api only: this attemptId is already recorded
export function recordCourseAttempt(input: CourseAttemptInput): Promise<CourseAttemptOutcome>;

// course-delivery.ts. Neither function ever throws.
export type CertificateDelivery = Pick<CourseAttemptInput, "course" | "attendee" | "courseFormat" | "completedAt"> & { certificateId: string; viaApi: boolean };
export function renderAndStoreCertificate(d: CertificateDelivery): Promise<{ pdf: Buffer | null; pdfPath: string | null }>;
export function emailCertificate(d: CertificateDelivery, pdf: Buffer | null): Promise<void>;
```

`recordCourseAttempt` runs one transaction, in this order: lock the company row; if `api`, look up `(companyId, apiAttemptId)` and return `repeat`; read prior rows with a **single** `findMany` (`attemptResetAt: null`, email case-insensitive, oldest first, selecting `id`, `passed`, `supersededAt`); already certified (prefer a row that is not superseded) or locked out; if `api` and the balance is 0, return `balance_exhausted` before recording anything; then write the failed row, or call `issueCertificateTx`. After commit it queues the balance alert, or on the last failed attempt awaits `notifyAttendeeLockedOut`. This replaces the page's unlocked read before the transaction.

- [ ] **Step 1:** Change only the mock setup in `actions.test.ts`. By default `$transaction` runs its callback with a `tx` whose `issuedCertificate.findMany` and `create` are the `prismaMock` functions, `create` resolves `{ id: "cert-123" }`, `company.findUniqueOrThrow` resolves `{ certBalance: 400, certAlertThreshold: 25 }`, and `accreditedCourse.updateMany` resolves `{ count: 1 }`. In the two tests that build their own `tx`, replace `findFirst` with `findMany` resolving `[]`. **Change no `expect`.**
- [ ] **Step 2: Write the failing tests** in `course-attempt.test.ts`, with the same mock style:

```ts
it("records a failed attempt inside the locked transaction", ...)
  // tx.$executeRaw is called before tx.issuedCertificate.create; create data has passed: false, score: 0
it("recounts attempts under the lock", ...)       // findMany → 3 failed rows ⇒ { status: "locked_out" }, create not called
it("returns the existing certificate id", ...)     // findMany → [{ id: "c1", passed: true, supersededAt: null }] ⇒ { status: "already_certified", certificateId: "c1" }
it("prefers the certificate that was not superseded", ...)
it("api: a recorded attempt id is a repeat and writes nothing", ...)
it("api: a zero balance records nothing, even for wrong answers", ...)  // ⇒ balance_exhausted, create not called
it("api: stamps the credential and attempt id on passed and failed rows", ...)
it("page: rows carry no api fields", ...)
it("notifies AADB only when the third attempt fails", ...)
```

- [ ] **Step 3:** Run `pnpm vitest run lib/attend`. Expected: the new file FAILS.
- [ ] **Step 4:** Implement both modules and reduce `submitAttendance` to validation, rate limit, course and quiz loading, `recordCourseAttempt`, then `renderAndStoreCertificate` and `emailCertificate`. Map outcomes to the existing `AttendResult`; `course_retired` becomes `course_inactive`, and `correctAnswers` is still sent only after the last attempt. The email-failure log now names the certificate ID instead of the address.
- [ ] **Step 5:** Run `pnpm typecheck && pnpm test`, then `git diff origin/main -- lib/attend/actions.test.ts | grep '^[-+].*expect('`. Expected: PASS, and the grep prints nothing.
- [ ] **Step 6:** Commit `refactor(attend): one locked path for grading and issuing`.

### Task 3: Emails that fit an API student

**Files:**
- Modify: `emails/certificate-issued.tsx`, `emails/cert-link-blocked.tsx`, `lib/attend/course-delivery.ts`, `lib/attend/cert-waitlist.ts`, `lib/certificates/regenerate-rules.ts`, `lib/certificates/regenerate.ts`
- Test: `emails/certificate-issued.test.ts`, `lib/certificates/regenerate-rules.test.ts`, `lib/attend/cert-waitlist.test.ts`

**Interfaces, produces:** `CertificateIssuedProps.verifyUrl?: string`; `BlockedVisit.viaApi?: boolean`; `CertLinkBlockedProps.viaApi?: boolean`; `RegenerateCertRow.apiCredentialId?: string | null`, selected in `REGENERATE_SELECT`.

- [ ] **Step 1: Write the failing tests**

```ts
it("leaves out the course button when there is no verifyUrl", async () => {
  const html = await render(CertificateIssuedEmail({ ...PROPS, verifyUrl: undefined }));
  expect(html).not.toContain("View course details");
  expect(html).not.toContain("/attend/");
  expect(html).toContain("Add this certificate to ProTrack");
});
// regenerate-rules: apiCredentialId "cred-1" ⇒ emailProps.verifyUrl undefined; null ⇒ the /attend link as today
// cert-waitlist: viaApi ⇒ the email contains API_BLOCKED_COPY and not "They can leave their name and email"
```

- [ ] **Step 2:** Run those three files. Expected: FAIL.
- [ ] **Step 3:** Implement. `emailCertificate` passes `verifyUrl: undefined` when `viaApi`. The exact API copy for the blocked email's first paragraph, exported as `API_BLOCKED_COPY`:

> Your website tried to offer a certificate to a student through DentalACE, but your certificate balance is zero, so we could not issue one. Add certificates and your website can issue them again.

- [ ] **Step 4:** Run `pnpm typecheck && pnpm test`. Expected: PASS. Commit `feat(email): wording for certificates issued through a provider's site`.

### Task 4: Sign-in and authentication

**Files:**
- Create: `lib/api/respond.ts`, `lib/api/authenticate.ts`, `app/api/v1/auth/token/route.ts`
- Test: `lib/api/respond.test.ts`, `lib/api/authenticate.test.ts`, `app/api/v1/auth/token/route.test.ts`

**Interfaces:**
- Consumes: Task 1 functions; `rateLimit`; `rateLimitKeyFromHeaders`.
- Produces:

```ts
export type ApiErrorCode = "invalid_token" | "not_found" | "course_closed" | "course_not_ready" | "quiz_changed"
  | "attempts_exhausted" | "no_certificates_available" | "attempt_id_reused" | "invalid_request" | "rate_limited" | "server_error";
export function apiJson(body: object, status?: number, headers?: Record<string, string>): NextResponse; // always Cache-Control: no-store
export function apiError(code: ApiErrorCode, opts?: { message?: string; fields?: Record<string, string[]>; retryAfterMs?: number; test?: boolean }): NextResponse; // test adds "test": true
export type ApiCaller = { credentialId: string; companyId: string; mode: "LIVE" | "TEST" };
export function withApiCaller(request: Request, handler: (caller: ApiCaller) => Promise<NextResponse>): Promise<NextResponse>;
```

Statuses are the spec's error table, plus 500 `server_error` with the message "Something went wrong on our side. It is safe to send the same request again." `apiError` holds one default message per code; `attempts_exhausted` uses `lockedOutText("course")`.

- [ ] **Step 1: Write the failing tests**

```ts
// token route
"returns a bearer token for JSON"              // 200 { access_token, token_type: "Bearer", expires_in: 3600 }, no-store
"accepts a form-encoded body"
"gives the same 401 for an unknown id, a wrong secret and a revoked credential" // bodies all equal { error: "invalid_client" }
"rejects another grant type"                   // 400 { error: "unsupported_grant_type" }
"rejects a missing secret and a non-JSON body" // 400 { error: "invalid_request" }
"stamps lastUsedAt on success only"
"limits sign-ins by IP"                        // 21st call in the window: 429 with Retry-After
// withApiCaller
"401 without a header, with a malformed one, and with an expired token" // code invalid_token
"401 on the next call after the credential is revoked"
"takes companyId from the credential row"
"429 on the 121st call in a minute, with Retry-After"
"turns a thrown error into a JSON 500 server_error and logs no request data"
```

- [ ] **Step 2:** Run `pnpm vitest run lib/api app/api/v1`. Expected: FAIL.
- [ ] **Step 3:** Implement. For an unknown client ID, still run `secretMatches` against a dummy hash, so timing does not reveal which IDs exist. Read a body once, as text, then parse it by content type.
- [ ] **Step 4:** Run the same command. Expected: PASS. Commit `feat(api): sign-in with client credentials`.

### Task 5: Course and quiz call

**Files:**
- Create: `lib/api/quiz.ts`, `lib/api/courses.ts`, `app/api/v1/courses/[courseId]/route.ts`
- Test: `lib/api/quiz.test.ts`, `lib/api/courses.test.ts`

**Interfaces:**
- Consumes: `withApiCaller`, `apiJson`, `apiError`; `certificateQuizSchema` from `lib/admin/course-quiz-status.ts`; `isCourseClosed`; `recordBlockedVisitNow`.
- Produces:

```ts
export function quizVersion(questions: QuizQuestion[]): string;      // 32 hex characters
export function publicQuestions(questions: QuizQuestion[]): PublicQuestion[]; // ids q1..q5, options a..d
export function answersFromIds(questions: QuizQuestion[], given: { question_id: string; answer: string }[]):
  { ok: true; answers: AttendeeAnswer[] } | { ok: false; fields: Record<string, string[]> };
export type ApiCourse = AttemptCourse & { expiresAt: Date; quizQuestions: unknown; company: { name: string; certBalance: number } };
export function loadApiCourse(companyId: string, courseIdNumber: string): Promise<ApiCourse | null>;
export function courseResponse(caller: ApiCaller, courseIdNumber: string): Promise<NextResponse>;
```

`quizVersion` is an **HMAC** with `SESSION_SECRET` over `quizversion:` plus the JSON of the Zod-parsed questions. A plain hash would leak the answers, because there are only 256 possible answer keys to try. Parsing first makes key order stable.

`loadApiCourse` filters `companyId`, `courseIdNumber`, `retiredAt: null`, `eventId: null`. It returns null without a query when the ID is over 100 characters or has a control character.

- [ ] **Step 1: Write the failing tests**

```ts
"versions differ when a question, an option or a correct answer changes"
"the version ignores stored key order"
"public questions carry no correctAnswer or correctIndex"  // check JSON.stringify of the whole response too
"maps answers sent in any order"
"rejects a missing, repeated or unknown question, and an unknown option" // each names its question in fields
"404 for another company's course, a retired course, an event session and an id with a control character"
"409 course_closed when expired; 409 course_not_ready without a valid quiz"
"accepting_submissions is false at a zero balance, and the blocked alert is queued with viaApi: true"
"a TEST caller at a zero balance gets accepting_submissions true and queues no alert"
```

- [ ] **Step 2:** Run `pnpm vitest run lib/api`. Expected: FAIL.
- [ ] **Step 3:** Implement. Queue the alert with `after(() => recordBlockedVisitNow({ ..., viaApi: true }))`. It is already limited to once per company per day. The spec only names the submit refusal, but a site that follows our guide stops at this call, so without this nobody would be told.
- [ ] **Step 4:** Run it again. Expected: PASS. Commit `feat(api): course and quiz call`.

### Task 6: Submit a quiz and fetch a certificate

**Files:**
- Create: `lib/api/submission-schema.ts`, `lib/api/certificates.ts`, `lib/api/submit.ts`, `app/api/v1/certificates/route.ts`, `app/api/v1/certificates/[id]/route.ts`
- Test: `lib/api/submission-schema.test.ts`, `lib/api/certificates.test.ts`, `lib/api/submit.test.ts`

**Interfaces:**
- Consumes: everything produced by Tasks 2, 4 and 5; `createSignedUrl("certs", path, 900)`; `STATE_CODES` from `lib/protrack/reference.ts`; `REGENERATE_SELECT`, `checkRegenerable`, `certificateDocument`.
- Produces:

```ts
export type Submission = { attemptId: string; courseId: string; quizVersion: string; attendee: AttemptAttendee; completedOn: string; answers: { question_id: string; answer: string }[] };
export function parseSubmission(body: unknown): { ok: true; data: Submission } | { ok: false; fields: Record<string, string[]> };
export type ApiCertificate = { id: string; course_id: string; course_title: string; provider: string; ce_hours: number; student_name: string; completed_on: string; issued_at: string; pdf_url: string | null; pdf_url_expires_at: string | null };
export function loadApiCertificate(companyId: string, certificateId: string): Promise<ApiCertificate | null>;
export function certificateResponse(caller: ApiCaller, certificateId: string): Promise<NextResponse>;
export function submitCertificate(caller: ApiCaller, body: unknown): Promise<NextResponse>;
```

- `fields` keys are the request's own paths, such as `student.email` and `student.license_states`.
- Reuse the field schemas in `lib/attend/schemas.ts` through `attendeeSubmissionSchema.shape`. Add: no control characters in any text, and state codes uppercased and checked against `STATE_CODES`.
- `loadApiCertificate` validates the ID with `z.guid()` first, then filters `companyId`, `passed: true`, `supersededAt: null`, `eventId: null`, `course: { retiredAt: null }`. `completed_on` falls back to the issue date.
- If `certPdfUrl` is null, it renders through `certificateDocument`, stores the PDF and sets `certPdfUrl`, with no email. If that or the signed link fails, both PDF fields are null.

`submitCertificate` order: parse; `loadApiCourse`; repeated `attempt_id`; already certified; expired; quiz valid; `quiz_version`; `answersFromIds`; `recordCourseAttempt`. On `passed`, await `renderAndStoreCertificate`, answer 201, and send the email in `after()`. On a `repeat` outcome from the lock, re-read the row and answer as a repeat.

A repeat with a different course or email is `attempt_id_reused`. A repeated failure returns the stored score and the current `attempts_left`. It includes `questions` only when the sent `quiz_version` is still current, because otherwise the stored answers cannot be marked correctly.

- [ ] **Step 1: Write the failing tests**

```ts
// submission-schema
"accepts the spec's example body"
"uppercases tx and rejects ZZ on student.license_states"
"rejects control characters in student.name and attempt_id"
"rejects null, [], a string and {} without throwing"
"requires attendance_confirmed to be true and limits attempt_id to 100 characters"
"suggests a fix for jane@gmail.con on student.email"
// submit
"passed: 201 with the certificate, one row, email queued with viaApi: true"
"failed: 200 with score, attempts_left and per-question results, and no correct answers anywhere"
"same attempt_id after a pass: 200, already_issued true, no second row and no second email"
"same attempt_id after a failure: same score, no new row"
"same attempt_id after a failure and a quiz edit: no questions key"
"same attempt_id for another student or course: 409 attempt_id_reused"
"new attempt_id after a pass: the original certificate, even when the course expired or the balance is 0"
"stale quiz_version: 409 quiz_changed, nothing recorded"
"third failure already used: 409 attempts_exhausted"
"zero balance: 409 no_certificates_available, nothing recorded, alert queued with viaApi: true"
"certificate format is the course's declared format"
"PDF storage fails: 201 with pdf_url null"
// certificates
"404 for another company, a failed row, an event, a superseded, a retired-course and a malformed id"
"returns a certificate issued through /attend"
"returns a certificate of an expired course"
"renders and stores a missing PDF without emailing"
```

- [ ] **Step 2:** Run `pnpm vitest run lib/api`. Expected: FAIL.
- [ ] **Step 3:** Implement. Unparseable JSON reaches `parseSubmission` as `null`.
- [ ] **Step 4:** Run `pnpm typecheck && pnpm test`. Expected: PASS. Commit `feat(api): issue and fetch certificates`.

### Task 7: Test mode

**Files:**
- Create: `lib/api/sample.ts`, `scripts/build-api-sample-certificate.ts`, `public/samples/api-sample-certificate.pdf`
- Modify: `lib/pdf/certificate.ts` (optional `watermark?: string`), `lib/api/submit.ts`, `lib/api/certificates.ts`, `lib/api/courses.ts`, `package.json` (`build:api-sample`)
- Test: `lib/api/sample.test.ts`

**Interfaces, produces:** `SAMPLE_CERTIFICATE_ID = "00000000-0000-4000-8000-000000000001"`; `sampleCertificate(overrides?: Partial<ApiCertificate>): ApiCertificate`.

- [ ] **Step 1: Write the failing tests**

```ts
"grades real answers and returns the sample id, the sample PDF and test: true"   // 201
"a failing submission returns attempts_left 2 and test: true"
"never calls recordCourseAttempt, storage, email or any prisma write"
"works at a zero balance and still returns quiz_changed, course_closed and invalid_request"
"GET the sample id works for a TEST caller and is 404 for a LIVE caller"
"a TEST caller gets 404 for a real certificate id"
```

- [ ] **Step 2:** Run `pnpm vitest run lib/api/sample.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. In `submitCertificate`, branch after `answersFromIds`, skipping the repeat and already-certified lookups for TEST callers. Error responses in test mode also carry `"test": true`. The watermark is large diagonal grey "SAMPLE" text. Build the file with `tsx --tsconfig scripts/tsconfig.json`, using the name "Sample Student" and the course "Sample Course".
- [ ] **Step 4:** Open the PDF and check that SAMPLE is unmistakable. Run `pnpm test`, including `lib/pdf/certificate.test.ts`. Expected: PASS. Commit `feat(api): test mode`.

### Task 8: Admin "API access" panel

**Files:**
- Create: `lib/admin/api-credential-rules.ts`, `lib/admin/api-credentials.ts`, `components/admin/api-access-panel.tsx`
- Modify: `lib/admin/company-record.ts`, `lib/admin/company-tabs.ts`, `app/admin/companies/[id]/_tabs/settings-tab.tsx`
- Test: `lib/admin/api-credential-rules.test.ts`, `lib/admin/api-credentials.test.ts`

**Interfaces, produces:**

```ts
export type CreateCredentialState = { error?: string; created?: { label: string; clientId: string; secret: string } };
export function createApiCredential(prev: CreateCredentialState, formData: FormData): Promise<CreateCredentialState>;
export function revokeApiCredential(formData: FormData): Promise<void>; // redirects with ?ok=api-revoked
```

- [ ] **Step 1: Write the failing tests**

```ts
"both actions call requireStaff with ADMIN before reading the form"
"create stores a hash and returns the secret only in its state"
"the audit row and the stored row never contain the secret"
"create refuses a blank label, one over 60 characters and an unknown mode"
"revoke stamps revokedAt and revokedById and writes one audit row; a second revoke writes none"
"revoke refuses a credential of a different company"
// company-tabs.test.ts: ok "api-revoked" resolves to the settings tab
```

- [ ] **Step 2:** Run `pnpm vitest run lib/admin`. Expected: FAIL.
- [ ] **Step 3:** Implement the actions, with the row and its audit row in one transaction and `companyName` in the details. Add `apiCredentials` to `loadCompanyRecord` **without** `secretHash`. `OK_MESSAGE["api-revoked"]` is "Access revoked. It stopped working immediately."
- [ ] **Step 4:** Build the panel from the spec's sketch with `components/ui` and the existing `panel` and `row-list` classes, after reading `~/.agents/skills/design-taste-frontend/SKILL.md`. Exact copy:
  - Heading "API access". Intro: "Lets this company's website issue certificates for its own courses."
  - Secret notice: "Copy this now. It will not be shown again."
  - Revoke confirm: "Revoke this credential? The company's website will stop issuing certificates immediately."
  - Empty state: "No credentials yet, so this company has no API access."
  - Revoked credentials stay listed with a "Revoked" tag and the date.
- [ ] **Step 5:** Run `pnpm typecheck && pnpm lint && pnpm test`. Expected: PASS. Commit `feat(admin): create and revoke API credentials`.

The browser check happens in Task 10, because the page needs the migration.

### Task 9: Concurrency proof on real Postgres

**Files:**
- Create: `vitest.integration.config.ts`, `test/integration/course-attempt.itest.ts`
- Modify: `package.json` (`"test:integration": "vitest run --config vitest.integration.config.ts"`)

- [ ] **Step 1:** Write the config: include `test/integration/**/*.itest.ts`, stub `server-only`, and do **not** alias `@/lib/prisma`. The test file reads `TEST_DATABASE_URL`, throws unless its host is `localhost` or `127.0.0.1`, and only then sets `DATABASE_URL` and imports the app code. Mock email and storage.
- [ ] **Step 2: Write the tests.** Each one creates its own company and course:

```ts
"two identical submissions at once: one certificate, balance down by 1, one passed and one repeat"
"two attempt ids at once for one student: one passed and one already_certified, balance down by 1"
"four wrong submissions at once: exactly 3 failed rows, one locked_out"
"balance 1 with two students at once: one passed, one balance_exhausted, balance is 0"
"a page submit and an API submit at once share one certificate"
"a crash after commit: sending the same attempt_id again returns repeat"
```

- [ ] **Step 3:** Load the schema with SQL, so Prisma never opens a connection:

```bash
export TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres
pnpm exec prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script | psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1
pnpm test:integration
```

Expected: 6 passed.
- [ ] **Step 4:** Prove the lock test can fail: remove the `for update` line, run again, see a failure, and put it back. Commit `test(api): concurrency against real Postgres`.

### Task 10: Guide, project rules, end-to-end check and PR

**Files:**
- Create: `docs/api/certificates-v1.md`
- Modify: `CLAUDE.md`

- [ ] **Step 1:** Write the guide for AROMS's developer with every item in the spec's "Developer guide" section, using the base URL `https://www.dentalace.org/api/v1`. Say plainly: call from your server only; always use the `www` address; fetch a new PDF link per download; reuse the `attempt_id` when retrying and use a new one for a new try; check `accepting_submissions` before the quiz. List the errors test mode cannot produce: `attempts_exhausted`, `no_certificates_available`, `attempt_id_reused`.
- [ ] **Step 2:** Add one Architecture Rules bullet to `CLAUDE.md`. It covers: the API and page share `recordCourseAttempt`; the credential is the only source of the company; `quiz_version` must stay an HMAC and why; an API certificate's email carries no `/attend` link; `api_credentials` has no RLS policies on purpose; a new error code must be added to the guide. Add the v1.1 scope note to the deviations table.
- [ ] **Step 3:** End-to-end check against the throwaway database, never live. Run `next build`, then `next start` with `DATABASE_URL` and `DIRECT_URL` set to the test database and `RESEND_API_KEY=""`. Insert a company, an approved course and a credential by script, then use `curl` for sign-in, course, a failure, a pass, a repeat, a fetch, a revoke and the 401 that follows. Storage would still be the live bucket, so blank `SUPABASE_SERVICE_ROLE_KEY` and expect `pdf_url: null` here.
- [ ] **Step 4:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build`. Expected: all clean. Remove the container with `docker rm -f ace-api-test`.
- [ ] **Step 5:** Push and open the PR. State in it that the migration and `0022` RLS file must be applied to live **before** the merge, because existing queries will select the new column, and that this waits for Jay's go-ahead.

## After the merge (each step needs Jay)

1. Jay approves applying the migration and RLS file, then the merge.
2. In a browser, on Texas Dental Association's Settings tab: create a test credential, copy the secret, and check the panel at phone, tablet and desktop widths and by keyboard.
3. Run the guide's test flow against production, then issue one live certificate there. Check the PDF, the email, the Certificate Log and the balance.
4. Create AROMS's test credential. Jay sends it with the guide, the secret separately from the client ID.
5. Once AADB has approved, AROMS has bought certificates and their test flow works, create the live credential.
