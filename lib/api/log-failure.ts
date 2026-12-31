import "server-only";

/*
  The only way the provider certificate API logs an error: a fixed label and the
  error's name. A message can quote request data (Prisma's do, including secrets
  and student emails), and so can a stack or the body.
*/
export function logFailure(label: string, err: unknown): void {
  console.error(label, err instanceof Error ? err.name : typeof err);
}
