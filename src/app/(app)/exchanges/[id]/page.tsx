import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import { Chat } from "@/components/exchange/chat";
import { MeetupCard } from "@/components/exchange/meetup-card";
import { getMessages } from "@/server/services/messaging";
import { myReview } from "@/server/services/reviews";
import { ReviewForm } from "@/components/trust/review-form";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { ExchangeActions } from "@/components/exchange/exchange-actions";
import { MiniBook } from "@/components/exchange/mini-book";
import { StatusPill } from "@/components/exchange/status-pill";
import { Avatar } from "@/components/profile/avatar";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import { getExchangeForParticipant, type ExchangeDetail } from "@/server/services/exchange-queries";
import { formatCredits } from "@/lib/format";

export const metadata: Metadata = { title: "Exchange", robots: { index: false } };

const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long" });

const EVENT_TEXT: Record<string, string> = {
  REQUESTED: "requested the book",
  PROPOSED: "proposed a swap",
  ACCEPTED: "accepted",
  DECLINED: "declined",
  AUTO_DECLINED: "Closed automatically",
  WITHDRAWN: "withdrew the request",
  EXPIRED: "Expired without a reply",
  CANCELLED: "cancelled",
  CONFIRMED: "confirmed the handover",
  COMPLETED: "Exchange completed",
  AUTO_COMPLETED: "Completed automatically",
  DISPUTED: "reported a problem",
  PLAN_PROPOSED: "suggested a handover plan",
  PLAN_AGREED: "agreed to the plan",
};

/** One sentence on where things stand, from this reader's point of view. */
function situation(
  x: ExchangeDetail,
): { tone: "neutral" | "sage" | "clay" | "brick"; text: string } | null {
  const credits = x.creditAmount ? `${formatCredits(x.creditAmount)} credits` : "";
  const mine = x.role === "initiator";
  switch (x.status) {
    case "REQUESTED":
      return mine
        ? {
            tone: "clay",
            text: `${credits} are held for this request. They come back if ${x.other.firstName} declines or doesn’t reply by ${day.format(new Date(x.expiresAt!))}.`,
          }
        : {
            tone: "clay",
            text: `${x.other.firstName} would like this book. ${credits} are already held for you. Reply by ${day.format(new Date(x.expiresAt!))}.`,
          };
    case "PROPOSED":
      return mine
        ? {
            tone: "clay",
            text: `Waiting for ${x.other.firstName} to reply (until ${day.format(new Date(x.expiresAt!))}).`,
          }
        : {
            tone: "clay",
            text: `${x.other.firstName} offers a straight swap. No credits involved.`,
          };
    case "ACCEPTED":
      if (!x.plan)
        return {
          tone: "sage",
          text: "Agree a public place and time below, hand over the book, then both confirm here.",
        };
      return x.plan.proposedByMe
        ? { tone: "sage", text: `Plan sent. Waiting for ${x.other.firstName} to agree to it.` }
        : {
            tone: "clay",
            text: `${x.other.firstName} suggested a plan. Agree to it below, or suggest a change.`,
          };
    case "READY":
      return {
        tone: "sage",
        text: "Plan agreed. After the handover, both of you confirm here.",
      };
    case "AWAITING_CONFIRMATION":
      return x.iConfirmed
        ? {
            tone: "neutral",
            text: `You’ve confirmed. Waiting for ${x.other.firstName}. If they don’t confirm or report a problem, it completes automatically on ${day.format(new Date(x.autoCompleteAt!))}.`,
          }
        : {
            tone: "clay",
            text: `${x.other.firstName} says the handover happened. Confirm once it has, or report a problem, by ${day.format(new Date(x.autoCompleteAt!))}.`,
          };
    case "COMPLETED":
      return {
        tone: "sage",
        text:
          x.type === "CREDIT"
            ? `Done. ${credits} moved from ${mine ? "you" : x.other.firstName} to ${mine ? x.other.firstName : "you"}.`
            : "Done. Enjoy your new book.",
      };
    case "DISPUTED":
      return {
        tone: "brick",
        text: "Under review by Shelfy. Credits and books stay frozen until it’s resolved.",
      };
    case "CANCELLED":
      return {
        tone: "neutral",
        text: x.cancelReason ? `Cancelled: “${x.cancelReason}”` : "Cancelled.",
      };
    default:
      return null;
  }
}

