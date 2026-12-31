# Provider Certificate API (v1), design

Date: 2026-12-31. Status: approved by Jay 2026-12-31. First user: AROMS.

Items marked **(call)** were decided by the author, not by Jay. Correct any of them.

## Intent

AROMS, a course provider, runs on-demand courses on its own website. When a student finishes a
course there, the student takes the 5-question AADB quiz on AROMS's site and should get the official
certificate on that same site, without being sent to DentalACE One.

Today a certificate can only be issued through our own `/attend/[token]` page. There is no provider API.

## Decided by Jay

- The first user is AROMS.
- The student takes the quiz on AROMS's site.
- AROMS signs in with a client ID and secret and gets a short-lived token (approach 1 below).
- A second call issues the certificate. There is also a call that returns a course's approved
  questions without the answers.
- We grade the answers. We do not accept a "passed" claim from the provider.

## Goals

- AROMS's server can fetch a course quiz, submit a student's answers, and get the certificate back in
  the same response, with a link to the PDF.
- Every existing rule still holds: 3 of 5 to pass, 3 attempts, one certificate per student per course,
  one certificate taken from the prepaid balance, no certificates for expired or retired courses.
- An admin can give any company access and cut it off immediately.
- AROMS's developer can build and test without issuing real certificates.

## Non-goals

- Multi-session events. AROMS has none.
- Listing or searching certificates, webhooks, bulk issue.
- Self-service credentials in the company portal. Admins create them.
- Resetting attempts or correcting certificates through the API. Admins still do both.
- White-label certificates. The PDF is the same one we issue today.

## Anti-goals

- A second copy of the issuing rules that drifts from the attendee page.
- A provider reaching another company's courses or certificates.
- A network retry that costs a student an attempt or issues a second certificate.

## Constraints and facts (checked 2026-12-31 against `origin/main` bbaedff)

- AROMS has 16 approved courses, 22 pending, no events, 0 certificates issued and a **certificate
  balance of 1**. They must buy certificates before launch.
- All 16 approved courses have a valid quiz: 2 true/false, then 3 multiple choice with 4 options.
- Admins can replace an approved course's quiz (`lib/admin/course-quiz.ts`), so a provider's saved copy
  can go stale.
- `https://dentalace.org` answers with a 308 redirect to `https://www.dentalace.org`. Many HTTP clients
  drop the `Authorization` header on a redirect to another host, so the guide must give the `www` address.
- `lib/rate-limit.ts` counts per server instance. It is a brake, not a guarantee.
- The SOW and PRD put "Public API for third-party integrations" in v1.1. AADB's approval and the
  billing for this work are Jay's to settle. They do not change the build.
- The local checkout is behind `origin/main`. Branch from `origin/main` and open a PR.

## Approaches

1. **Token sign-in, then submit the quiz (chosen by Jay).** The secret is used only at sign-in. Costs
   the provider a routine token renewal.
2. **One permanent key on every request.** Less to connect, but a leaked key works until someone notices.
3. **Embed our quiz page in the provider's site.** Little work for the provider, but it looks like our
   page, and their site does not receive the certificate without extra work.

## The API

Base URL: `https://www.dentalace.org/api/v1`. JSON in and out, `snake_case` names, UTC timestamps.
Server to server only: no CORS headers are sent, so a browser on another site cannot read responses.
All responses carry `Cache-Control: no-store`.

### POST /auth/token

Standard OAuth 2.0 client credentials, so ordinary libraries work. Accepts form-encoded or JSON
**(call)**: `grant_type=client_credentials`, `client_id`, `client_secret`.

```json
{ "access_token": "...", "token_type": "Bearer", "expires_in": 3600 }
```

Wrong or revoked credentials: 401 `{ "error": "invalid_client" }`, the same for every cause. A wrong
grant type: 400 `unsupported_grant_type`. A missing field: 400 `invalid_request`.

### GET /courses/{course_id}

`course_id` is the public number, such as `ACE-2026-00062`.

```json
{
  "course_id": "ACE-2026-00062",
  "title": "Antibiotic Guide",
  "ce_hours": 1.0,
  "accepting_submissions": true,
  "attempts_allowed": 3,
  "quiz_version": "9f2c...",
  "questions": [
    { "id": "q1", "type": "true_false", "text": "..." },
    { "id": "q3", "type": "multiple_choice", "text": "...",
      "options": [{ "id": "a", "text": "..." }, { "id": "b", "text": "..." }] }
  ]
}
```

(Shortened. There are always 5 questions.) Correct answers are never returned.
`accepting_submissions` is false when the certificate balance is 0, so AROMS can warn the student before
the quiz. `quiz_version` is a keyed hash of the stored quiz. It is keyed because a plain hash
would let someone work out the correct answers.

### POST /certificates

