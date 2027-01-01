"use client";

import { useState } from "react";

/*
  A code sample with a Copy button. `text` is what gets copied; children are the
  same text, coloured. It scrolls by keyboard too, because samples are wider than
  a phone.
*/
export function CodeBlock({ label, text, children }: { label: string; text: string; children: React.ReactNode }) {
  const [result, setResult] = useState<"Copied" | "Could not copy" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch {
      setResult("Could not copy");
    }
    setTimeout(() => setResult(null), 2500);
  }

  return (
    <figure className="min-w-0 overflow-hidden rounded-xl bg-navy">
      <figcaption className="flex items-center justify-between gap-3 border-b border-white/10 py-1.5 pl-4 pr-2 text-[13px] text-white/75">
        {label}
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy: ${label}`}
          className="shrink-0 rounded-md px-2.5 py-1.5 font-medium text-ace-light hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ace-light"
        >
          <span aria-live="polite">{result ?? "Copy"}</span>
        </button>
      </figcaption>
      <pre
        tabIndex={0}
        role="region"
        aria-label={label}
        className="max-h-[440px] overflow-auto p-4 font-mono [font-variant-ligatures:none] text-[12.5px] leading-relaxed text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ace-light"
      >
        <code>{children}</code>
      </pre>
    </figure>
  );
}
