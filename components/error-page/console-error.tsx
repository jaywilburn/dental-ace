"use client";

import { CrackedTooth } from "@/components/error-page/cracked-tooth";
import {
  useFocusOnArrival,
  useRetry,
  type ErrorBoundaryProps,
} from "@/components/error-page/recovery";
import { SUPPORT_EMAIL, errorReference, supportMailto } from "@/lib/error-page/reference";
import "@/app/status-pages.css";

/*
  The error inside a console area (admin, reviewer, company, Verify,
  ProTrack), rendered by each area's error.tsx so the sidebar stays. A crash
  in the area's own layout is not caught here; that reaches app/error.tsx.

  Screens with their own error.tsx deeper in the tree (the application
  wizard, a few admin pages) keep it: their copy can say what is safe, which
  this general one cannot.

  The "Back to" link is a plain <a> on purpose. Next clears an error boundary
  only when the path changes, so a <Link> to the area's first page would do
  nothing when that page is the one that crashed.
*/
export function ConsoleError({
  backHref,
  backLabel,
  ...props
}: ErrorBoundaryProps & {
  backHref: string;
  /** Button text, e.g. "Back to the dashboard". */
  backLabel: string;
}) {
  const reference = errorReference(props.error?.digest);
  const { pending, retry } = useRetry(props);
  const headingRef = useFocusOnArrival<HTMLHeadingElement>();

  return (
    <section className="panel nf nf-console nf-error" aria-labelledby="nf-console-error-title">
      <CrackedTooth />

      <p className="nf-line">We hit a nerve.</p>

      <div className="nf-explain" role="alert">
        <h1 id="nf-console-error-title" ref={headingRef} tabIndex={-1}>
          Something went wrong.
        </h1>{" "}
        <p>It was on our side, not anything you did.</p>
      </div>

      <div className="nf-actions">
        <button type="button" className="btn btn-primary" onClick={retry} aria-disabled={pending}>
          {pending ? "Trying again..." : "Try again"}
        </button>
        <a href={backHref} className="btn">
          {backLabel}
        </a>
      </div>

      <p className="nf-ref">
        {reference ? (
          <>
            Reference code <code>{reference}</code>.{" "}
          </>
        ) : null}
        If it keeps happening, email <a href={supportMailto(reference)}>{SUPPORT_EMAIL}</a>
        {reference ? " and include the code." : "."}
      </p>
    </section>
  );
}
