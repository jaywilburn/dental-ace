/*
  Hide duplicate LEGACY certificates for one company, without deleting them.
  Client request 2026-12-08 (Airway Circle's Certificate Log showed the same
  attendee two or three times for one course). Spec:
  .scratch/legacy-duplicate-certs/spec.md. Rules live in
  scripts/legacy-duplicate-certs-plan.ts (unit-tested): same course/event +
  same email, every copy a legacy import, keep the earliest.

  For each hidden copy, in ONE transaction under the company row lock:
    - stamp issued_certificates.superseded_at and superseded_by_id (the kept copy);
    - delete its ProTrack copy (ce_certificates), a derived row the sync will not
      re-create because both sync paths skip superseded certificates;
    - lower companies.total_certs_issued and the course's (or event's)
      certs_issued_count, floored at zero. cert_balance is never touched;
    - write one LEGACY_CERTS_SUPERSEDED audit row for the run.
  Public Verify still finds a hidden copy by its legacy number.

  Usage:
    pnpm fix:legacy-duplicate-certs --company="Airway Circle"             dry run: print the plan
    pnpm fix:legacy-duplicate-certs --company="Airway Circle" --rehearse  run the transaction, then roll back
    pnpm fix:legacy-duplicate-certs --company="Airway Circle" --apply     write (snapshot first)

  --company takes the company id or its exact name (case-insensitive). Before
  --apply, the plan is re-computed under the lock and must match the dry-run
  plan, so a concurrent change aborts instead of hiding something unreviewed.
  A re-run finds nothing to do. Undo, if ever needed: the snapshot in
  .scratch/legacy-duplicate-certs/ holds every row and counter before the run.
*/
import { config } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { AdminAuditAction, Prisma, PrismaClient } from "@prisma/client";
import {
  counterMoves,
  decremented,
  hiddenPairs,
  parseSupersedeArgs,
  planSupersede,
  type CertRow,
  type SupersedePlan,
} from "./legacy-duplicate-certs-plan";

config({ path: ".env.local" });

const ADMIN_EMAIL = "jay@wilburncreative.com";
const OUT_DIR = join(process.cwd(), ".scratch", "legacy-duplicate-certs");

/** Thrown at the end of a --rehearse transaction so every statement runs and nothing commits. */
class RehearsalRollback extends Error {}

type Client = PrismaClient | Prisma.TransactionClient;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveCompany(prisma: PrismaClient, ref: string) {
  const matches = await prisma.company.findMany({
    where: UUID_RE.test(ref) ? { id: ref } : { name: { equals: ref, mode: "insensitive" } },
    select: { id: true, name: true },
  });
  if (matches.length === 0) throw new Error(`No company matches "${ref}".`);
  if (matches.length > 1) throw new Error(`"${ref}" matches ${matches.length} companies; pass the id instead.`);
  return matches[0];
}

async function loadRows(client: Client, companyId: string): Promise<CertRow[]> {
  return client.issuedCertificate.findMany({
    where: { companyId, passed: true, supersededAt: null },
    select: {
      id: true,
      attendeeName: true,
      attendeeEmail: true,
      courseId: true,
      eventId: true,
      legacyCertNumber: true,
      issuedAt: true,
    },
  });
}

async function loadLabels(client: Client, plan: SupersedePlan): Promise<Map<string, string>> {
  const ids = [...new Set([...plan.groups, ...plan.mixed, ...plan.nameOnly].map((g) => g.targetId))];
  const [courses, events] = await Promise.all([
    client.accreditedCourse.findMany({ where: { id: { in: ids } }, select: { id: true, courseIdNumber: true } }),
    client.event.findMany({ where: { id: { in: ids } }, select: { id: true, eventIdNumber: true, name: true } }),
  ]);
  const labels = new Map<string, string>();
  for (const c of courses) labels.set(c.id, c.courseIdNumber);
  for (const e of events) labels.set(e.id, e.eventIdNumber ?? e.name);
  return labels;
}

const day = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
const legacy = (r: CertRow) => r.legacyCertNumber ?? "(platform-issued)";

