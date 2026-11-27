import { cn } from "@/lib/cn";

type Spine = {
  title: string;
  w: number;
  h: number;
  tone: string;
  dark?: boolean;
  hideSm?: boolean;
};

const LEFT: Spine[] = [
  { title: "Deep Work", w: 34, h: 210, tone: "bg-cover-sage" },
  { title: "Norwegian Wood", w: 44, h: 250, tone: "bg-cover-ink" },
  { title: "Sapiens", w: 30, h: 190, tone: "bg-cover-bone", dark: true, hideSm: true },
  { title: "The Alchemist", w: 38, h: 232, tone: "bg-cover-oxblood" },
  { title: "Ikigai", w: 28, h: 176, tone: "bg-cover-ochre", dark: true },
];
const RIGHT: Spine[] = [
  { title: "Educated", w: 32, h: 200, tone: "bg-cover-slate", hideSm: true },
  { title: "Circe", w: 36, h: 222, tone: "bg-cover-rose", dark: true },
  { title: "Siddhartha", w: 26, h: 168, tone: "bg-cover-moss", hideSm: true },
];

/** Hero illustration: a shelf of spines, one leaning, plus an "exchanged" ticket. Pure CSS. */
export function ShelfScene({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative pt-10 max-sm:pt-0", className)}>
      <div className="absolute top-0 right-0 w-62 rounded-card border border-line bg-card px-4 py-3.5 text-[0.8125rem] text-ink-2 shadow-lift max-sm:relative max-sm:mb-5 max-sm:w-auto">
        Just exchanged
        <b className="mt-0.5 mb-1.5 block font-serif text-[1.0625rem] font-normal text-ink">
          The Psychology of Money
        </b>
        <span className="flex items-center gap-2 text-ink">
          Koramangala
          <span className="h-px flex-1 bg-[repeating-linear-gradient(90deg,var(--color-ink-3)_0_3px,transparent_3px_6px)]" />
          Indiranagar
        </span>
      </div>

      <div className="relative flex h-[300px] items-end gap-[5px] border-b-[10px] border-shelf px-3 max-sm:h-[240px]">
        {LEFT.map((s) => (
          <SpineEl key={s.title} s={s} />
        ))}
        <div className="ml-6.5 flex h-[220px] w-10 shrink-0 origin-bottom-right -rotate-[8deg] items-center justify-center rounded-t-[2px] bg-cover-clay py-3 font-serif text-sm text-ink shadow-[inset_-3px_0_0_rgb(0_0_0/0.08)]">
          <span className="rotate-180 [writing-mode:vertical-rl]">Atomic Habits</span>
        </div>
        <div className="flex-1" />
        {RIGHT.map((s) => (
          <SpineEl key={s.title} s={s} />
        ))}
        <span className="absolute -right-2 -bottom-4 -left-2 h-1.5 rounded-b-[3px] bg-shelf-deep" />
      </div>
    </div>
  );
}

function SpineEl({ s }: { s: Spine }) {
  return (
    <div
      style={{ width: s.w, height: s.h }}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-t-[2px] py-3 font-serif text-sm whitespace-nowrap",
        "shadow-[inset_-3px_0_0_rgb(0_0_0/0.08),inset_2px_0_0_rgb(255_255_255/0.08)] transition-transform duration-300 ease-page motion-safe:hover:-translate-y-2.5",
        s.tone,
        s.dark ? "text-ink" : "text-white",
        s.hideSm && "max-sm:hidden",
      )}
    >
      <span className="rotate-180 [writing-mode:vertical-rl]">{s.title}</span>
    </div>
  );
}
