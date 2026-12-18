"use client";

import { ErrorPage } from "@/components/error-page/error-page";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";

/*
  Any crash outside the console areas (those have their own error.tsx, which
  keeps the sidebar) and any crash in a console area's own layout.
*/
export default function RootError(props: ErrorBoundaryProps) {
  return <ErrorPage {...props} />;
}