async function Body({ params }: { params: PageProps<"/exchanges/[id]">["params"] }) {
  const { id } = await params;
  const actor = await requireUser(`/exchanges/${id}`);
  const x = await getExchangeForParticipant(id, actor.userId);
  if (!x) notFound();
  const note = situation(x);

  return (
    <div className="space-y-10">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <Kicker className="flex-none">
            {x.type === "DIRECT" ? "Direct swap" : "Credit exchange"}
          </Kicker>
          <span className="font-mono text-xs text-ink-2">{x.publicRef}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="type-h1">{x.gets?.title ?? x.gives?.title}</h1>
          <StatusPill status={x.status} />
        </div>
      </header>

      <section
        aria-label="Books"
        className="grid items-center gap-6 rounded-card border border-line bg-card p-5 sm:grid-cols-[1fr_auto_1fr] sm:p-6"
      >
        {x.gets ? (
          <MiniBook book={x.gets} label="You get" showValue={x.type === "CREDIT"} />
        ) : (
          <CreditsSide amount={x.creditAmount!} label="You get" />
        )}
        <ArrowLeftRight className="mx-auto size-5 text-ink-2 max-sm:rotate-90" aria-hidden />
        {x.gives ? (
          <MiniBook book={x.gives} label="You give" showValue={x.type === "CREDIT"} />
        ) : (
          <CreditsSide amount={x.creditAmount!} label="You give" />
        )}
      </section>

      {note && (
        <Callout tone={note.tone} role="status">
          {note.text}
        </Callout>
      )}

      <ExchangeActions
        id={x.id}
        actions={x.actions}
        type={x.type}
        role={x.role}
        otherName={x.other.firstName}
      />

      <section aria-labelledby="with-title" className="flex items-center gap-4">
        <Avatar
          name={x.other.name}
          seed={x.other.handle ?? x.id}
          src={x.other.avatarUrl}
          size={48}
        />
        <div className="min-w-0">
          <h2 id="with-title" className="font-medium">
            With{" "}
            {x.other.handle ? (
              <Link
                href={`/u/${x.other.handle}` as Route}
                className="underline-offset-4 hover:underline"
              >
                {x.other.name}
              </Link>
            ) : (
              x.other.name
            )}
          </h2>
          {x.other.area && <p className="text-sm text-ink-2">{x.other.area}</p>}
        </div>
      </section>

      {x.chatAvailable && (x.plan || x.planEditable) && (
        <MeetupCard
          exchangeId={x.id}
          plan={x.plan}
          editable={x.planEditable}
          allowsMeetup={x.allowsMeetup}
          allowsShipping={x.allowsShipping}
          defaultMethod={x.method ?? (x.allowsMeetup ? "MEETUP" : "SHIPPING")}
          otherName={x.other.firstName}
        />
      )}
      {x.chatAvailable && !x.plan && x.method === "SHIPPING" && (
        <Callout>
          Shelfy connects readers. Shipping arrangements and associated costs are agreed directly
          between users.
        </Callout>
      )}

      {x.status === "COMPLETED" && (
        <ReviewSection exchangeId={x.id} otherName={x.other.firstName} />
      )}

      {x.chatAvailable && <ChatSection exchangeId={x.id} otherName={x.other.firstName} />}

      {x.note && (
        <section aria-labelledby="note-title">
          <h2 id="note-title" className="type-h3">
            Note
          </h2>
          <p className="mt-2 whitespace-pre-line">{x.note}</p>
        </section>
      )}

      <section aria-labelledby="timeline-title">
        <h2 id="timeline-title" className="type-h3">
          Timeline
        </h2>
        <ol className="mt-4 space-y-4 border-l border-line pl-5">
          {x.timeline.map((e) => {
            const systemEvent = e.who === "Shelfy";
            const text = EVENT_TEXT[e.type] ?? "updated the exchange";
            return (
              <li key={e.id} className="relative">
                <span
                  aria-hidden
                  className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-paper bg-sage"
                />
                <p className="text-[0.9375rem]">
                  {systemEvent ? (
                    text
                  ) : (
                    <>
                      <span className="font-medium">{e.who}</span> {text}
                    </>
                  )}
                </p>
                {e.note && e.type !== "REQUESTED" && (
                  <p className="mt-0.5 text-sm text-ink-2">“{e.note}”</p>
                )}
                <p className="tabular mt-0.5 text-xs text-ink-2">{when.format(new Date(e.at))}</p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

/** After completion: write, edit (48h) or read your review of the other reader. */
async function ReviewSection({ exchangeId, otherName }: { exchangeId: string; otherName: string }) {
  const actor = await requireUser(`/exchanges/${exchangeId}`);
  const mine = await myReview(actor.userId, exchangeId);
  if (!mine || mine.editable)
    return <ReviewForm exchangeId={exchangeId} otherName={otherName} existing={mine} />;
  return (
    <section className="rounded-card border border-line bg-card p-5 sm:p-6">
      <h2 className="type-h3">Your review</h2>
      <p className="mt-2 text-ochre" aria-label={`${mine.rating} out of 5 stars`}>
        {"★".repeat(mine.rating)}
        {"☆".repeat(5 - mine.rating)}
      </p>
      {mine.body && <p className="mt-2 whitespace-pre-line">{mine.body}</p>}
      <p className="mt-3 text-xs text-ink-2">
        {mine.hidden ? "Hidden by Shelfy’s moderators." : "Reviews lock 48 hours after posting."}
      </p>
    </section>
  );
}

/** Loads the conversation for the viewer (and marks it read), then hands it to the live chat. */
async function ChatSection({ exchangeId, otherName }: { exchangeId: string; otherName: string }) {
  const actor = await requireUser(`/exchanges/${exchangeId}`);
  const chat = await getMessages(actor, exchangeId);
  return (
    <Chat
      exchangeId={exchangeId}
      initial={chat.messages}
      initialCursor={chat.cursor}
      initiallyOpen={chat.open}
      otherName={otherName}
    />
  );
}

function CreditsSide({ amount, label }: { amount: number; label: string }) {
  return (
    <div>
      <p className="type-kicker">{label}</p>
      <p className="tabular mt-2 font-serif text-3xl">
        {formatCredits(amount)} <span className="font-sans text-base text-ink-2">credits</span>
      </p>
    </div>
  );
}

export default function ExchangePage(props: PageProps<"/exchanges/[id]">) {
  return (
    <Container className="max-w-3xl py-12 md:py-20">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Body params={props.params} />
      </Suspense>
    </Container>
  );
}
