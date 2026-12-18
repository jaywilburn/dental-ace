"use client";

import { ErrorPage } from "@/components/error-page/error-page";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";
import "./globals.css";

/*
  The last resort: a crash in the root layout itself. Next swaps this in for
  the whole document, so it supplies its own <html> and <body>. The root
  layout's web fonts are gone with it; the page falls back to Georgia and the
  system sans, which every font stack here already names.
*/
export default function GlobalError(props: ErrorBoundaryProps) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <title>Something went wrong · DentalACE One</title>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
