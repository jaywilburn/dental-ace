import { API_TOKEN_SECONDS } from "@/lib/api/access-token";
import type { ApiCertificate } from "@/lib/api/certificates";
import { CALL_LIMIT, SIGN_IN_LIMIT } from "@/lib/api/limits";
import { API_ERRORS, SIGN_IN_ERRORS, type ApiErrorCode, type SignInErrorCode } from "@/lib/api/respond";
import { PDF_LINK_SECONDS, SAMPLE_CERTIFICATE_ID } from "@/lib/api/sample";
import { ATTEMPTS_CONTACT_EMAIL, MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { JURISDICTION_CODES } from "@/lib/protrack/reference";

/*
  The published description of the provider certificate API, in the OpenAPI 3.1
  format that Swagger and Postman read. Everything public comes from here: the
  page at /developers, the download at /developers/openapi.json and the copy on
  file, docs/api/openapi-v1.json (pnpm build:api-docs). It is written for any
  provider, so it names none.

  openapi.test.ts runs the real routes against it. A new error code does not
  compile until it is explained below. Texts are plain sentences, where only
  `code` is marked up, because the page renders nothing else.
*/

export type Schema = {
  $ref?: string;
  type?: string | string[];
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  oneOf?: Schema[];
  discriminator?: { propertyName: string; mapping: Record<string, string> };
  enum?: readonly (string | number)[];
  const?: string | boolean;
  additionalProperties?: boolean | Schema;
  format?: string;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  examples?: unknown[];
};

type Example = { summary: string; value: unknown };
type JsonContent = { schema: Schema; example?: unknown; examples?: Record<string, Example> };
type OpenApiResponse = {
  description: string;
  headers?: Record<string, { description: string; schema: Schema }>;
  content: { "application/json": JsonContent };
};
export type Operation = {
  operationId: OperationId;
  summary: string;
  description: string;
  security?: [];
  parameters?: { name: string; in: "path"; required: true; description: string; schema: Schema; example: string }[];
  requestBody?: { required: true; content: Record<string, { schema: Schema; example: unknown }> };
  responses: Record<string, OpenApiResponse>;
  "x-codeSamples": { lang: "Shell"; label: "cURL"; source: string }[];
};

export type OperationId = "signIn" | "getCourse" | "submitQuiz" | "getCertificate";

/** In the order a provider calls them. */
export const API_OPERATIONS = {
  signIn: { method: "post", path: "/auth/token" },
  getCourse: { method: "get", path: "/courses/{course_id}" },
  submitQuiz: { method: "post", path: "/certificates" },
  getCertificate: { method: "get", path: "/certificates/{id}" },
} as const satisfies Record<OperationId, { method: "get" | "post"; path: string }>;

export const API_BASE_URL = "https://www.dentalace.org/api/v1";

const minutes = (ms: number) => ms / 60_000;
const PDF_MINUTES = PDF_LINK_SECONDS / 60;

// --- Guide ---

export type GuideSection = { id: string; title: string; text?: string; list: string[]; ordered?: true };

export const API_GUIDE = {
  flow: {
    id: "how-it-works",
    title: "How it works",
    text: "Your server makes four calls.",
    ordered: true,
    list: [
      "Sign in with your client ID and secret to get a token.",
      "Fetch the course to get its quiz.",
      "Submit the student's answers. We grade them. A pass returns the certificate, and a fail returns the score.",
      "Fetch the certificate each time the student downloads it, to get a fresh PDF link.",
    ],
  },
  start: {
    id: "before-you-start",
    title: "Before you start",
    list: [
      `Ask AADB for access at ${ATTEMPTS_CONTACT_EMAIL}. You get a client ID and a secret. The secret is shown once, so keep it in your server's secret store.`,
      "The API covers single courses. A live event that gives one certificate for several sessions keeps using its DentalACE link.",
      "Call the API from your server only. Never put the client ID, secret or token in a web page or app.",
      "Always use the `www` address. The address without it redirects, and many HTTP clients drop the `Authorization` header on a redirect.",
      "Set your HTTP client's timeout to at least 30 seconds. A call that makes or fetches a PDF can take about 20 seconds.",
      "Send and read JSON. Sign-in also accepts a form. All times are UTC.",
    ],
  },
  quiz: {
    id: "quiz-rules",
    title: "Quiz rules",
    list: [
      "Each quiz has 5 questions, and 3 correct answers pass.",
      `A student has ${MAX_ATTEMPTS} attempts in total for each course. Attempts on DentalACE's own page count too. Tell students this before they start.`,
      `After the last failed attempt, the student contacts AADB at ${ATTEMPTS_CONTACT_EMAIL}. Only AADB can give more attempts.`,
      "You may show the questions in any order. Keep a question's options in their original order when one refers to others, such as \"All of the above\".",
      `Ask the student to check their name, license and email before they submit. The API cannot correct a certificate afterwards. For a wrong name or license, email AADB at ${ATTEMPTS_CONTACT_EMAIL}.`,
      "A wrong email cannot be changed. The certificate is still valid and you can still fetch it for the student. Do not submit again with another address, because that issues a second certificate and uses another one from your balance.",
    ],
  },
  retries: {
    id: "retries",
    title: "Safe retries",
    text: "Create a new `attempt_id` when the student presses Submit, and save it before you send the request.",
    list: [
      "To retry the same submission after a timeout or a server error, send the same request with the same `attempt_id`. It never counts twice, and you get the recorded result.",
      "When the student takes the quiz again, use a new `attempt_id`.",
      "A refused submission does not use up an attempt. After a `server_error` or a timeout you cannot tell, so always retry with the same `attempt_id`.",
      "A repeated pass returns `200`, not `201`, with `\"already_issued\": true`.",
      "A repeated fail returns the score and the attempts left now, without `questions`. Save the marks from the first response if you want to show them again.",
    ],
  },
  test: {
    id: "test-mode",
    title: "Test mode",
    text: "Build with a test credential first. Its client ID starts with `dace_test_`. It checks and grades your real courses, but it issues nothing, saves nothing, sends no email and uses no certificates.",
    list: [
      "Test responses include `\"test\": true`. Failed sign-ins and `invalid_token` errors do not.",
      "To test a pass you need the course's correct answers. The API never sends them, so ask whoever wrote the quiz.",
      `A pass always returns \`201\` with the sample ID \`${SAMPLE_CERTIFICATE_ID}\`, your course, the student name and date you sent, and a PDF marked SAMPLE.`,
      "Fetching the sample ID returns a fixed certificate for \"Sample Student\", not the student you sent. Any other certificate ID returns `not_found`.",
      `It remembers nothing. A repeated \`attempt_id\` is graded again, and a fail always leaves ${MAX_ATTEMPTS - 1} attempts.`,
      "`accepting_submissions` is always `true`, even when your company has no certificates left.",
      "It cannot return `attempts_exhausted`, `no_certificates_available`, `attempt_id_reused` or a `pdf_url` of `null`. Handle these from the examples here.",
      "To go live, switch to your live client ID and secret. Nothing else changes. Live certificates are official AADB records, so never test with live credentials.",
    ],
  },
  limits: {
    id: "rate-limits",
    title: "Rate limits",
    text: "Over a limit, calls return `429`. Wait the number of seconds in the `Retry-After` header.",
    list: [
      `${CALL_LIMIT.limit} calls every ${minutes(CALL_LIMIT.windowMs) * 60} seconds for each credential.`,
      `${SIGN_IN_LIMIT.limit} sign-ins every ${minutes(SIGN_IN_LIMIT.windowMs)} minutes for each IP address, successful ones included. Reuse your token for its full hour.`,
    ],
  },
} as const satisfies Record<string, GuideSection>;

export const API_HELP = `Email AADB at ${ATTEMPTS_CONTACT_EMAIL} with the time of the call, the error code and your \`attempt_id\`. Never send your secret or a token.`;

function guideMarkdown(section: GuideSection): string {
  const items = section.list.map((item, i) => `${section.ordered ? `${i + 1}.` : "-"} ${item}`);
  return [`## ${section.title}`, section.text, items.join("\n")].filter(Boolean).join("\n\n");
}

// --- Errors ---

type ErrorHelp = { meaning: string; action: string };

export const SIGN_IN_ERROR_HELP: Record<SignInErrorCode, ErrorHelp> = {
  invalid_request: {
    meaning: "A field is missing or empty, or the body could not be read.",
    action: "Fix the request. Check that the ID and secret are in the body.",
  },
  unsupported_grant_type: {
    meaning: "`grant_type` is not `client_credentials`.",
    action: "Fix the request.",
  },
  invalid_client: {
    meaning: "The ID or secret is wrong, or the credential was revoked.",
    action: "Do not retry. Check your settings, then contact AADB.",
  },
  rate_limited: {
    meaning: "Too many sign-ins.",
    action: "Wait the number of seconds in `Retry-After`, then send the same request.",
  },
  server_error: {
    meaning: "Something went wrong on our side.",
    action: "Wait a few seconds, then send the same request. If it continues, contact AADB.",
  },
};

export const API_ERROR_HELP: Record<ApiErrorCode, ErrorHelp> = {
  invalid_token: {
    meaning: "The token is missing, expired or revoked.",
    action: "Sign in again, then send the same request once more.",
  },
  not_found: {
    meaning: "Your company has no such course or certificate, or the course was retired.",
    action: "Do not retry. Check the ID, and that you are not mixing test and live.",
  },
  course_closed: {
    meaning: "The course's accreditation has expired.",
    action: "Do not offer the quiz. Existing certificates still work.",
  },
  course_not_ready: {
    meaning: "The course has no valid 5-question quiz yet.",
    action: "Do not offer the quiz. Contact AADB.",
  },
  quiz_changed: {
    meaning: "The quiz changed after you fetched it.",
    action: "Fetch the course again and have the student answer the new quiz. Do not send the old answers with the new `quiz_version`.",
  },
  attempts_exhausted: {
    meaning: `The student has used all ${MAX_ATTEMPTS} attempts.`,
    action: `Do not retry. Send the student to ${ATTEMPTS_CONTACT_EMAIL}.`,
  },
  no_certificates_available: {
    meaning: "Your company has no certificates left. The quiz was not graded.",
    action: "Buy certificates, then send the same request.",
  },
  attempt_id_reused: {
    meaning: "This `attempt_id` was used for another student or course.",
    action: "Fix how you create IDs, then send a new one.",
  },
  invalid_request: {
    meaning: "Some fields are missing or not valid. `fields` names each one.",
    action: "Show the student what they can fix, then send the corrected request. The same `attempt_id` is fine.",
  },
  rate_limited: {
    meaning: "Too many calls.",
    action: "Wait the number of seconds in `Retry-After`, then send the same request.",
  },
  server_error: {
    meaning: "Something went wrong on our side.",
    action:
      "Wait a few seconds, then send the same request. A submission may have been recorded, so keep the same `attempt_id`. If it continues, contact AADB.",
  },
};

const ERROR_CODES = Object.keys(API_ERRORS) as ApiErrorCode[];
const SIGN_IN_ERROR_CODES = Object.keys(SIGN_IN_ERRORS) as SignInErrorCode[];

/** The codes each signed-in call can return. */
const CALL_ERRORS = {
  getCourse: ["invalid_token", "not_found", "course_closed", "course_not_ready", "rate_limited", "server_error"],
  submitQuiz: ERROR_CODES,
  getCertificate: ["invalid_token", "not_found", "rate_limited", "server_error"],
} satisfies Record<Exclude<OperationId, "signIn">, ApiErrorCode[]>;

const STATUS_TEXT: Record<number, string> = {
  400: "The request is not valid.",
  401: "Not signed in.",
  404: "Not found.",
  409: "The request is valid, but cannot be carried out now. Read `code` for the reason.",
  422: "Some fields are missing or not valid.",
  429: "Too many requests.",
  500: "Something went wrong on our side.",
};

const RETRY_AFTER = {
  "Retry-After": {
    description: "Seconds to wait before the next request.",
    schema: { type: "integer", minimum: 1 },
  },
};

/** One response for each status, with an example of every code it can carry. */
function errorResponses<C extends string>(
  schema: Schema,
  codes: readonly C[],
  describe: (code: C) => { status: number; summary: string; value: unknown },
): Record<string, OpenApiResponse> {
  const responses: Record<string, OpenApiResponse> = {};
  for (const code of codes) {
    const { status, summary, value } = describe(code);
    const response = (responses[status] ??= {
      description: STATUS_TEXT[status]!,
      ...(status === 429 && { headers: RETRY_AFTER }),
      content: { "application/json": { schema, examples: {} } },
    });
    response.content["application/json"].examples![code] = { summary, value };
  }
  return responses;
}

const callErrors = (codes: readonly ApiErrorCode[]) =>
  errorResponses({ $ref: "#/components/schemas/Error" }, codes, (code) => {
    const [status, message] = API_ERRORS[code];
    const fields = { "student.license_states": ["Select your state of licensure"], "answers.q3": ["Answer this question."] };
    return {
      status,
      summary: API_ERROR_HELP[code].meaning,
      value: { error: { code, message, ...(code === "invalid_request" && { fields }) } },
    };
  });

// --- Examples ---

const COURSE_ID = "ACE-2026-99999";
const QUIZ_VERSION = "0123456789abcdef0123456789abcdef";
const OPTIONS = ["First option", "Second option", "Third option", "Fourth option"];

const SIGN_IN_EXAMPLE = {
  grant_type: "client_credentials",
  client_id: "dace_test_EXAMPLE",
  client_secret: "dacesk_EXAMPLE_NOT_REAL",
};

const COURSE_EXAMPLE = {
  course_id: COURSE_ID,
  title: "Example Course",
  ce_hours: 1.5,
  accepting_submissions: true,
  attempts_allowed: MAX_ATTEMPTS,
  quiz_version: QUIZ_VERSION,
  questions: [1, 2, 3, 4, 5].map((n) =>
    n <= 2
      ? { id: `q${n}`, type: "true_false", text: `Example statement ${n}.` }
      : {
          id: `q${n}`,
          type: "multiple_choice",
          text: `Example question ${n}?`,
          options: OPTIONS.map((text, i) => ({ id: "abcd"[i], text })),
        },
  ),
};

const SUBMISSION_EXAMPLE = {
  attempt_id: "example-student-1-try-1",
  course_id: COURSE_ID,
  quiz_version: QUIZ_VERSION,
  student: {
    name: "Jane Example",
    email: "jane@example.com",
    license_states: ["TX"],
    license_number: "00000",
    license_type: "RDH",
  },
  completed_on: "2026-12-15",
  attendance_confirmed: true,
  answers: ["true", "false", "a", "b", "d"].map((answer, i) => ({ question_id: `q${i + 1}`, answer })),
};

const CERTIFICATE_EXAMPLE: ApiCertificate = {
  id: "11111111-2222-4333-8444-555555555555",
  course_id: COURSE_ID,
  course_title: "Example Course",
  provider: "Example Provider",
  ce_hours: 1.5,
  student_name: "Jane Example",
  completed_on: "2026-12-15",
  issued_at: "2026-12-15T18:22:10.000Z",
  pdf_url: "https://files.example.com/certificate.pdf?token=EXAMPLE",
  pdf_url_expires_at: "2026-12-15T18:37:10.000Z",
};

const passedExample = (alreadyIssued: boolean) => ({
  result: "passed",
  already_issued: alreadyIssued,
  certificate: CERTIFICATE_EXAMPLE,
});

const FAILED_EXAMPLE = { result: "failed", score: 2, attempts_left: 2 };

const AUTH_LINE = '  -H "Authorization: Bearer EXAMPLE_TOKEN"';

const curl = (...lines: string[]): Operation["x-codeSamples"] => [
  { lang: "Shell", label: "cURL", source: lines.join(" \\\n") },
];

// --- Schemas ---

const TEST: Schema = { type: "boolean", const: true, description: "Present only with a test credential." };
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });

