"use client";

export default function CertificatesError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page-wide">
      <section className="panel" role="alert">
        <p className="empty-state" style={{ paddingTop: 0 }}>
          <strong>Something went wrong.</strong> We could not load certificates. Please try again.
        </p>
        <button type="button" onClick={reset} className="btn btn-primary">
          Retry
        </button>
      </section>
    </div>
  );
}
