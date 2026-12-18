/*
  The jokes on the 404 pages (app/not-found.tsx and each console area's
  not-found.tsx). One is picked at random each time a 404 opens; clicking the
  tooth shows the next.

  Adding a line: follow the brand copy rules (no em dashes, no emojis) and
  never write one that could be read as a fact about a real course,
  certificate or licensee ("not accredited", "earned 0 CE hours"), because
  people land here from broken course links and board staff land here from a
  licensee lookup. one-liners.test.ts enforces both.
*/
export const ONE_LINERS = [
  "This page has been extracted.",
  "You found the gap in our smile.",
  "We looked everywhere. Even behind the molars.",
  "The tooth fairy took this page. She left these links.",
  "Open wide. Nope, nothing here.",
  "Nothing here. Not even on the X-ray.",
  "This page skipped its six-month checkup.",
  "This link has a cavity.",
] as const;

/** The line at `index`, wrapping in both directions. */
export function oneLinerAt(index: number): string {
  const n = ONE_LINERS.length;
  return ONE_LINERS[((index % n) + n) % n];
}

/** A random starting index. `random` is injectable for tests. */
export function randomOneLinerIndex(random: () => number = Math.random): number {
  return Math.floor(random() * ONE_LINERS.length);
}
