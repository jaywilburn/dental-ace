import { ConsoleNotFound } from "@/components/not-found/console-not-found";

export default function ReviewerNotFound() {
  return <ConsoleNotFound backHref="/reviewer" backLabel="Back to the review queue" />;
}