```json
{
  "attempt_id": "aroms-84213-1",
  "course_id": "ACE-2026-00062",
  "quiz_version": "9f2c...",
  "student": {
    "name": "Jane Doe", "email": "jane@example.com",
    "license_states": ["TX"], "license_number": "12345", "license_type": "DDS"
  },
  "completed_on": "2027-01-15",
  "attendance_confirmed": true,
  "answers": [
    { "question_id": "q1", "answer": "true" },
    { "question_id": "q3", "answer": "b" }
  ]
}
```

- `license_number` and `license_type` are optional, as on our form. Everything else is required.
- Field rules are the attendee form's rules (`lib/attend/schemas.ts`), including the email typo check.
- Answers are matched by ID, so AROMS may show questions and options in any order.
- The course format on the certificate is the course's own declared format **(call)**.

**Passed**, 201 the first time and 200 when it already existed:

```json
{
  "result": "passed",
  "already_issued": false,
  "certificate": {
    "id": "6f0e...", "course_id": "ACE-2026-00062", "course_title": "Antibiotic Guide",
    "provider": "AROMS", "ce_hours": 1.0, "student_name": "Jane Doe",
    "completed_on": "2027-01-15", "issued_at": "2027-01-15T18:22:10.000Z",
    "pdf_url": "https://...", "pdf_url_expires_at": "2027-01-15T18:37:10.000Z"
  }
}
```

**Not passed**, 200:

```json
{ "result": "failed", "score": 2, "attempts_left": 1,
  "questions": [{ "id": "q1", "correct": true }, { "id": "q3", "correct": false }] }
```

The correct answers are never returned, even after the last attempt **(call)**. Our own page does show
them then.

### GET /certificates/{id}

Returns the same `certificate` object with a fresh PDF link. Covers any passed course certificate of that
company, including ones issued through `/attend`. Anything else is 404: another company's, a failed
attempt, an event certificate, a superseded legacy copy, a certificate of a retired course, or a malformed
ID (validated before Prisma).

Retired courses follow the project rule (`buildCertWhere` in `lib/certificates/query.ts`): a retired course
is not treated as this company's offering, so its certificates are hidden from the provider here as they are
in the Certificate Log. They stay valid in ProTrack and Verify. Expired courses are different: their
certificates stay available.

PDF links last 15 minutes **(call)**, so AROMS should call this when the student clicks Download and
never store the link.

### Errors

Everything except the token call returns `{ "error": { "code", "message", "fields"? } }`.

| Status | Code | Meaning |
|---|---|---|
| 401 | `invalid_token` | Missing, expired or revoked. Sign in again. |
| 404 | `not_found` | No such course or certificate for this company, or the course was retired. |
| 409 | `course_closed` | The course's accreditation has expired. |
| 409 | `course_not_ready` | The course has no valid 5-question quiz. |
| 409 | `quiz_changed` | `quiz_version` is out of date. Fetch the course again. No attempt used. |
| 409 | `attempts_exhausted` | 3 failed attempts. Only AADB can reset them (info@dentalace.org). |
| 409 | `no_certificates_available` | Balance is 0. No attempt used. Resend the same request after a top-up. |
| 409 | `attempt_id_reused` | Same `attempt_id` with a different student or course. |
| 422 | `invalid_request` | `fields` says which field and why. |
| 429 | `rate_limited` | With a `Retry-After` header. |

## Behaviour

**One set of rules.** Move the steps after token lookup and validation in
`lib/attend/actions.ts` (`submitAttendance`) into one shared function. The attendee page and the API both
call it. It grades, checks prior attempts, records the result, issues the certificate, then renders,
stores and emails the PDF. What the page returns to a student stays the same. In its tests, the mock setup
may change to fit the new transaction, but every assertion about results stays.

**Order of checks for the API.** Token, body, course belongs to the company and is not retired, repeated
`attempt_id`, already certified, course not expired, quiz valid, `quiz_version`, attempts left, balance, then grading. A
student who already has a certificate gets it back even if the course has since expired or the balance is 0.

**Under the lock.** Repeats, prior passes, attempt counts and the balance are re-checked inside the
transaction that holds the company row lock, and a failed attempt is written in that same transaction.
Today a failed attempt is written outside it, so parallel requests could exceed 3 attempts. This closes
that for the page as well.

**Retries.** `attempt_id` is AROMS's own ID for one quiz submission, up to 100 characters. It is stored on
the attempt row and is unique per company. Sending it again returns the recorded outcome: the
certificate, or the same score with the current `attempts_left`. It never counts twice.
Refusals that record nothing (expired, changed, no balance, invalid) do not use up the ID.

**Same student, new `attempt_id`.** If they already passed, they get the original certificate with
`already_issued: true`, and nothing is charged. Attempts made on `/attend` and through the API share one count.

**Email.** The student still gets the certificate email, because its signed ProTrack link is safe only in
that inbox. For a certificate issued through the API it leaves out the "View course details" button, which
opens our own quiz page **(call)**. An admin resend checks `api_credential_id` and leaves it out too. The API
responds once the PDF is stored and sends the email after responding.

**PDF failure.** If rendering or storage fails, the certificate still exists. The response has
`pdf_url: null`, and `GET /certificates/{id}` renders and stores a missing PDF without sending an email.

