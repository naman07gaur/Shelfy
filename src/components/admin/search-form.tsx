/** Plain GET form for admin filters (works without JavaScript). */
export function SearchForm({
  action,
  q,
  placeholder,
  children,
}: {
  action: string;
  q?: string;
  placeholder: string;
  children?: React.ReactNode;
}) {
  return (
    <form action={action} method="get" className="mb-4 flex flex-wrap gap-2">
      <label className="sr-only" htmlFor="q">
        Search
      </label>
      <input
        id="q"
        name="q"
        defaultValue={q}
        placeholder={placeholder}
        className="h-10 min-w-0 flex-1 rounded-full border border-line bg-card px-4 text-sm"
      />
      {children}
      <button className="h-10 rounded-full bg-ink px-4 text-sm font-medium text-paper">
        Search
      </button>
    </form>
  );
}
