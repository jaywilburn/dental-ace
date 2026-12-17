import Link from "next/link";
import "@/app/entry.css";

/*
  The DentalACE One wordmark from the approved sign-in design: serif "Dental",
  bold gold "ACE", serif "One", on navy. Used on the pages outside the console
  (sign-in, sign-up, password pages, the /home hub). The console keeps
  components/brand-mark.tsx.
*/
export function EntryWordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="entry-wordmark" aria-label="DentalACE One">
      <span className="entry-wordmark-serif" aria-hidden="true">
        Dental
      </span>
      <span className="entry-wordmark-ace" aria-hidden="true">
        ACE
      </span>
      <span className="entry-wordmark-serif" aria-hidden="true">
        One
      </span>
    </Link>
  );
}