**Zero balance.** The refusal, or a course call while the balance is 0, triggers the existing once-a-day alert to the provider and AADB
(`recordBlockedVisitNow`), with wording for the API: today's text says the student opened our link and can
join the waitlist, which would be untrue here **(call)**. The student is not added to our waitlist **(call)**, because that email would
send them to our quiz page instead of AROMS's.

**Existing alerts.** Low and empty balance alerts (`queueBalanceCrossingAlert`) and the lockout email to
AADB fire exactly as they do for the page.

## Access and security

- New table `api_credentials`: company, client ID (unique), secret hash, last 4 characters, label, mode
  (`LIVE` or `TEST`), created by and at, last used at, revoked by and at. Rows are revoked, never deleted.
- The secret is 32 random bytes, stored as a SHA-256 hash and compared in constant time. It is shown once.
- A company may hold several active credentials, so a secret can be replaced without downtime.
- A company with no active credential has no API access. There is no separate on/off switch **(call)**.
- The token is an HMAC-signed value built like `lib/protrack/cert-claim-token.ts`, with its own prefix so
  no other token can be used in its place. It carries only the credential ID and expiry. Every request
  loads the credential, so revoking takes effect on the next call.
- The company always comes from the credential, never from the request.
- RLS on `api_credentials` is enabled with **no** policies, not even admin read, because it holds hashes.
  The app reaches it through Prisma.
- Rate limits **(call)**: 20 sign-ins per 10 minutes per IP, 120 API calls per minute per credential.
- Logs never contain secrets, tokens, answers, or student names or emails.

## Test mode (call)

Certificates are real AADB records and appear in public Verify, and AROMS has a balance of 1, so their
developer needs a safe way to build. A `TEST` credential:

- validates and grades real AROMS courses exactly as live does;
- saves nothing except its own last use, which sign-in records as for a live credential; sends no email, uses
  no balance, and ignores balance and attempt limits;
- returns a fixed sample certificate ID and a sample PDF clearly marked SAMPLE;
- adds `"test": true` to every response.

Failed test submissions always report `attempts_left: 2`. The guide describes the errors test mode cannot
produce.

## Admin screen

A new "API access" panel in the Settings tab of `/admin/companies/[id]`, using the existing form components:

```
API access
Lets this company's website issue certificates for its own courses.

Label              Mode   Client ID        Secret     Last used     
AROMS website      Live   dace_7Hk2...     ...x9Qa    Today 14:02   [Revoke]
AROMS developer    Test   dace_t_1Bz...    ...m3Lw    Never         [Revoke]

[ Label ]  ( Live | Test )  [ Create credential ]
```

After creating one, the secret appears once with a copy button and the text "Copy this now. It will not
be shown again." The secret must never go into a redirect URL, so this form returns it as action state
instead of using the page's usual `?ok=` redirect. Revoking asks for confirmation.
Both actions write an audit row in the same transaction: `API_CREDENTIAL_CREATED` and
`API_CREDENTIAL_REVOKED`. The secret is never in the audit details.

## Data changes

- `api_credentials` as above, plus its RLS file in `sql-migrations/`.
- `issued_certificates.api_credential_id` (nullable), which shows a row came through the API and by which
  credential.
- `issued_certificates.api_attempt_id` (nullable), unique together with `company_id`.
- Two `AdminAuditAction` values.

All additions, so the migration can be applied before the deploy.

## Developer guide

`docs/api/certificates-v1.md`, written for AROMS's developer: sign-in, the full flow with `curl`
examples, every error and what to do, retries, test mode, the `www` address, keeping the secret on the
server, and what to collect from students. It follows the brand rules. Jay sends it to AROMS.

## Testing

- Unit: token signing, expiry and separation from other tokens; answer mapping by ID in any order;
  `quiz_version`; request validation.
- Shared function: every current `submitAttendance` assertion still passes, plus the locked failure path.
- Emails: an API certificate email and its admin resend contain no `/attend` link.
- API: each error code; another company's course and certificate give 404; revoking stops the next call;
  a repeated `attempt_id` never adds a row or takes balance; test mode writes nothing after sign-in.
- Concurrency, against a real Postgres: two identical submissions give one certificate and one balance
  decrement, and four parallel failures record only 3 attempts.
- Local runs use `RESEND_API_KEY=""`, because the local key sends real email.

## Rollout

1. Merge and deploy with no credentials created. Nothing changes for anyone.
2. Try the full flow with a test credential on Texas Dental Association, then one live certificate there.
3. Create AROMS's test credential. Jay sends it with the guide.
4. AROMS buys certificates and gets its live credential.
5. Watch AROMS's first live certificate, including the email and the Certificate Log entry.

## Left to the builder

File names and layout, exact token encoding, how the sample PDF is produced, and wording of error messages.

## Still needed from people

- AADB's approval and the billing decision (Jay).
- AROMS's developer contact, and confirmation that they can collect the state of licensure (Jay to ask).
