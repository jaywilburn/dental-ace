import Link from "next/link";
import { cn } from "@/lib/utils";

/*
  THE DentalACE One logo: bold serif "DentalACE One" with a gold "ACE", and
  the boxed "AADB Program" badge. This is the homepage logo, and Jay decided
  (2026-12-17) it is the one to use everywhere: the landing nav and footer,
  the sign-in / sign-up / password pages and the /home hub all render this
  component, so it cannot drift. White-on-navy only, which is where it lives.

  size: "md" (nav, 20px) or "lg" (footer, 22px). badge: the "AADB Program"
  box, hidden under 640px exactly as on the homepage nav.
*/
export function SiteLogo({
  href,
  size = "md",
  badge = true,
  className,
}: {
  /** Wrap the wordmark in a link (e.g. "/home"). Omit for plain text. */
  href?: string;
  size?: "md" | "lg";
  badge?: boolean;
  className?: string;
}) {
  const wordmark = (
    <span
      className={cn(
        "font-serif font-bold text-white",
        size === "lg" ? "text-[22px]" : "text-xl",
      )}
    >
      Dental<span className="text-ace-light">ACE</span> One
    </span>
  );

  return (
    <div className={cn("flex items-center gap-3", className)}>
      {href ? (
        <Link
          href={href}
          className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ace-light focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
        >
          {wordmark}
        </Link>
      ) : (
        wordmark
      )}
      {badge ? (
        <span className="hidden rounded border border-white/[0.15] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[2px] text-white/45 sm:inline-block">
          AADB Program
        </span>
      ) : null}
    </div>
  );
}
