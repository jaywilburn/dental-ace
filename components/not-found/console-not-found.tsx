import Link from "next/link";
import { NotFoundHero } from "@/components/not-found/not-found-hero";
import { GoBackButton } from "@/components/not-found/go-back-button";
import "@/app/status-pages.css";

/*
  The 404 inside a console area (admin, reviewer, company, Verify, ProTrack):
  a page there called notFound() because the company, user, application,
  event, audit batch or licensee in the URL does not exist. Rendered by each
  area's not-found.tsx, so it sits inside that area's layout and the sidebar
  stays.

  A not-found file is never told which URL failed, so the way back is the
  area's own first page (`backHref`), named as it is in the sidebar.
*/
export function ConsoleNotFound({
  backHref,
  backLabel,
}: {
  backHref: string;
  /** Button text, e.g. "Back to the dashboard". */
  backLabel: string;
}) {
  return (
    <section className="panel nf nf-console" aria-labelledby="nf-console-title">
      <NotFoundHero />

      <div className="nf-explain">
        <h1 id="nf-console-title">Not found.</h1>{" "}
        <p>This record may have been removed, or the link may be out of date.</p>
      </div>

      <div className="nf-actions">
        <Link href={backHref} className="btn btn-primary">
          {backLabel}
        </Link>
        <GoBackButton className="btn" />
      </div>
    </section>
  );
}
