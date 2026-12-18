"use client";

import { ConsoleError } from "@/components/error-page/console-error";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";

export default function ProtrackError(props: ErrorBoundaryProps) {
  return <ConsoleError {...props} backHref="/protrack" backLabel="Back to the CE dashboard" />;
}