function printPlan(plan: SupersedePlan, labels: Map<string, string>): void {
  const label = (id: string) => labels.get(id) ?? id;
  console.log(`\nDuplicates to hide (${plan.groups.length} attendee/course pair(s)):`);
  if (plan.groups.length === 0) console.log("  none");
  for (const g of plan.groups) {
    console.log(`  ${label(g.targetId)}  ${g.keep.attendeeName} <${g.email}>`);
    console.log(`    keep  ${legacy(g.keep)}  ${day(g.keep.issuedAt)}  ${g.keep.id}`);
    for (const h of g.hide) console.log(`    hide  ${legacy(h)}  ${day(h.issuedAt)}  ${h.id}`);
  }
  if (plan.mixed.length > 0) {
    console.log(`\nNOT changed: groups that include a platform-issued certificate (${plan.mixed.length}):`);
    for (const m of plan.mixed) {
      console.log(`  ${label(m.targetId)}  <${m.email}>`);
      for (const r of m.rows) console.log(`    ${legacy(r)}  ${day(r.issuedAt)}  ${r.id}`);
    }
  }
  if (plan.nameOnly.length > 0) {
    console.log(`\nNOT changed: same name under different emails, for the client to confirm (${plan.nameOnly.length}):`);
    for (const n of plan.nameOnly) {
      console.log(`  ${label(n.targetId)}  ${n.name}`);
      for (const r of n.rows) console.log(`    <${r.attendeeEmail}>  ${legacy(r)}  ${day(r.issuedAt)}  ${r.id}`);
    }
  }
}

function sameHidePlan(a: SupersedePlan, b: SupersedePlan): boolean {
  const key = (p: SupersedePlan) =>
    hiddenPairs(p)
      .map((x) => `${x.id}>${x.supersededById}`)
      .sort()
      .join(",");
  return key(a) === key(b);
}

