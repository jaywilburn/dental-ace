"use client";

import { SiteLogo } from "@/components/site-logo";
import { CrackedTooth } from "@/components/error-page/cracked-tooth";
import {
  useFocusOnArrival,
  useRetry,
  type ErrorBoundaryProps,
} from "@/components/error-page/recovery";
import { SUPPORT_EMAIL, errorReference, supportMailto } from "@/lib/error-page/reference";
import "@/app/status-pages.css";

/*
  The full-page error (app/error.tsx and app/global-error.tsx): a crash on a
  public page, a sign-in page, the hub or the event attendee page. Same navy
  stage as the 404 so the two read as siblings.

  One fixed line, no rotation and nothing to play with (Jay, 2026-12-18): an
  error is our fault and can land mid-task, on a student claiming a
  certificate or a provider who has just paid. The copy takes the blame and
  promises nothing about saved work, because this page cannot know.

  The ways out are plain <a> links on purpose. Next clears an error boundary
  only when the path changes, so a <Link> to the page that crashed (the
  homepage button on a crashed homepage) would do nothing. A full page load
  always starts clean.
*/
export function ErrorPage(props: ErrorBoundaryProps) {
  const reference = errorReference(props.error?.digest);
  const { pending, retry } = useRetry(props);
  const headingRef = useFocusOnArrival<HTMLHeadingElement>();

  return (
    <div className="nf nf-page nf-error">
      <header className="nf-header">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full load, see above */}
        <a href="/" className="nf-logo-link">
          <SiteLogo />
        </a>
      </header>

      <main className="nf-main">
        <CrackedTooth />

        <p className="nf-line">We hit a nerve.</p>

        <div className="nf-explain" role="alert">
          <h1 ref={headingRef} tabIndex={-1}>
            Something went wrong.
          </h1>{" "}
          <p>It was on our side, not anything you did.</p>
        </div>

        <div className="nf-actions">
          <button
            type="button"
            className="nf-btn nf-btn-gold"
            onClick={retry}
            aria-disabled={pending}
          >
            {pending ? "Trying again..." : "Try again"}
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full load, see above */}
          <a href="/" className="nf-btn nf-btn-line">
            Go to the homepage
          </a>
        </div>

        <nav className="nf-links" aria-label="Other places to go">
          <a href="/home">My dashboard</a>
          <a href="/verify">Verify a certificate</a>
          <a href={supportMailto(reference)}>{SUPPORT_EMAIL}</a>
        </nav>

        {reference ? (
          <p className="nf-ref">
            Reference code <code>{reference}</code>. Include it if you email us.
          </p>
        ) : null}
      </main>
    </div>
  );
}
