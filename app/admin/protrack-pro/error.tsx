"use client";

export default function ProtrackProError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded-lg border border-border bg-white px-4 py-10 text-center">
      <p className="text-[13px] font-semibold text-navy">Something went wrong</p>
      <p className="mt-1 text-[12px] text-text-muted">We could not load ProTrack Pro subscribers. Please try again.</p>
      <button
        onClick={reset}
        className="mt-4 rounded-md bg-navy px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90"
      >
        Retry
      </button>
    </div>
  );
}
