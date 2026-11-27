import { Wordmark } from "@/components/brand/wordmark";
import { BookCover } from "@/components/book/book-cover";

/** Split layout: editorial panel (desktop) + focused form column. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(480px,42%)]">
      <aside className="relative hidden overflow-hidden bg-paper-2 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Wordmark />
        <div aria-hidden className="flex items-end justify-center gap-5 py-10">
          <BookCover
            title="Norwegian Wood"
            author="Haruki Murakami"
            seed="sample-norwegian-wood"
            className="w-32 -rotate-3"
          />
          <BookCover
            title="The God of Small Things"
            author="Arundhati Roy"
            seed="sample-god-of-small-things"
            className="w-40"
          />
          <BookCover
            title="Deep Work"
            author="Cal Newport"
            seed="sample-deep-work"
            className="w-32 rotate-2"
          />
        </div>
        <blockquote className="max-w-md">
          <p className="font-serif text-3xl leading-tight text-balance">
            “One reader’s old favourite is another reader’s next obsession.”
          </p>
          <footer className="mt-4 type-kicker">The Shelfy idea</footer>
        </blockquote>
      </aside>

      <main id="main" className="flex flex-col px-4 pt-6 pb-12 sm:px-8">
        <div className="lg:hidden">
          <Wordmark />
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center pt-10">
          {children}
        </div>
      </main>
    </div>
  );
}
