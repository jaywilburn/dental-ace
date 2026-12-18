/*
  Create, store and email certificate PDFs for listed certificates, through the
  same core as the admin "Generate PDF" control (lib/certificates/regenerate.ts).

  First use: Airway Circle (client email 2026-12-09). Five students hold legacy
  certificates that were imported without a PDF, so they never had anything to
  download:
    LEGACY-DA151-00142 Chelsea Madison, LEGACY-DA151-00143 Tiffany Duncan,
    LEGACY-DA151-00144 Laura Murphy, LEGACY-DA151-00145 Gleisy Delgado
    (Foundations of Orofacial Myofunctional Therapy), and
    LEGACY-DA148-01473 Elisha Allred (MYO Circle).

  Usage:
    pnpm fix:regenerate-certs --certs=<id|legacy number>,... --reason="..."                      dry run: print the plan
    pnpm fix:regenerate-certs --certs=... --reason="..." --test-to=you@example.com            send previews only to you
    pnpm fix:regenerate-certs --certs=... --reason="..." --apply                              store, email, audit

  Certificates that already have a PDF are skipped unless --include-existing,
  so re-running after an --apply never emails anyone twice. Every --apply writes
  a CERTIFICATE_REGENERATED audit row per certificate (actor: ADMIN_EMAIL) and a
  run log in .scratch/regenerate-certificates/.
*/
import { config } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { regenerateCertificate, type RegenerateDeps } from "@/lib/certificates/regenerate";
import { checkRegenerable } from "@/lib/certificates/regenerate-rules";
import { signCertClaimToken } from "@/lib/protrack/cert-claim-token";
import { parseRegenerateArgs, type CertRef } from "./regenerate-certificates-args";

config({ path: ".env.local" });

// Pinned instead of appBaseUrl(): .env.local has no NEXT_PUBLIC_APP_URL, so
// appBaseUrl() would fall back to localhost, and the apex domain redirects.
// Links in a certificate email are long-lived.
const BASE_URL = "https://www.dentalace.org";
const CERTS_BUCKET = process.env.SUPABASE_STORAGE_BUCKET_CERTS ?? "certificates";
const ADMIN_EMAIL = "jay@wilburncreative.com";
const OUT_DIR = join(process.cwd(), ".scratch", "regenerate-certificates");

async function findCert(prisma: PrismaClient, ref: CertRef) {
  return prisma.issuedCertificate.findFirst({
    where: ref.kind === "id" ? { id: ref.value } : { legacyCertNumber: ref.value },
    select: {
      id: true,
      passed: true,
      eventId: true,
      supersededAt: true,
      attendeeName: true,
      attendeeEmail: true,
      licenseNumber: true,
      deliveryMethod: true,
      completedAt: true,
      issuedAt: true,
      legacyCertNumber: true,
      certPdfUrl: true,
      company: { select: { name: true } },
      course: {
        select: {
          courseIdNumber: true,
          attendeeLinkToken: true,
          application: { select: { courseTitle: true, ceHours: true, deliveryMethod: true } },
        },
      },
    },
  });
}

