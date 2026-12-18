"use client";

import { useSyncExternalStore } from "react";
import { ONE_LINERS, oneLinerAt, randomOneLinerIndex } from "@/lib/not-found/one-liners";

/*
  The "4, missing tooth, 4" figure and the rotating one-liner under it.

  The line is chosen in the browser, never on the server: Next builds the
  page for unmatched URLs once, so a server-side pick would freeze one joke
  into every visit until the next deploy. The server (and the first client
  render) therefore show no line, and the real one fades in after hydration.
  The "Page not found" heading and the links around this component are plain
  server markup and do not depend on it.

  The current line lives in a tiny module-level store so the figure and the
  line stay in step without an effect.
*/
let current: number | null = null;
let clicked = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    // Forget the pick once no 404 is on screen, so the next one (often a
    // soft navigation in the same tab) gets a fresh line. Deferred because
    // StrictMode unsubscribes and resubscribes within the same tick.
    if (listeners.size === 0) {
      queueMicrotask(() => {
        if (listeners.size === 0) {
          current = null;
          clicked = false;
        }
      });
    }
  };
}

function getIndex(): number {
  if (current === null) current = randomOneLinerIndex();
  return current;
}

function getServerIndex(): null {
  return null;
}

function getClicked(): boolean {
  return clicked;
}

function getServerClicked(): boolean {
  return false;
}

function showNext() {
  current = (getIndex() + 1) % ONE_LINERS.length;
  clicked = true;
  listeners.forEach((listener) => listener());
}

/* One tooth outline, drawn twice: dotted as the empty socket, solid as the
   tooth that left. */
const TOOTH_PATH =
  "M50 20 C42 9 20 8 15 30 C12 45 18 58 22 73 C25 87 26 107 34 110 C42 112 42 88 50 88 C58 88 58 112 66 110 C74 107 75 87 78 73 C82 58 88 45 85 30 C80 8 58 9 50 20 Z";

export function NotFoundHero() {
  const index = useSyncExternalStore(subscribe, getIndex, getServerIndex);
  const hasClicked = useSyncExternalStore(subscribe, getClicked, getServerClicked);
  const line = index === null ? null : oneLinerAt(index);

  return (
    <>
      <div className="nf-fig">
        <span className="nf-sr">Error 404</span>
        <span aria-hidden="true">4</span>
        <span className="nf-zero">
          <svg className="nf-socket" viewBox="0 0 100 120" aria-hidden="true" focusable="false">
            <path d={TOOTH_PATH} />
          </svg>
          {/* Disabled until it can do something: before hydration, and with
              JavaScript off, it is neither focusable nor announced. */}
          <button
            type="button"
            className="nf-tooth"
            onClick={showNext}
            disabled={line === null}
            aria-hidden={line === null ? true : undefined}
            aria-label="Show another one-liner"
          >
            <svg viewBox="0 0 100 120" aria-hidden="true" focusable="false">
              <path d={TOOTH_PATH} />
            </svg>
          </button>
        </span>
        <span aria-hidden="true">4</span>
      </div>
      <p className="nf-line">
        {line ? (
          <span key={line} className="nf-line-text">
            {line}
          </span>
        ) : null}
      </p>
      {/* Announces a line only when the visitor asked for a new one. The line
          that arrives on load is read in place, once, like any other text. */}
      <span className="nf-sr" role="status">
        {hasClicked ? line : ""}
      </span>
    </>
  );
}