const certificateFields: Record<keyof ApiCertificate, Schema> = {
  id: {
    type: "string",
    format: "uuid",
    description: "The certificate's ID. Save it with the student's record. Anyone can look it up at dentalace.org/verify.",
  },
  course_id: { type: "string", description: "The course's DentalACE number." },
  course_title: { type: "string" },
  provider: { type: "string", description: "Your company's name, as printed on the certificate." },
  ce_hours: { type: "number", minimum: 0, description: "CE hours. Can have decimals." },
  student_name: { type: "string" },
  completed_on: { type: "string", format: "date", description: "The date the student completed the course." },
  issued_at: { type: "string", format: "date-time", description: "When the certificate was issued, in UTC." },
  pdf_url: {
    type: ["string", "null"],
    description: `A link to the PDF that works for ${PDF_MINUTES} minutes and needs no token. Never store or email it. \`null\` means the PDF is not ready. The certificate is still valid, so fetch it again after a few seconds.`,
  },
  pdf_url_expires_at: {
    type: ["string", "null"],
    format: "date-time",
    description: "When `pdf_url` stops working. `null` when `pdf_url` is.",
  },
};

const schemas: Record<string, Schema> = {
  SignInRequest: {
    type: "object",
    required: ["grant_type", "client_id", "client_secret"],
    properties: {
      grant_type: { type: "string", const: "client_credentials" },
      client_id: { type: "string", minLength: 1, description: "Starts with `dace_test_` or `dace_live_`." },
      client_secret: { type: "string", minLength: 1, description: "The secret shown when the credential was created." },
    },
  },
  Token: {
    type: "object",
    required: ["access_token", "token_type", "expires_in"],
    properties: {
      access_token: { type: "string", description: "Send it with every other call." },
      token_type: { type: "string", const: "Bearer" },
      expires_in: { type: "integer", description: `How long the token lasts, in seconds: ${API_TOKEN_SECONDS}.` },
      test: TEST,
    },
  },
  SignInError: {
    type: "object",
    required: ["error"],
    properties: { error: { type: "string", enum: SIGN_IN_ERROR_CODES } },
  },
  Question: {
    type: "object",
    required: ["id", "type", "text"],
    properties: {
      id: { type: "string", description: "`q1` to `q5`. Use it as `question_id` when you submit." },
      type: { type: "string", enum: ["true_false", "multiple_choice"] },
      text: { type: "string" },
      options: {
        type: "array",
        minItems: 4,
        maxItems: 4,
        description: "Only for `multiple_choice`.",
        items: {
          type: "object",
          required: ["id", "text"],
          properties: {
            id: { type: "string", enum: ["a", "b", "c", "d"], description: "Send it as the `answer`." },
            text: { type: "string" },
          },
        },
      },
    },
  },
  Course: {
    type: "object",
    required: [
      "course_id",
      "title",
      "ce_hours",
      "accepting_submissions",
      "attempts_allowed",
      "quiz_version",
      "questions",
    ],
    properties: {
      course_id: { type: "string", description: "The course's DentalACE number." },
      title: { type: "string" },
      ce_hours: { type: "number", minimum: 0, description: "CE hours. Can have decimals." },
      accepting_submissions: {
        type: "boolean",
        description:
          "Check this before you show the quiz. `false` means your company has no certificates left, so tell the student to come back later.",
      },
      attempts_allowed: { type: "integer", description: "Attempts each student has in total for this course." },
      quiz_version: { type: "string", description: "Keep it with the student's quiz, and send it back unchanged." },
      questions: { type: "array", minItems: 5, maxItems: 5, items: ref("Question") },
      test: TEST,
    },
  },
  Submission: {
    type: "object",
    required: [
      "attempt_id",
      "course_id",
      "quiz_version",
      "student",
      "completed_on",
      "attendance_confirmed",
      "answers",
    ],
    properties: {
      attempt_id: {
        type: "string",
        minLength: 1,
        maxLength: 100,
        description: "Your own ID for this quiz submission. It makes retries safe, and must be unique across all your courses.",
      },
      course_id: { type: "string", minLength: 1, description: "As in the course response." },
      quiz_version: {
        type: "string",
        minLength: 1,
        description: "Unchanged from the course response the student's quiz came from.",
      },
      student: {
        type: "object",
        required: ["name", "email", "license_states"],
        description: "The person the certificate is for.",
        properties: {
          name: {
            type: "string",
            minLength: 2,
            maxLength: 200,
            description: "Full name as it should appear on the certificate.",
          },
          email: {
            type: "string",
            format: "email",
            maxLength: 200,
            description:
              "The student's own email address. We send the certificate here, and it cannot be changed later. Endings that do not exist, such as `.con`, are refused.",
          },
          license_states: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: { type: "string", enum: JURISDICTION_CODES },
            description:
              "Where the student is licensed, as two-letter codes: US states, `DC`, and Canadian provinces and territories.",
          },
          license_number: {
            type: ["string", "null"],
            maxLength: 100,
            description: "Send it as text, not as a JSON number.",
          },
          license_type: {
            type: ["string", "null"],
            maxLength: 100,
            description:
              "Use `RDH` (dental hygienist), `DDS/DMD` (dentist), `DA` (dental assistant) or `Other`. Other text is stored as sent.",
            examples: ["RDH", "DDS/DMD", "DA", "Other"],
          },
        },
      },
      completed_on: {
        type: "string",
        format: "date",
        description:
          "The date the student completed the course, as `YYYY-MM-DD`. Within the last 10 years and not in the future.",
      },
      attendance_confirmed: {
        type: "boolean",
        const: true,
        description: "Ask the student to confirm that they attended the course.",
      },
      answers: {
        type: "array",
        minItems: 5,
        maxItems: 5,
        description: "One entry for each question, in any order.",
        items: {
          type: "object",
          required: ["question_id", "answer"],
          properties: {
            question_id: { type: "string", enum: ["q1", "q2", "q3", "q4", "q5"], description: "The question's `id`." },
            answer: {
              type: "string",
              enum: ["true", "false", "a", "b", "c", "d"],
              description:
                "Always text: `\"true\"` or `\"false\"` for a `true_false` question, or the `id` of the chosen option.",
            },
          },
        },
      },
    },
  },
  Certificate: {
    type: "object",
    required: Object.keys(certificateFields),
    properties: certificateFields,
  },
  CertificateResponse: {
    type: "object",
    required: Object.keys(certificateFields),
    properties: { ...certificateFields, test: TEST },
  },
  Passed: {
    type: "object",
    required: ["result", "already_issued", "certificate"],
    properties: {
      result: { type: "string", const: "passed" },
      already_issued: {
        type: "boolean",
        description:
          "`true` when the student already had a certificate for this course. Nothing is graded or charged again, and no email is sent.",
      },
      certificate: ref("Certificate"),
      test: TEST,
    },
  },
  Failed: {
    type: "object",
    required: ["result", "score", "attempts_left"],
    properties: {
      result: { type: "string", const: "failed" },
      score: { type: "integer", minimum: 0, maximum: 5, description: "How many of the 5 answers were correct." },
      attempts_left: { type: "integer", minimum: 0, maximum: MAX_ATTEMPTS, description: "At 0, send the student to AADB." },
      questions: {
        type: "array",
        description: "Which answers were correct. Left out when you repeat an `attempt_id`.",
        items: {
          type: "object",
          required: ["id", "correct"],
          properties: { id: { type: "string" }, correct: { type: "boolean" } },
        },
      },
      test: TEST,
    },
  },
  Error: {
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string", enum: ERROR_CODES, description: "Use this in your program." },
          message: { type: "string", description: "For people. The wording may change." },
          fields: {
            type: "object",
            description:
              "Only with `invalid_request`. Names each problem by its place in your request, such as `student.email` or `answers.q3`. `body` means the body is not a JSON object.",
            additionalProperties: { type: "array", items: { type: "string" } },
          },
        },
      },
      test: TEST,
    },
  },
};

