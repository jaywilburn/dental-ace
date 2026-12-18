/*
  Pure rules for scripts/supersede-duplicate-legacy-certs.ts (unit-tested in
  legacy-duplicate-certs-plan.test.ts). No database access here.

  The legacy system sometimes issued an attendee the same course two or three
  times, and the import kept every copy, each with its own legacy number. A
  DUPLICATE is a passed, not-yet-superseded certificate that shares its
  company, its course (or event) and its attendee email (trimmed, lowercased)
  with another one. Decisions (Jay, 2026-12-08):

    - keep the EARLIEST copy, whatever the gap between them;
    - act only when EVERY copy in the group is a legacy import. A group that
      mixes in a certificate issued by this platform is reported, never
      changed: the platform blocks a second pass itself (lib/attend/lockout.ts),
      so such a group means something else happened and needs a person;
    - same name under a DIFFERENT email is reported, never changed (it may be
      one person with two addresses, or two people).
*/

export type CertRow = {
  id: string;
  attendeeName: string;
  attendeeEmail: string;
  courseId: string | null;
  eventId: string | null;
  legacyCertNumber: string | null;
  issuedAt: Date;
};

export type DuplicateGroup = {
  /** Course or event id the copies share. */
  targetId: string;
  targetKind: "course" | "event";
  email: string;
  keep: CertRow;
  hide: CertRow[];
};

export type MixedGroup = { targetId: string; email: string; rows: CertRow[] };

export type NameOnlyMatch = { targetId: string; name: string; rows: CertRow[] };

export type SupersedePlan = {
  groups: DuplicateGroup[];
  mixed: MixedGroup[];
  nameOnly: NameOnlyMatch[];
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function targetOf(row: CertRow): { id: string; kind: "course" | "event" } {
  if (row.courseId) return { id: row.courseId, kind: "course" };
  if (row.eventId) return { id: row.eventId, kind: "event" };
  throw new Error(`Certificate ${row.id} has neither a course nor an event.`);
}

/** Earliest issue date first; ties broken by legacy number, then id, so the choice is stable. */
export function compareForKeep(a: CertRow, b: CertRow): number {
  const byDate = a.issuedAt.getTime() - b.issuedAt.getTime();
  if (byDate !== 0) return byDate;
  const byLegacy = (a.legacyCertNumber ?? "").localeCompare(b.legacyCertNumber ?? "");
  if (byLegacy !== 0) return byLegacy;
  return a.id.localeCompare(b.id);
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = out.get(k);
    if (list) list.push(item);
    else out.set(k, [item]);
  }
  return out;
}

/**
 * Plan one company. `rows` must already be that company's PASSED certificates
 * that are not superseded; the caller's query enforces both.
 */
export function planSupersede(rows: CertRow[]): SupersedePlan {
  const groups: DuplicateGroup[] = [];
  const mixed: MixedGroup[] = [];
  const keptOrSingle: CertRow[] = [];

  const byTargetEmail = groupBy(rows, (r) => `${targetOf(r).id}|${normalizeEmail(r.attendeeEmail)}`);
  for (const list of byTargetEmail.values()) {
    const sorted = [...list].sort(compareForKeep);
    const target = targetOf(sorted[0]);
    const email = normalizeEmail(sorted[0].attendeeEmail);
    if (sorted.length === 1) {
      keptOrSingle.push(sorted[0]);
      continue;
    }
    if (sorted.some((r) => r.legacyCertNumber === null)) {
      mixed.push({ targetId: target.id, email, rows: sorted });
      keptOrSingle.push(sorted[0]);
      continue;
    }
    const [keep, ...hide] = sorted;
    groups.push({ targetId: target.id, targetKind: target.kind, email, keep, hide });
    keptOrSingle.push(keep);
  }

  // After collapsing each email to one row, the same name on the same target
  // under two or more emails is worth a human look.
  const nameOnly: NameOnlyMatch[] = [];
  const byTargetName = groupBy(keptOrSingle, (r) => `${targetOf(r).id}|${normalizeName(r.attendeeName)}`);
  for (const list of byTargetName.values()) {
    if (list.length < 2) continue;
    nameOnly.push({
      targetId: targetOf(list[0]).id,
      name: list[0].attendeeName.trim(),
      rows: [...list].sort(compareForKeep),
    });
  }

  const order = (a: { targetId: string; email?: string; name?: string }, b: typeof a) =>
    a.targetId.localeCompare(b.targetId) || (a.email ?? a.name ?? "").localeCompare(b.email ?? b.name ?? "");
  groups.sort(order);
  mixed.sort(order);
  nameOnly.sort(order);
  return { groups, mixed, nameOnly };
}

export type CounterMoves = {
  hiddenTotal: number;
  /** Hidden rows per course id (accredited_courses.certs_issued_count). */
  perCourse: Map<string, number>;
  /** Hidden rows per event id (events.certs_issued_count). */
  perEvent: Map<string, number>;
};

export function counterMoves(plan: SupersedePlan): CounterMoves {
  const perCourse = new Map<string, number>();
  const perEvent = new Map<string, number>();
  let hiddenTotal = 0;
  for (const g of plan.groups) {
    const map = g.targetKind === "course" ? perCourse : perEvent;
    map.set(g.targetId, (map.get(g.targetId) ?? 0) + g.hide.length);
    hiddenTotal += g.hide.length;
  }
  return { hiddenTotal, perCourse, perEvent };
}

/** A counter after removing `hidden` rows, floored at zero (same rule as course retire). */
export function decremented(before: number, hidden: number): number {
  return Math.max(0, before - hidden);
}

/** Every hidden row id paired with the id of the copy it duplicates. */
export function hiddenPairs(plan: SupersedePlan): { id: string; supersededById: string }[] {
  return plan.groups.flatMap((g) => g.hide.map((h) => ({ id: h.id, supersededById: g.keep.id })));
}

export type SupersedeMode = "dry-run" | "rehearse" | "apply";
export type SupersedeArgs = { company: string; mode: SupersedeMode };

export function parseSupersedeArgs(argv: string[]): SupersedeArgs {
  let company: string | null = null;
  let rehearse = false;
  let apply = false;
  for (const arg of argv) {
    if (arg === "--rehearse") rehearse = true;
    else if (arg === "--apply") apply = true;
    else if (arg === "--dry-run") continue;
    else if (arg.startsWith("--company=")) company = arg.slice("--company=".length).trim();
    else throw new Error(`Unrecognised argument "${arg}". Use --company=<id or exact name>, then --rehearse or --apply.`);
  }
  if (!company) throw new Error('--company=<id or exact name> is required, for example --company="Airway Circle".');
  if (rehearse && apply) throw new Error("Choose one of --rehearse or --apply, not both.");
  return { company, mode: apply ? "apply" : rehearse ? "rehearse" : "dry-run" };
}
