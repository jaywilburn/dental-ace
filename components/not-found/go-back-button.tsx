"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const cannotGoBackOnServer = () => false;

/* The Navigation API answers exactly where it exists. history.length is the
   fallback: it also counts forward entries and a new-tab page, so it can say
   yes when Back would leave the site, which is still a working button. */
function canGoBack(): boolean {
  const nav = (window as Window & { navigation?: { canGoBack: boolean } }).navigation;
  return nav ? nav.canGoBack : window.history.length > 1;
}

/*
  "Go back" for the 404 pages. Rendered only when the tab has somewhere to go
  back to: a link opened in a new tab has no history, and a button that does
  nothing is worse than no button. Hidden without JavaScript for the same
  reason.
*/
export function GoBackButton({ className }: { className?: string }) {
  const show = useSyncExternalStore(subscribe, canGoBack, cannotGoBackOnServer);
  if (!show) return null;

  return (
    <button type="button" className={className} onClick={() => window.history.back()}>
      Go back
    </button>
  );
}
