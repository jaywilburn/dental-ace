"use client";

import { ConsoleError } from "@/components/error-page/console-error";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";

export default function CompanyError(props: ErrorBoundaryProps) {
  return <ConsoleError {...props} backHref="/company" backLabel="Back to the dashboard" />;
}
