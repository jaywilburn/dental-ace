const bar = { borderRadius: 6, backgroundColor: "var(--border-subtle)" } as const;

export default function Loading() {
  return (
    <div className="page-wide">
      <p className="sr-only" role="status">
        Loading locked-out attendees
      </p>
      <header className="page-header" aria-hidden="true">
        <div style={{ minWidth: 0 }}>
          <div className="animate-pulse" style={{ ...bar, height: 28, width: 240 }} />
          <div className="animate-pulse" style={{ ...bar, marginTop: 8, height: 14, width: 420, maxWidth: "100%" }} />
        </div>
      </header>
      <section className="panel animate-pulse" style={{ height: 256 }} aria-hidden="true" />
    </div>
  );
}
