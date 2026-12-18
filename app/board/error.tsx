"use client";

import { ConsoleError } from "@/components/error-page/console-error";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";

export default function BoardError(props: ErrorBoundaryProps) {
  return <ConsoleError {...props} backHref="/board" backLabel="Back to the overview" />;
}
