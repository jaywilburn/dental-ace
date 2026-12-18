"use client";

import { ConsoleError } from "@/components/error-page/console-error";
import type { ErrorBoundaryProps } from "@/components/error-page/recovery";

export default function AdminError(props: ErrorBoundaryProps) {
  return <ConsoleError {...props} backHref="/admin" backLabel="Back to the dashboard" />;
}