async function main() {
  const parsed = parseRegenerateArgs(process.argv.slice(2));
  if (!parsed.ok) throw new Error(parsed.error);
  const { refs, reason, mode, testTo, includeExisting } = parsed.args;

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not set");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) });

  try {
    const admin = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true, staffRole: true } });
    if (!admin || admin.staffRole !== "ADMIN") throw new Error(`${ADMIN_EMAIL} is not an ADMIN account.`);

    // ── Plan ────────────────────────────────────────────────────────────────
    const targets: string[] = [];
    console.log(`\nMode: ${mode}${testTo ? ` (previews to ${testTo})` : ""}\n`);
    for (const ref of refs) {
      const row = await findCert(prisma, ref);
      if (!row) throw new Error(`${ref.value}: no such certificate. Nothing was done.`);
      const check = checkRegenerable(row);
      const course = row.course
        ? `${row.course.courseIdNumber} ${row.course.application.courseTitle ?? "(no title)"}`
        : "(event)";
      let status: string;
      if (!check.ok) status = `REFUSED: ${check.error}`;
      else if (row.certPdfUrl && !includeExisting) status = "skip: already has a PDF (--include-existing to redo)";
      else {
        status = row.certPdfUrl ? "will regenerate" : "will generate";
        targets.push(row.id);
      }
      console.log(
        `${ref.value}\n  ${row.attendeeName} <${row.attendeeEmail}>\n  ${course} · ${row.company.name}\n  ${status}\n`,
      );
    }
    console.log(`${targets.length} of ${refs.length} to process.`);
    if (mode === "dry" || targets.length === 0) {
      if (mode === "dry") console.log("Dry run: nothing was stored or sent. Add --test-to=<you> to preview, then --apply.");
      return;
    }

    // The audit row is written after the email. Without the enum value that
    // insert fails once the student already has the email, cert_pdf_url is
    // left unset, and a re-run would email them again. Refuse up front.
    const [{ present }] = await prisma.$queryRaw<{ present: boolean }[]>`
      select exists (
        select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
        where t.typname = 'AdminAuditAction' and e.enumlabel = 'CERTIFICATE_REGENERATED'
      ) as present`;
    if (!present) {
      throw new Error("Apply migration 20261212120000_certificate_regenerated to this database first. Nothing was sent.");
    }

    // ── Clients ─────────────────────────────────────────────────────────────
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY is not set");
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    const storage = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } }).storage;
    const resend = new Resend(apiKey);
    const from = process.env.RESEND_FROM_EMAIL ?? "noreply@dentalace.org";

    // The claim token is signed with the LOCAL SESSION_SECRET. Production
    // rejects it (redirect to /login?error=cert_claim) if the secrets differ,
    // so prove one link before anything is sent. A valid link behaves exactly
    // as the attendee's click would (attach to their own account, or sign-up).
    const probe = await fetch(`${BASE_URL}/api/protrack/claim-certificate?token=${signCertClaimToken(targets[0])}`, {
      redirect: "manual",
    });
    if (probe.status !== 303 || (probe.headers.get("location") ?? "").includes("error=cert_claim")) {
      throw new Error("Production rejected the ProTrack claim link: SESSION_SECRET in .env.local does not match. Nothing was sent.");
    }

    const deps: RegenerateDeps = {
      db: prisma,
      uploadPdf: async (path, pdf) => {
        const { error } = await storage
          .from(CERTS_BUCKET)
          .upload(path, pdf, { contentType: "application/pdf", upsert: true });
        if (error) throw new Error(error.message);
      },
      sendEmail: async ({ to, subject, react, attachments }) => {
        const { error } = await resend.emails.send({
          from,
          to,
          subject,
          react,
          // base64, as lib/email/send.ts does.
          attachments: attachments.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })),
        });
        if (error) throw new Error(error.message);
      },
      baseUrl: BASE_URL,
    };

    // ── Run ─────────────────────────────────────────────────────────────────
    // The log is rewritten after every certificate, so a crash mid-run still
    // leaves a record of who was already emailed.
    const results: unknown[] = [];
    const logFile = join(OUT_DIR, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    const saveLog = () => {
      if (mode !== "apply") return;
      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(logFile, JSON.stringify({ reason, results }, null, 2));
    };
    let failures = 0;
    for (const certificateId of targets) {
      const outcome = await regenerateCertificate(deps, {
        certificateId,
        actorUserId: admin.id,
        sendEmail: true,
        reason,
        ...(mode === "test" ? { previewTo: testTo } : {}),
      });
      results.push({ certificateId, ...outcome });
      saveLog();
      const bad =
        outcome.status === "refused" ||
        outcome.status === "failed" ||
        outcome.status === "unrecorded" ||
        (outcome.status === "done" && !outcome.emailed);
      if (bad) failures += 1;
      console.log(`${bad ? "FAILED" : "ok"}  ${certificateId}  ${JSON.stringify(outcome)}`);
      if (outcome.status === "unrecorded") {
        // A failed write is likely to fail for everyone; stop before emailing more.
        console.log(
          `\nStopped: ${outcome.emailed ? "the email went out but " : ""}the database write failed. Do NOT re-run for ${certificateId}; fix the cause first.`,
        );
        break;
      }
    }

    if (mode === "apply") console.log(`\nRun log: ${logFile}`);
    if (failures > 0) {
      console.log("\nSome failed. A stored PDF is kept even when its email failed; re-run with --include-existing and only those ids.");
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
