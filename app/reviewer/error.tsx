"use client";

import { ConsoleError } from "@/components/error-page/console-error";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";

export default function ReviewerError(props: ErrorBoundaryProps) {
  return <ConsoleError {...props} backHref="/reviewer" backLabel="Back to the review queue" />;
}
