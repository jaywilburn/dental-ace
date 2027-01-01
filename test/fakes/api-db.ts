import { Prisma } from "@prisma/client";
import type { QuizQuestion } from "@/lib/forms/application/schemas";

/*
  An in-memory stand-in for the few Prisma calls the provider certificate API
  makes, so its tests can run the real issuing path and look at the rows and
  balance it leaves. A query is answered by matching its where clause, so a
  dropped filter shows up as a wrong result.
*/

export const QUIZ: QuizQuestion[] = [
  { type: "TF", question: "Gloves are required.", correctAnswer: "True" },
  { type: "TF", question: "Masks are optional.", correctAnswer: "False" },
  { type: "MC", question: "Pick the first one.", options: ["one", "two", "three", "four"], correctIndex: 0 },
  { type: "MC", question: "Pick the second one.", options: ["one", "two", "three", "four"], correctIndex: 1 },
  { type: "MC", question: "Pick the fourth one.", options: ["one", "two", "three", "four"], correctIndex: 3 },
];

type Row = Record<string, unknown>;

export const CERT_ID = "11111111-1111-4111-8111-111111111111";
export const certId = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;

const day = 86_400_000;

export function companyRow(change: Row = {}) {
  return { id: "company-1", name: "AROMS", certBalance: 10, certAlertThreshold: 3, totalCertsIssued: 0, ...change };
}

export function courseRow(change: Row = {}) {
  return {
    id: "course-1",
    companyId: "company-1",
    courseIdNumber: "ACE-2026-00062",
    attendeeLinkToken: "link-token",
    expiresAt: new Date(Date.now() + 365 * day),
    retiredAt: null,
    eventId: null,
    certsIssuedCount: 0,
    quizQuestions: QUIZ as unknown,
    application: {
      courseTitle: "Antibiotic Guide",
      ceHours: new Prisma.Decimal("1.00"),
      courseType: "Pharmacology",
      deliveryMethod: "On Demand Recording",
    },
    ...change,
  };
}

/** A passed certificate with a stored PDF, issued through /attend. */
export function certRow(change: Row = {}) {
  return {
    id: CERT_ID,
    courseId: "course-1",
    eventId: null,
    event: null,
    companyId: "company-1",
    attendeeName: "Jane Doe",
    attendeeEmail: "jane@example.com",
    licenseNumber: null,
    licenseType: null,
    deliveryMethod: "On Demand Recording",
    quizResponses: [],
    score: 5,
    passed: true,
    certPdfUrl: `${CERT_ID}.pdf`,
    completedAt: new Date("2026-12-15T12:00:00Z"),
    issuedAt: new Date("2026-12-16T18:22:10Z"),
    legacyCertNumber: null,
    supersededAt: null,
    attemptResetAt: null,
    apiCredentialId: null,
    apiAttemptId: null,
    ...change,
  };
}

export const db: { companies: Row[]; courses: Row[]; certs: Row[] } = { companies: [], courses: [], certs: [] };

export function resetDb() {
  db.companies = [companyRow()];
  db.courses = [courseRow()];
  db.certs = [];
}

/** Postgres ILIKE, which is what Prisma sends for a case-insensitive equals. */
function ilike(value: string, pattern: string): boolean {
  const source = pattern.replace(/\\(.)|([%_])|([^\\%_])/g, (_, escaped, wild, plain) =>
    wild ? (wild === "%" ? ".*" : ".") : (escaped ?? plain).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  return new RegExp(`^${source}$`, "is").test(value);
}

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, want]) => {
    if (key === "companyId_apiAttemptId") return matches(row, want as Row);
    const have = row[key];
    if (want === null || typeof want !== "object") return have === want;
    const filter = want as Row;
    if ("equals" in filter) {
      return filter.mode === "insensitive"
        ? ilike(String(have), String(filter.equals))
        : have === filter.equals;
    }
    return typeof have === "object" && have !== null && matches(have as Row, filter);
  });
}

const companyOf = (row: Row) => db.companies.find((c) => c.id === row.companyId) ?? null;
const joinCourse = (row: Row): Row => ({ ...row, company: companyOf(row) });
const joinCert = (row: Row): Row => {
  const course = db.courses.find((c) => c.id === row.courseId);
  return { ...row, company: companyOf(row), course: course ? joinCourse(course) : null };
};
const findCerts = (where: Row) => db.certs.map(joinCert).filter((row) => matches(row, where));

/** Applies a Prisma update, including increment and decrement. */
function apply(row: Row, data: Row) {
  for (const [key, value] of Object.entries(data)) {
    const step = value as { increment?: number; decrement?: number } | null;
    if (step && typeof step === "object" && ("increment" in step || "decrement" in step)) {
      row[key] = (row[key] as number) + (step.increment ?? 0) - (step.decrement ?? 0);
    } else row[key] = value;
  }
}

function update(rows: Row[], { where, data }: { where: Row; data: Row }) {
  const row = rows.find((r) => matches(r, where));
  if (!row) throw new Error("Record to update not found");
  apply(row, data);
  return row;
}

type Args = { where: Row; data: Row; orderBy?: Record<string, "asc" | "desc"> };

/** Insertion order unless the query asks for another. */
function sorted(rows: Row[], orderBy: Args["orderBy"]): Row[] {
  const [key, direction] = Object.entries(orderBy ?? {})[0] ?? [];
  if (!key) return rows;
  const sign = direction === "desc" ? -1 : 1;
  return rows.sort((a, b) => sign * (Number(a[key]) - Number(b[key])));
}

export const fakePrisma = {
  $transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(fakePrisma),
  $executeRaw: async () => 1,
  company: {
    findUniqueOrThrow: async ({ where }: Args) => {
      const row = db.companies.find((c) => matches(c, where));
      if (!row) throw new Error("No company");
      return { ...row };
    },
    update: async (args: Args) => update(db.companies, args),
  },
  accreditedCourse: {
    findFirst: async ({ where }: Args) => db.courses.map(joinCourse).find((c) => matches(c, where)) ?? null,
    updateMany: async ({ where, data }: Args) => {
      const rows = db.courses.filter((c) => matches(c, where));
      rows.forEach((row) => apply(row, data));
      return { count: rows.length };
    },
  },
  issuedCertificate: {
    findUnique: async ({ where }: Args) => findCerts(where)[0] ?? null,
    findFirst: async ({ where, orderBy }: Args) => sorted(findCerts(where), orderBy)[0] ?? null,
    findMany: async ({ where, orderBy }: Args) => sorted(findCerts(where), orderBy),
    count: async ({ where }: Args) => findCerts(where).length,
    create: async ({ data }: Args) => {
      const row = certRow({ id: certId(db.certs.length + 1), certPdfUrl: null, issuedAt: new Date(), ...data });
      db.certs.push(row);
      return row;
    },
    update: async (args: Args) => update(db.certs, args),
  },
};