/** A schema with every $ref replaced by what it points to. */
export function resolveSchema(schema: Schema): Schema {
  if (schema.$ref) return resolveSchema(schemas[schema.$ref.split("/").at(-1)!]!);
  return {
    ...schema,
    ...(schema.properties && {
      properties: Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, resolveSchema(v)])),
    }),
    ...(schema.items && { items: resolveSchema(schema.items) }),
    ...(schema.oneOf && { oneOf: schema.oneOf.map(resolveSchema) }),
  };
}

// --- Operations ---

const signIn: Operation = {
  operationId: "signIn",
  summary: "Sign in",
  description:
    "Trades your client ID and secret for a token that lasts one hour. This is the OAuth 2.0 client credentials grant. Send the ID and secret in the body: HTTP Basic is not supported, so set an OAuth library to `client_secret_post`. Reuse the token for all calls. When a call returns `401`, sign in again and repeat it once.",
  security: [],
  requestBody: {
    required: true,
    content: {
      "application/json": { schema: ref("SignInRequest"), example: SIGN_IN_EXAMPLE },
      "application/x-www-form-urlencoded": { schema: ref("SignInRequest"), example: SIGN_IN_EXAMPLE },
    },
  },
  responses: {
    "200": {
      description: "Signed in.",
      content: {
        "application/json": {
          schema: ref("Token"),
          example: { access_token: "EXAMPLE_TOKEN", token_type: "Bearer", expires_in: API_TOKEN_SECONDS },
        },
      },
    },
    ...errorResponses(ref("SignInError"), SIGN_IN_ERROR_CODES, (code) => ({
      status: SIGN_IN_ERRORS[code],
      summary: SIGN_IN_ERROR_HELP[code].meaning,
      value: { error: code },
    })),
  },
  "x-codeSamples": curl(
    `curl -X POST ${API_BASE_URL}/auth/token`,
    ...Object.entries(SIGN_IN_EXAMPLE).map(([key, value]) => `  -d ${key}=${value}`),
  ),
};

