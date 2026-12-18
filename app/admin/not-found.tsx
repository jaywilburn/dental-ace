import { ConsoleNotFound } from "@/components/not-found/console-not-found";

export default function AdminNotFound() {
  return <ConsoleNotFound backHref="/admin" backLabel="Back to the dashboard" />;
}
