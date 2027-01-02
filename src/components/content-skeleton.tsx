/** Placeholders for what sits below a section's tabs while a tab loads. */
export function ListSkeleton() {
  return (
    <div className="flex flex-col gap-3" role="status" aria-busy="true">
      <div className="h-9 w-full max-w-md animate-pulse rounded-lg bg-muted" />
      <div className="h-6 w-48 animate-pulse rounded bg-muted" />
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-lg bg-muted/70" />
      ))}
    </div>
  );
}

export function BlocksSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true">
      <div className="h-40 animate-pulse rounded-xl bg-muted" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-48 animate-pulse rounded-xl bg-muted" />
        <div className="h-48 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}