const getCourse: Operation = {
  operationId: "getCourse",
  summary: "Fetch a course and its quiz",
  description:
    "Returns the course's quiz without the correct answers. Call it each time a student starts the quiz, because a quiz can change.",
  parameters: [
    {
      name: "course_id",
      in: "path",
      required: true,
      description: "The course's DentalACE number. URL-encode spaces and other special characters.",
      schema: { type: "string" },
      example: COURSE_ID,
    },
  ],
  responses: {
    "200": {
      description: "The course and its quiz.",
      content: { "application/json": { schema: ref("Course"), example: COURSE_EXAMPLE } },
    },
    ...callErrors(CALL_ERRORS.getCourse),
  },
  "x-codeSamples": curl(`curl ${API_BASE_URL}/courses/${COURSE_ID}`, AUTH_LINE),
};

const submitQuiz: Operation = {
  operationId: "submitQuiz",
  summary: "Submit a student's answers",
  description:
    "Grades the quiz. A pass issues the official certificate, uses one certificate from your balance and emails the certificate to the student. A fail is not an error, so read `result`, not only the status code.",
  requestBody: {
    required: true,
    content: { "application/json": { schema: ref("Submission"), example: SUBMISSION_EXAMPLE } },
  },
  responses: {
    "201": {
      description: "Passed. A new certificate was issued.",
      content: { "application/json": { schema: ref("Passed"), example: passedExample(false) } },
    },
    "200": {
      description: "Not passed, or the student already had a certificate for this course.",
      content: {
        "application/json": {
          schema: {
            oneOf: [ref("Failed"), ref("Passed")],
            discriminator: {
              propertyName: "result",
              mapping: { failed: ref("Failed").$ref!, passed: ref("Passed").$ref! },
            },
          },
          examples: {
            failed: {
              summary: "Not passed",
              value: {
                ...FAILED_EXAMPLE,
                questions: [1, 2, 3, 4, 5].map((n) => ({ id: `q${n}`, correct: n <= 2 })),
              },
            },
            failed_again: { summary: "Not passed, same attempt_id sent again", value: FAILED_EXAMPLE },
            already_issued: { summary: "Already certified", value: passedExample(true) },
          },
        },
      },
    },
    ...callErrors(CALL_ERRORS.submitQuiz),
  },
  "x-codeSamples": curl(
    `curl -X POST ${API_BASE_URL}/certificates`,
    AUTH_LINE,
    '  -H "Content-Type: application/json"',
    `  -d '${JSON.stringify(SUBMISSION_EXAMPLE, null, 2).replaceAll("\n", "\n  ")}'`,
  ),
};

