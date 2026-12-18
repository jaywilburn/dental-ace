import Link from "next/link";
import { SiteLogo } from "@/components/site-logo";
import { NotFoundHero } from "@/components/not-found/not-found-hero";
import { GoBackButton } from "@/components/not-found/go-back-button";
import "@/app/status-pages.css";

/*
  The full-page 404 (app/not-found.tsx): a mistyped or dead URL anywhere on
  the site, signed in or not. Navy stage, the homepage logo, the missing-tooth
  figure with a rotating one-liner, then the plain facts and the ways out.

  The links are the same for everyone on purpose (Jay, 2026-12-18): no session
  or database read, so junk URLs from bots cost nothing. "My dashboard" goes
  to /home, which sends a signed-out visitor to /login by itself.
*/
export function NotFoundPage() {
  return (
    <div className="nf nf-page">
      <header className="nf-header">
        <SiteLogo href="/" />
      </header>

      <main className="nf-main">
        <NotFoundHero />

        <div className="nf-explain">
          <h1>Page not found.</h1>{" "}
          <p>The address may be mistyped, or the page may have moved.</p>
        </div>

        <div className="nf-actions">
          <Link href="/" className="nf-btn nf-btn-gold">
            Go to the homepage
          </Link>
          <GoBackButton className="nf-btn nf-btn-line" />
        </div>

        <nav className="nf-links" aria-label="Other places to go">
          <Link href="/home">My dashboard</Link>
          <Link href="/verify">Verify a certificate</Link>
          <Link href="/pricing">Pricing</Link>
          <a href="mailto:info@dentalace.org">info@dentalace.org</a>
        </nav>
      </main>
    </div>
  );
}
