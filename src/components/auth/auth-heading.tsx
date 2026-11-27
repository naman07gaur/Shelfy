export function AuthHeading({ title, body }: { title: React.ReactNode; body?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="type-h1 text-balance">{title}</h1>
      {body && <p className="mt-3 text-ink-2">{body}</p>}
    </div>
  );
}
