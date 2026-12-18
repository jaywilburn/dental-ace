import type { Metadata } from "next";
import { NotFoundPage } from "@/components/not-found/not-found-page";

export const metadata: Metadata = { title: "Page not found" };

/*
  Every unmatched URL on the site, plus notFound() from any page outside the
  console areas (those have their own not-found.tsx, which keeps the sidebar).
*/
export default function NotFound() {
  return <NotFoundPage />;
}