async function main(): Promise<void> {
  const { company: companyRef, mode } = parseSupersedeArgs(process.argv.slice(2));
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not set");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) });
  try {
    console.log(`Target DB: ${new URL(dbUrl).host}  |  mode: ${mode}`);
    const company = await resolveCompany(prisma, companyRef);
    console.log(`Company: ${company.name} (${company.id})`);

    const admin = await prisma.user.findUnique({
      where: { email: ADMIN_EMAIL },
      select: { id: true, staffRole: true },
    });
    if (!admin || admin.staffRole !== "ADMIN") throw new Error(`${ADMIN_EMAIL} is not an ADMIN account.`);

    const preview = planSupersede(await loadRows(prisma, company.id));
    printPlan(preview, await loadLabels(prisma, preview));
    const moves = counterMoves(preview);
    console.log(`\nTotals: ${moves.hiddenTotal} certificate(s) to hide across ${preview.groups.length} attendee/course pair(s).`);

    const [{ present: auditEnumReady }] = await prisma.$queryRaw<{ present: boolean }[]>`
      select exists (
        select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
        where t.typname = 'AdminAuditAction' and e.enumlabel = 'LEGACY_CERTS_SUPERSEDED'
      ) as present`;
    if (!auditEnumReady) {
      const msg =
        "AdminAuditAction.LEGACY_CERTS_SUPERSEDED is not in this database yet. Apply migration " +
        "20261208150000_legacy_cert_superseded (pnpm exec prisma migrate deploy) first.";
      if (mode !== "dry-run") throw new Error(msg);
      console.warn(`\nWARNING: ${msg}`);
    }

    if (mode === "dry-run") {
      console.log("\nDry run only. Re-run with --rehearse to prove the transaction, then --apply to write.");
      return;
    }
    if (moves.hiddenTotal === 0) {
      console.log("\nNothing to hide.");
      return;
    }

    const rehearse = mode === "rehearse";
    const snapshotPath = join(
      OUT_DIR,
      `${company.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
    );

    try {
      await prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`select id from public.companies where id = ${company.id}::uuid for update`;

          // Re-plan under the lock: what gets written must be what was printed.
          const plan = planSupersede(await loadRows(tx, company.id));
          if (!sameHidePlan(plan, preview)) {
            throw new Error("The certificates changed since the dry run. Nothing was written; run it again.");
          }
          const pairs = hiddenPairs(plan);
          const hiddenIds = pairs.map((p) => p.id);
          const { perCourse, perEvent, hiddenTotal } = counterMoves(plan);

          const [companyBefore, coursesBefore, eventsBefore, hiddenRows, protrackCopies] = await Promise.all([
            tx.company.findUniqueOrThrow({
              where: { id: company.id },
              select: { totalCertsIssued: true, certBalance: true },
            }),
            tx.accreditedCourse.findMany({
              where: { id: { in: [...perCourse.keys()] } },
              select: { id: true, courseIdNumber: true, certsIssuedCount: true },
            }),
            tx.event.findMany({
              where: { id: { in: [...perEvent.keys()] } },
              select: { id: true, eventIdNumber: true, certsIssuedCount: true },
            }),
            tx.issuedCertificate.findMany({ where: { id: { in: hiddenIds } } }),
            tx.ceCertificate.findMany({ where: { issuedCertificateId: { in: hiddenIds } } }),
          ]);

          if (!rehearse) {
            mkdirSync(OUT_DIR, { recursive: true });
            writeFileSync(
              snapshotPath,
              JSON.stringify(
                {
                  note: `Before superseding ${hiddenTotal} duplicate legacy certificate(s) for ${company.name}.`,
                  company: { id: company.id, name: company.name, ...companyBefore },
                  courses: coursesBefore,
                  events: eventsBefore,
                  pairs,
                  issuedCertificates: hiddenRows,
                  ceCertificates: protrackCopies,
                },
                null,
                2,
              ),
            );
            console.log(`\nSnapshot written: ${snapshotPath}`);
          }

          const now = new Date();
          for (const p of pairs) {
            await tx.issuedCertificate.update({
              where: { id: p.id },
              data: { supersededAt: now, supersededById: p.supersededById },
            });
          }
          const removed = await tx.ceCertificate.deleteMany({ where: { issuedCertificateId: { in: hiddenIds } } });

          const totalAfter = decremented(companyBefore.totalCertsIssued, hiddenTotal);
          await tx.company.update({ where: { id: company.id }, data: { totalCertsIssued: totalAfter } });
          const courseCounters = [];
          for (const c of coursesBefore) {
            const after = decremented(c.certsIssuedCount, perCourse.get(c.id) ?? 0);
            await tx.accreditedCourse.update({ where: { id: c.id }, data: { certsIssuedCount: after } });
            courseCounters.push({ courseId: c.id, courseIdNumber: c.courseIdNumber, before: c.certsIssuedCount, after });
          }
          const eventCounters = [];
          for (const e of eventsBefore) {
            const after = decremented(e.certsIssuedCount, perEvent.get(e.id) ?? 0);
            await tx.event.update({ where: { id: e.id }, data: { certsIssuedCount: after } });
            eventCounters.push({ eventId: e.id, eventIdNumber: e.eventIdNumber, before: e.certsIssuedCount, after });
          }

          await tx.adminAuditLog.create({
            data: {
              actorUserId: admin.id,
              targetUserId: null,
              action: AdminAuditAction.LEGACY_CERTS_SUPERSEDED,
              summary: `Hid ${hiddenTotal} duplicate legacy certificate${hiddenTotal === 1 ? "" : "s"} for "${company.name}" (earliest copy kept)`,
              details: {
                companyId: company.id,
                // companyName is the shared key the audit log links a company by.
                companyName: company.name,
                rowsHidden: hiddenTotal,
                protrackCopiesRemoved: removed.count,
                totalBefore: companyBefore.totalCertsIssued,
                totalAfter,
                courseCounters,
                eventCounters,
                hidden: hiddenRows.map((r) => ({
                  id: r.id,
                  legacyCertNumber: r.legacyCertNumber,
                  supersededById: pairs.find((p) => p.id === r.id)?.supersededById ?? null,
                })),
              },
            },
          });

          console.log(
            `\n${rehearse ? "Rehearsed" : "Applied"}: ${hiddenTotal} hidden, ${removed.count} ProTrack cop${removed.count === 1 ? "y" : "ies"} removed, ` +
              `total_certs_issued ${companyBefore.totalCertsIssued} -> ${totalAfter}, cert_balance unchanged at ${companyBefore.certBalance}.`,
          );
          for (const c of courseCounters) console.log(`  ${c.courseIdNumber}: certs_issued_count ${c.before} -> ${c.after}`);
          for (const e of eventCounters) console.log(`  ${e.eventIdNumber}: certs_issued_count ${e.before} -> ${e.after}`);

          if (rehearse) throw new RehearsalRollback();
        },
        { timeout: 120_000, maxWait: 15_000 },
      );
    } catch (err) {
      if (err instanceof RehearsalRollback) {
        console.log("\nRehearsal rolled back. Nothing was written. Re-run with --apply to write.");
        return;
      }
      throw err;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
