export default function Loading() {
  return (
    <div>
      <div className="h-7 w-56 animate-pulse rounded bg-surface" />
      <div className="mt-2 h-4 w-96 max-w-full animate-pulse rounded bg-surface" />
      <div className="mt-6 h-64 w-full animate-pulse rounded-lg border border-border bg-white" />
    </div>
  );
}