const getCertificate: Operation = {
  operationId: "getCertificate",
  summary: "Fetch a certificate and its PDF",
  description: `Returns one of your certificates with a new PDF link. Links last ${PDF_MINUTES} minutes, so call this each time the student clicks Download, then send them to the new \`pdf_url\`.`,
  parameters: [
    {
      name: "id",
      in: "path",
      required: true,
      description: "The certificate's `id` from the submit response.",
      schema: { type: "string", format: "uuid" },
      example: CERTIFICATE_EXAMPLE.id,
    },
  ],
  responses: {
    "200": {
      description: "The certificate.",
      content: { "application/json": { schema: ref("CertificateResponse"), example: CERTIFICATE_EXAMPLE } },
    },
    ...callErrors(CALL_ERRORS.getCertificate),
  },
  "x-codeSamples": curl(`curl ${API_BASE_URL}/certificates/${CERTIFICATE_EXAMPLE.id}`, AUTH_LINE),
};

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "DentalACE Certificate API",
    version: "1.0.0",
    summary: "Course quizzes and official AADB certificates on a CE provider's own website.",
    description: [
      "With this API, a student takes a course's DentalACE quiz on your website and gets the official AADB certificate there. DentalACE is the course accreditation service of the American Association of Dental Boards (AADB). All credentials, IDs and people in the examples are made up.",
      ...Object.values(API_GUIDE).map(guideMarkdown),
      `## Help\n\n${API_HELP}`,
    ].join("\n\n"),
    contact: { name: "AADB", email: ATTEMPTS_CONTACT_EMAIL },
  },
  servers: [{ url: API_BASE_URL }],
  security: [{ token: [] }],
  paths: Object.fromEntries(
    Object.values({ signIn, getCourse, submitQuiz, getCertificate }).map((operation) => {
      const { path, method } = API_OPERATIONS[operation.operationId];
      return [path, { [method]: operation }];
    }),
  ) as Record<string, Partial<Record<"get" | "post", Operation>>>,
  components: {
    securitySchemes: {
      token: { type: "http", scheme: "bearer", description: "The `access_token` from Sign in." },
    },
    schemas,
  },
};
