import "server-only";

/*
  The only way the provider certificate API logs an error: a fixed label, the
  error's name, Prisma's error code, and where in our code it came from. Never
  the message, another property or the body, because they can quote request data
  (Prisma's messages do, including secrets and student emails).

  The stack starts with a copy of the message, which can hold a line that looks
  like a stack frame. So the message is cut off first, and a stack that does not
  start with it is not read at all.
*/

/** The lines of the stack below the message, or none if they cannot be told apart. */
function stackFrames({ message, stack }: Error): string[] {
  if (typeof message !== "string" || typeof stack !== "string") return [];
  const headerEnd = message ? `: ${message}\n` : "\n";
  const at = stack.indexOf(headerEnd);
  // Only the error's name may come before the message.
  if (at < 0 || !/^[\w$. [\]]*$/.test(stack.slice(0, at))) return [];
  return stack.slice(at + headerEnd.length).split("\n");
}

/**
 * The first frame in this project's own files, as "submit (lib/api/submit.ts:10:3)".
 * In a production build that is a place in .next/server, which its source map
 * turns back into a file and line. The build is minified, so the column matters.
 */
function ourFrame(err: Error): string | null {
  const root = `${process.cwd()}/`;
  for (const line of stackFrames(err)) {
    const frame = /^ +at (?:(?:async )?([\w$.<>#[\] ]+) \()?(?:async )?(?:file:\/\/)?(\/.+:\d+:\d+)\)?$/.exec(line);
    if (!frame) continue;
    const [, fn, place] = frame;
    if (!place!.startsWith(root) || place!.includes("/node_modules/")) continue;
    const file = place!.slice(root.length);
    return fn ? `${fn} (${file})` : file;
  }
  return null;
}

export function logFailure(label: string, err: unknown): void {
  if (!(err instanceof Error)) {
    console.error(label, typeof err);
    return;
  }
  const { code } = err as { code?: unknown };
  const prismaCode = typeof code === "string" && /^P\d{4}$/.test(code) ? ` ${code}` : "";
  const frame = ourFrame(err);
  console.error(label, `${err.name}${prismaCode}${frame ? ` at ${frame}` : ""}`);
}
