import { Skeleton } from "@/components/ui/skeleton";

export function FlowSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-2xl space-y-6">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-1 w-full" />
      <Skeleton className="h-12 w-3/4" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton className="aspect-[3/4]" />
        <Skeleton className="aspect-[3/4]" />
      </div>
    </div>
  );
}
