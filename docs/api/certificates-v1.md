# DentalACE Certificate API v1

This guide is for AROMS's developer. With this API, a student takes a course's DentalACE quiz on your website and gets the official certificate there. DentalACE is the course accreditation service of the American Association of Dental Boards (AADB).

The flow has four calls:

1. **Sign in** with your client ID and secret to get a token.
2. **Fetch the course** to get its quiz.
3. **Submit the student's answers.** We grade them. A pass returns the certificate, and a fail returns the score.
4. **Fetch the certificate** each time the student downloads it, to get a fresh PDF link.

The same API as a reference: <https://www.dentalace.org/developers>. Its OpenAPI file, for Swagger, Postman and code generators, is at <https://www.dentalace.org/developers/openapi.json>.

## Before you start

Base URL: `https://www.dentalace.org/api/v1`

- **Always use the `www` address.** `https://dentalace.org` redirects to it, and many HTTP clients drop the `Authorization` header on a redirect.
- **The API covers single courses.** A live event that gives one certificate for several sessions keeps using its DentalACE link.
- **Call the API from your server only.** Never put the client ID, secret or token in a web page or app. Browsers on other sites cannot read the responses.
- **Keep the secret in your server's secret store.** We show it once and cannot show it again. If it is lost or leaked, email AADB at info@dentalace.org. You can hold two credentials at once, so you can switch to a new secret before the old one is revoked.
- Build with a **test** credential first (client ID starts with `dace_test_`). See [Test mode](#test-mode). A live client ID starts with `dace_live_`.

**Set your HTTP client's timeout to at least 30 seconds.** Most calls are fast, but one that makes or fetches a PDF can take about 20 seconds when our file storage is slow.

Requests and responses are JSON, except that sign-in also accepts a form. Times are UTC. All credentials, IDs and people below are made up, so replace them with your own.

## 1. Sign in

`POST /auth/token`

```bash
curl -X POST https://www.dentalace.org/api/v1/auth/token \
  -d grant_type=client_credentials \
  -d client_id=dace_test_EXAMPLE \
  -d client_secret=dacesk_EXAMPLE_NOT_REAL
```

The same request as JSON:

```bash
curl -X POST https://www.dentalace.org/api/v1/auth/token \
  -H "Content-Type: application/json" \
  -d '{"grant_type":"client_credentials","client_id":"dace_test_EXAMPLE","client_secret":"dacesk_EXAMPLE_NOT_REAL"}'
```

Response, `200`:

```json
{ "access_token": "EXAMPLE_TOKEN", "token_type": "Bearer", "expires_in": 3600 }
```

This is the OAuth 2.0 client credentials grant. Send the ID and secret **in the body**. HTTP Basic is not supported, so set an OAuth library to `client_secret_post`.

A token lasts one hour (`expires_in` is in seconds). Reuse it for all calls. When a call returns `401`, sign in again and repeat the call once. If sign-in itself returns `401`, stop and check your credentials.

Send the token with every other call:

```
Authorization: Bearer EXAMPLE_TOKEN
```

## 2. Fetch the course and its quiz

`GET /courses/{course_id}`

`course_id` is the course's DentalACE number. If it contains a space or another special character, URL-encode it in the path: `ACE 12` becomes `/courses/ACE%2012`.

```bash
curl https://www.dentalace.org/api/v1/courses/ACE-2026-99999 \
  -H "Authorization: Bearer EXAMPLE_TOKEN"
```

Response, `200`:

```json
{
  "course_id": "ACE-2026-99999",
  "title": "Example Course",
  "ce_hours": 1,
  "accepting_submissions": true,
  "attempts_allowed": 3,
  "quiz_version": "0123456789abcdef0123456789abcdef",
  "questions": [
    { "id": "q1", "type": "true_false", "text": "Example statement one." },
    { "id": "q2", "type": "true_false", "text": "Example statement two." },
    {
      "id": "q3",
      "type": "multiple_choice",
      "text": "Example question three?",
      "options": [
        { "id": "a", "text": "First option" },
        { "id": "b", "text": "Second option" },
        { "id": "c", "text": "Third option" },
        { "id": "d", "text": "Fourth option" }
      ]
    },
    {
      "id": "q4",
      "type": "multiple_choice",
      "text": "Example question four?",
      "options": [
        { "id": "a", "text": "First option" },
        { "id": "b", "text": "Second option" },
        { "id": "c", "text": "Third option" },
        { "id": "d", "text": "Fourth option" }
      ]
    },
    {
      "id": "q5",
      "type": "multiple_choice",
      "text": "Example question five?",
      "options": [
        { "id": "a", "text": "First option" },
        { "id": "b", "text": "Second option" },
        { "id": "c", "text": "Third option" },
        { "id": "d", "text": "Fourth option" }
      ]
    }
  ]
}
```

- Fetch the course each time a student starts the quiz, because a quiz can change. Keep the `quiz_version` with that student's quiz.
- **Check `accepting_submissions` before you show the quiz.** `false` means your company has no certificates left, so tell the student to come back later.
- `ce_hours` is a number and can have decimals, such as `1.5`.
- You may show the questions in any order. You may also shuffle a question's options, but **keep the original order when an option refers to others**, such as "All of the above" or "Both A and B".
- The API never sends the correct answers.

### Quiz rules to show the student

- There are 5 questions, and 3 correct answers pass.
- **Tell students before they start that they have 3 attempts in total** (`attempts_allowed`). Attempts on DentalACE's own page for the course count too.
- After the last failed attempt, the student contacts **AADB at info@dentalace.org**, not AROMS. Only AADB can give more attempts.

## 3. Submit the answers

`POST /certificates`

```bash
curl -X POST https://www.dentalace.org/api/v1/certificates \
  -H "Authorization: Bearer EXAMPLE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "attempt_id": "example-student-1-try-1",
    "course_id": "ACE-2026-99999",
    "quiz_version": "0123456789abcdef0123456789abcdef",
    "student": {
      "name": "Jane Example",
      "email": "jane@example.com",
      "license_states": ["TX"],
      "license_number": "00000",
      "license_type": "RDH"
    },
    "completed_on": "2026-12-15",
    "attendance_confirmed": true,
    "answers": [
      { "question_id": "q1", "answer": "true" },
      { "question_id": "q2", "answer": "false" },
      { "question_id": "q3", "answer": "a" },
      { "question_id": "q4", "answer": "b" },
      { "question_id": "q5", "answer": "d" }
    ]
  }'
```

| Field | Required | Format |
|---|---|---|
| `attempt_id` | Yes | Your own ID for this quiz submission, 1 to 100 characters. See [Retries](#retries-and-attempt_id). |
| `course_id` | Yes | As in the course response. |
| `quiz_version` | Yes | Unchanged from the course response the student's quiz came from. |
| `student.name` | Yes | Full name as it should appear on the certificate, 2 to 200 characters. |
| `student.email` | Yes | The student's own email address, up to 200 characters. Endings that do not exist, such as `.con`, are refused. |
| `student.license_states` | Yes | A list of 1 to 10 two-letter codes where the student is licensed: US states, `DC`, and Canadian provinces and territories, such as `["TX", "ON"]`. |
| `student.license_number` | No | Text (not a JSON number), up to 100 characters. |
| `student.license_type` | No | Use `RDH` (dental hygienist), `DDS/DMD` (dentist), `DA` (dental assistant) or `Other`. Other text up to 100 characters is not refused, but it is stored as sent. |
| `completed_on` | Yes | The date the student completed the course, `YYYY-MM-DD`. Within the last 10 years and not in the future. |
| `attendance_confirmed` | Yes | Must be `true`. Ask the student to confirm that they attended the course. |
| `answers` | Yes | One entry for each of the 5 questions, in any order. |

Match answers by ID, not by position. `question_id` is the question's `id`. `answer` is always text: `"true"` or `"false"` for a `true_false` question, or the chosen option's `id` for a `multiple_choice` question.

**Ask the student to check their name, license and email before submitting.** The API cannot correct a certificate afterwards.

- **Name, license number or license type wrong:** AADB can correct them. Email info@dentalace.org.
- **Email wrong:** nobody can change it, AADB included. The student does not get the certificate email, but the certificate is valid and you can still [fetch it](#4-fetch-a-certificate-and-its-pdf) for them. Do not submit again with another address: that issues a second certificate and uses another one from your balance.

### Passed

`201` for a new certificate, or `200` when it already existed:

```json
{
  "result": "passed",
  "already_issued": false,
  "certificate": {
    "id": "11111111-2222-4333-8444-555555555555",
    "course_id": "ACE-2026-99999",
    "course_title": "Example Course",
    "provider": "AROMS",
    "ce_hours": 1,
    "student_name": "Jane Example",
    "completed_on": "2026-12-15",
    "issued_at": "2026-12-15T18:22:10.000Z",
    "pdf_url": "https://files.example.com/certificate.pdf?token=EXAMPLE",
    "pdf_url_expires_at": "2026-12-15T18:37:10.000Z"
  }
}
```

Save `certificate.id` with the student's record. You need it for every later download.

A new certificate uses one certificate from your company's balance. DentalACE also emails the student the official certificate, so tell them to expect it.

If the student already has a certificate for this course, you get that one with `"already_issued": true`. The new answers are not graded, nothing is charged and no email is sent.

### Not passed

`200`:

```json
{
  "result": "failed",
  "score": 2,
  "attempts_left": 2,
  "questions": [
    { "id": "q1", "correct": true },
    { "id": "q2", "correct": true },
    { "id": "q3", "correct": false },
    { "id": "q4", "correct": false },
    { "id": "q5", "correct": false }
  ]
}
```

A failed quiz is not an error, so read `result`, not only the status code. Show the student the score and `attempts_left`. When `attempts_left` is 0, send them to info@dentalace.org.

### Retries and `attempt_id`

Create a new `attempt_id` when the student presses Submit, and save it before you send the request.

- **Retrying the same submission** (a timeout, a lost connection, or an error marked "Same request" in [Errors](#errors)): send the same request with the **same** `attempt_id`. It never counts twice. If the first request was recorded, you get its result, and the answers in the retry are ignored.
- **The student takes the quiz again:** use a **new** `attempt_id`.

A repeated pass returns `200` with `"already_issued": true`. A repeated fail returns the score and the attempts left now, **without `questions`**, so save the marks from the first response if you want to show them again:

```json
{ "result": "failed", "score": 2, "attempts_left": 2 }
```

An `attempt_id` belongs to one student (by email) and one course, and must be unique across all your courses.

## 4. Fetch a certificate and its PDF

`GET /certificates/{id}`

```bash
curl https://www.dentalace.org/api/v1/certificates/11111111-2222-4333-8444-555555555555 \
  -H "Authorization: Bearer EXAMPLE_TOKEN"
```

Response, `200`. This is the certificate itself, **not** wrapped in `certificate` as in the submit response:

```json
{
  "id": "11111111-2222-4333-8444-555555555555",
  "course_id": "ACE-2026-99999",
  "course_title": "Example Course",
  "provider": "AROMS",
  "ce_hours": 1,
  "student_name": "Jane Example",
  "completed_on": "2026-12-15",
  "issued_at": "2026-12-15T18:22:10.000Z",
  "pdf_url": "https://files.example.com/certificate.pdf?token=EXAMPLE",
  "pdf_url_expires_at": "2026-12-15T18:37:10.000Z"
}
```

- **PDF links last 15 minutes. Never store or email them.** Call this each time the student clicks Download, then send them to the new `pdf_url`. The link needs no token.
- **`pdf_url` can be `null`**, here and in the submit response, and `pdf_url_expires_at` is then `null` too. The certificate is still valid, but its PDF is not ready, for example because our file storage did not answer in time. Do not ask the student to retake the quiz. Call this again after a few seconds, which creates the missing PDF. If it is still `null`, ask the student to try the download later, and tell AADB if it continues.

## Errors

Sign-in errors have this shape:

```json
{ "error": "invalid_client" }
```

All other calls use this one. `fields` appears only with `invalid_request`:

```json
{
  "error": {
    "code": "invalid_request",
    "message": "Some fields are missing or not valid.",
    "fields": {
      "student.email": ["Check your email address. Did you mean jane@example.com?"]
    }
  }
}
```

`fields` names each problem by its place in your request, and each place has a list of messages:

- `student.email`, `completed_on` and so on: that field is missing, has the wrong type or is not valid.
- `answers.q3`: the answer to that question is missing, sent twice, not text or not one of its choices. Sending `true` instead of `"true"` is a common cause.
- `answers`: the list is missing or not a list, or an entry has no valid `question_id`.
- `body`: the body is not a JSON object.

Use `code` in your program, because the wording of messages may change.

**A refused submission does not use up an attempt.** That covers every error below except `server_error`, which can come after the attempt was recorded. After a `server_error` or a timeout you cannot tell, so always retry with the same `attempt_id`.

| Status | Code | Calls | Meaning | What to do |
|---|---|---|---|---|
| 400 | `invalid_request` | Sign-in | A field is missing or empty, or the body could not be read. | Fix the request. Check that the ID and secret are in the body. |
| 400 | `unsupported_grant_type` | Sign-in | `grant_type` is not `client_credentials`. | Fix the request. |
| 401 | `invalid_client` | Sign-in | The ID or secret is wrong, or the credential was revoked. | Do not retry. Check your settings, then contact AADB. |
| 401 | `invalid_token` | All others | The token is missing, expired or revoked. | Sign in again, then send the same request once more. |
| 404 | `not_found` | All others | Your company has no such course or certificate, or the course was retired. | Do not retry. Check the ID, and that you are not mixing test and live. |
| 409 | `course_closed` | Course, submit | The course's accreditation has expired. | Do not offer the quiz. Existing certificates still work. |
| 409 | `course_not_ready` | Course, submit | The course has no valid 5-question quiz yet. | Do not offer the quiz. Contact AADB. |
| 409 | `quiz_changed` | Submit | The quiz changed after you fetched it. | Fetch the course again and have the student answer the new quiz. Do not send the old answers with the new `quiz_version`. |
| 409 | `attempts_exhausted` | Submit | The student has used all 3 attempts. | Do not retry. Send the student to info@dentalace.org. |
| 409 | `no_certificates_available` | Submit | Your company has no certificates left. The quiz was not graded. | Buy certificates. Same request after that. |
| 409 | `attempt_id_reused` | Submit | This `attempt_id` was used for another student or course. | Fix how you create IDs, then send a new one. |
| 422 | `invalid_request` | Submit | Some fields are missing or not valid. | Show the student the problems they can fix, then send the corrected request. The same `attempt_id` is fine. |
| 429 | `rate_limited` | All | Too many requests. | Wait the number of seconds in the `Retry-After` header. Same request after that. |
| 500 | `server_error` | All | Something went wrong on our side. | Wait a few seconds. Same request, a few times at most, then contact AADB. |

A wrong path or HTTP method returns `404` or `405` without this JSON.

### Rate limits

- 120 calls per minute for each credential.
- 20 sign-ins per 10 minutes for each IP address, including successful ones. Reuse your token instead of signing in for each call.

## Test mode

A test credential uses the same URLs and checks and grades **your real courses** the same way, but it issues nothing. It saves nothing, sends no email and uses no certificates. Rate limits still apply.

To test a pass you need a course's correct answers. The API does not send them, so ask whoever wrote the quiz at AROMS.

- Responses include `"test": true` next to the other top-level fields, errors included. The exceptions are failed sign-ins and calls with a missing, expired or revoked token or credential, which answer without it.
- A pass always returns `201` with the sample ID `00000000-0000-4000-8000-000000000001`, your course, the student name and completion date you sent, and a fixed PDF marked SAMPLE.
- A fail always returns `"attempts_left": 2`.
- **It remembers nothing.** Repeating an `attempt_id` grades the answers again, so `questions` is always included and `already_issued` is always `false`. `GET /certificates/00000000-0000-4000-8000-000000000001` always returns the same generic certificate ("Sample Student", "Sample Course"), not the student you just sent. Any other certificate ID returns `not_found`.
- `accepting_submissions` is always `true`.
- It cannot produce `attempts_exhausted`, `no_certificates_available` or `attempt_id_reused`, a repeated result, or `"pdf_url": null`. Handle these in your code from the examples above.

To go live, replace the test client ID and secret with your live ones. Nothing else changes. Live certificates are official AADB records, so never use live credentials for testing.

## Help

Email AADB at info@dentalace.org with the time of the call, the error code and your `attempt_id`. Never send your secret or a token.
