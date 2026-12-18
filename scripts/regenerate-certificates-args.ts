/*
  Argument parsing for scripts/regenerate-certificates.ts. Pure, unit-tested.
  An unknown flag is an error, so a typo like --aply cannot quietly fall back
  to a dry run that looks like it did something.
*/

export type CertRef = { kind: "id"; value: string } | { kind: "legacy"; value: string };

export type RegenerateArgs = {
  refs: CertRef[];
  reason: string;
  mode: "dry" | "test" | "apply";
  testTo?: string;
  /** Also regenerate (and re-send) certificates that already have a PDF. */
  includeExisting: boolean;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_RE = /^LEGACY-[A-Z0-9]+-\d+$/i;

export function parseRegenerateArgs(
  argv: string[],
): { ok: true; args: RegenerateArgs } | { ok: false; error: string } {
  let certs: string | undefined;
  let reason: string | undefined;
  let testTo: string | undefined;
  let apply = false;
  let includeExisting = false;

  for (const arg of argv) {
    const [flag, ...rest] = arg.split("=");
    const value = rest.join("=");
    if (flag === "--certs") certs = value;
    else if (flag === "--reason") reason = value.trim();
    else if (flag === "--test-to") testTo = value.trim();
    else if (arg === "--apply") apply = true;
    else if (arg === "--include-existing") includeExisting = true;
    else return { ok: false, error: `Unknown argument: ${arg}` };
  }

  const raw = (certs ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (raw.length === 0) return { ok: false, error: "Pass --certs=<id or legacy number>,..." };
  if (!reason) return { ok: false, error: 'Pass --reason="..." for the audit log.' };
  if (apply && testTo) return { ok: false, error: "Use --test-to or --apply, not both." };

  const refs: CertRef[] = [];
  for (const r of raw) {
    if (UUID_RE.test(r)) refs.push({ kind: "id", value: r.toLowerCase() });
    else if (LEGACY_RE.test(r)) refs.push({ kind: "legacy", value: r.toUpperCase() });
    else return { ok: false, error: `"${r}" is not a certificate id or legacy number.` };
  }

  return {
    ok: true,
    args: {
      refs,
      reason,
      mode: apply ? "apply" : testTo ? "test" : "dry",
      ...(testTo ? { testTo } : {}),
      includeExisting,
    },
  };
}
