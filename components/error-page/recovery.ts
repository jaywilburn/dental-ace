import { useEffect, useRef, useTransition } from "react";

/*
  What Next hands an error.tsx (and global-error.tsx), and the two behaviours
  both error components share.
*/
export type ErrorBoundaryProps = {
  error: Error & { digest?: string };
  reset?: () => void;
  unstable_retry?: () => void;
};

/*
  "Try again". `unstable_retry` re-fetches the segment's data; `reset` only
  re-renders and is the fallback if a future Next renames the former.

  Next runs the retry inside a transition and leaves the error on screen until
  the new data arrives, so without `pending` the button looks dead for the
  whole wait, and identical before and after when the retry fails again.
*/
export function useRetry({ unstable_retry, reset }: ErrorBoundaryProps) {
  const [pending, startTransition] = useTransition();
  const retry = () => {
    if (pending) return;
    startTransition(() => {
      (unstable_retry ?? reset)?.();
    });
  };
  return { pending, retry };
}

/*
  Moves keyboard focus to the heading when the error replaces the page.
  Otherwise focus falls back to <body>, and in a console area a keyboard user
  tabs through the whole sidebar before reaching "Try again".
*/
export function useFocusOnArrival<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
