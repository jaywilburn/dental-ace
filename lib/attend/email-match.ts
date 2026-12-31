/*
  Finds an attendee's rows by email, whatever case the address was stored in
  (legacy imports kept theirs). Prisma sends a case-insensitive equals as ILIKE
  without escaping it, so an unescaped _ matches any character: jane_doe@ would
  also find janexdoe@, and one student could be refused, or shown, another's
  certificate. For where clauses only; never store or send to the result.
*/
export function emailIs(email: string) {
  return { equals: email.toLowerCase().replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}
