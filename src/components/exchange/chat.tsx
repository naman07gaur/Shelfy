"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { pollMessagesAction, sendMessageAction } from "@/server/actions/messaging";
import type { ChatMessage } from "@/server/services/messaging";
import { MESSAGE_MAX } from "@/lib/validation/messaging";
import { ReportButton } from "@/components/trust/report-button";

const POLL_MS = 4000;
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/**
 * Exchange chat. Polls for new messages every few seconds while the tab is visible
 * (simple and serverless-friendly; swappable for realtime later).
 */
export function Chat({
  exchangeId,
  initial,
  initialCursor,
  initiallyOpen,
  otherName,
}: {
  exchangeId: string;
  initial: ChatMessage[];
  initialCursor: string | null;
  initiallyOpen: boolean;
  otherName: string;
}) {
  const [messages, setMessages] = useState(initial);
  const [open, setOpen] = useState(initiallyOpen);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cursor = useRef(initialCursor);
  const list = useRef<HTMLOListElement>(null);
  const busy = useRef(false);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await pollMessagesAction(exchangeId, cursor.current);
      if (!r) return;
      cursor.current = r.cursor;
      setOpen(r.open);
      if (r.messages.length)
        setMessages((prev) => [
          ...prev,
          ...r.messages.filter((m) => !prev.some((p) => p.id === m.id)),
        ]);
    } finally {
      busy.current = false;
    }
  }, [exchangeId]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void poll();
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [poll]);

  // Keep the newest message in view.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  function send() {
    const body = draft.trim();
    if (!body) return;
    setError(null);
    startTransition(async () => {
      const r = await sendMessageAction({ exchangeId, body });
      if (!r.ok) return setError(r.error.message);
      setDraft("");
      await poll();
    });
  }

  return (
    <section
      id="chat"
      aria-labelledby="chat-title"
      className="scroll-mt-24 overflow-hidden rounded-card border border-line bg-card"
    >
      <h2 id="chat-title" className="border-b border-line px-4 py-3 font-medium sm:px-5">
        Chat with {otherName}
      </h2>
      <ol
        ref={list}
        aria-live="polite"
        aria-relevant="additions"
        className="max-h-[28rem] min-h-40 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {messages.map((m, i) => {
          const d = dayFmt.format(new Date(m.at));
          const showDay = i === 0 || d !== dayFmt.format(new Date(messages[i - 1]!.at));
          return (
            <li key={m.id}>
              {showDay && <p className="my-2 text-center text-xs text-ink-2">{d}</p>}
              {m.system ? (
                <p className="mx-auto max-w-[34em] rounded-full bg-paper-2 px-3 py-1.5 text-center text-[0.8125rem] text-ink-2">
                  {m.body}
                </p>
              ) : (
                <div className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-3.5 py-2 text-[0.9375rem] leading-relaxed",
                      m.mine
                        ? "rounded-br-md bg-sage text-white"
                        : "rounded-bl-md bg-paper-2 text-ink",
                    )}
                  >
                    <span className="sr-only">{m.mine ? "You" : m.author}: </span>
                    <p className="break-words whitespace-pre-line">{m.body}</p>
                    <p
                      className={cn(
                        "tabular mt-0.5 text-right text-[0.6875rem]",
                        m.mine ? "text-white/80" : "text-ink-2",
                      )}
                    >
                      {time.format(new Date(m.at))}
                    </p>
                  </div>
                  {!m.mine && (
                    <ReportButton
                      type="MESSAGE"
                      targetId={m.id}
                      compact
                      className="ml-2 self-end"
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {open ? (
        <form
          className="border-t border-line p-3 sm:p-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div className="flex items-end gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Message {otherName}
            </label>
            <textarea
              id="chat-input"
              rows={1}
              maxLength={MESSAGE_MAX}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Write a message"
              className="max-h-36 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-base focus:border-sage focus:bg-card focus:outline-none"
            />
            <Button type="submit" size="icon" aria-label="Send" disabled={pending || !draft.trim()}>
              <Send />
            </Button>
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-[0.8125rem] text-brick">
              {error}
            </p>
          ) : (
            <p className="mt-2 text-xs text-ink-2">
              Meet in public. Never share your home address or payment details.
            </p>
          )}
        </form>
      ) : (
        <p className="border-t border-line px-4 py-3 text-sm text-ink-2 sm:px-5">
          This conversation is closed. You can still read it.
        </p>
      )}
    </section>
  );
}
