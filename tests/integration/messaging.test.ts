import "../helpers/email-capture";
import { describe, expect, it } from "vitest";
import { db } from "@/server/infra/db";
import { ServiceError } from "@/server/services/errors";
import {
  acceptExchange,
  agreeMeetupPlan,
  confirmHandover,
  proposeMeetupPlan,
  requestCreditExchange,
} from "@/server/services/exchanges";
import {
  getMessages,
  listConversations,
  sendMessage,
  unreadMessageCount,
} from "@/server/services/messaging";
import { meetupPlanSchema } from "@/lib/validation/messaging";
import { makeListing, makeReader } from "../helpers/fixtures";

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return "OK";
  } catch (e) {
    if (e instanceof ServiceError) return e.code;
    throw e;
  }
}

async function acceptedExchange(meetupOnly = false) {
  const owner = await makeReader("Omar Shah");
  const reader = await makeReader("Riya Joshi", 300);
  const book = await makeListing(owner, { allowsShipping: !meetupOnly });
  const ex = await requestCreditExchange(reader, {
    listingId: book.id,
    method: "MEETUP",
    note: "",
  });
  return { owner, reader, book, ex };
}

const plan = (exchangeId: string, o: Record<string, string> = {}) =>
  meetupPlanSchema.parse({
    exchangeId,
    method: "MEETUP",
    publicPlace: "Third Wave Coffee, Indiranagar",
    ...o,
  });

describe("exchange chat", () => {
  it("opens on acceptance, with a system message, and only for the two participants", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    // Not before acceptance.
    expect(await codeOf(sendMessage(reader, ex.id, "hi"))).toBe("INVALID_STATE");
    expect((await getMessages(reader, ex.id)).messages).toEqual([]);

    await acceptExchange(owner, ex.id);
    const first = await getMessages(reader, ex.id);
    expect(first.open).toBe(true);
    expect(first.messages[0]).toMatchObject({ system: true, author: null });
    expect(first.messages[0]!.body).toMatch(/Omar accepted/);

    const stranger = await makeReader("Nosy");
    expect(await codeOf(sendMessage(stranger, ex.id, "hello?"))).toBe("NOT_FOUND");
    expect(await codeOf(getMessages(stranger, ex.id))).toBe("NOT_FOUND");
  });

  it("polls only new messages and tracks unread per reader", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    await acceptExchange(owner, ex.id);
    const start = await getMessages(owner, ex.id); // owner has read everything so far
    await sendMessage(reader, ex.id, "Hi! Is Saturday ok?");
    await sendMessage(reader, ex.id, "Near the metro?");
    expect(await unreadMessageCount(owner.userId)).toBe(2);

    const poll = await getMessages(owner, ex.id, start.cursor);
    expect(poll.messages.map((m) => [m.mine, m.author, m.body])).toEqual([
      [false, "Riya", "Hi! Is Saturday ok?"],
      [false, "Riya", "Near the metro?"],
    ]);
    expect(await unreadMessageCount(owner.userId)).toBe(0); // reading clears it
    expect((await getMessages(owner, ex.id, poll.cursor)).messages).toEqual([]);

    const convo = (await listConversations(reader.userId)).find((c) => c.exchangeId === ex.id)!;
    expect(convo).toMatchObject({
      unread: 0,
      last: { body: "Near the metro?", mine: true },
      other: { firstName: "Omar" },
    });
  });

  it("sends one 'new message' notification per unread stretch", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    await acceptExchange(owner, ex.id);
    for (const t of ["one", "two", "three"]) await sendMessage(reader, ex.id, t);
    const n = () =>
      db.notification.findMany({ where: { userId: owner.userId, type: "NEW_MESSAGE" } });
    expect(await n()).toHaveLength(1);
    await getMessages(owner, ex.id); // owner reads → the notification is read too
    expect((await n()).every((x) => x.readAt)).toBe(true);
    await sendMessage(reader, ex.id, "four");
    expect(await n()).toHaveLength(2);
  });

  it("becomes read-only when the exchange ends, but history stays readable", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    await acceptExchange(owner, ex.id);
    await sendMessage(reader, ex.id, "See you there");
    await confirmHandover(owner, ex.id);
    await confirmHandover(reader, ex.id);
    expect(await codeOf(sendMessage(reader, ex.id, "thanks!"))).toBe("INVALID_STATE");
    const history = await getMessages(reader, ex.id);
    expect(history.open).toBe(false);
    expect(history.messages.map((m) => m.body)).toContain("See you there");
    expect(history.messages.at(-1)!.body).toMatch(/complete/);
  });

  it("messages can't be edited after sending", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    await acceptExchange(owner, ex.id);
    await sendMessage(reader, ex.id, "original");
    const m = await db.message.findFirstOrThrow({ where: { exchangeId: ex.id, body: "original" } });
    await expect(
      db.message.update({ where: { id: m.id }, data: { body: "edited" } }),
    ).rejects.toThrow(/append-only/);
  });
});

describe("meetup plan", () => {
  it("propose → the other reader agrees → Ready; changing it needs agreement again", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    expect(await codeOf(proposeMeetupPlan(reader, plan(ex.id)))).toBe("INVALID_STATE"); // not accepted yet
    await acceptExchange(owner, ex.id);

    await proposeMeetupPlan(reader, plan(ex.id));
    expect(await codeOf(agreeMeetupPlan(reader, ex.id))).toBe("FORBIDDEN"); // can't agree to your own plan
    await agreeMeetupPlan(owner, ex.id);
    expect((await db.exchange.findUniqueOrThrow({ where: { id: ex.id } })).status).toBe("READY");

    await proposeMeetupPlan(owner, plan(ex.id, { publicPlace: "Cubbon Park main gate" }));
    const after = await db.exchange.findUniqueOrThrow({
      where: { id: ex.id },
      include: { meetupPlan: true },
    });
    expect(after.status).toBe("ACCEPTED");
    expect(after.meetupPlan).toMatchObject({
      publicPlace: "Cubbon Park main gate",
      agreedById: null,
    });
    await agreeMeetupPlan(reader, ex.id);

    // System messages narrate the plan.
    const bodies = (await getMessages(owner, ex.id)).messages.map((m) => m.body);
    expect(bodies.some((b) => b.includes("suggested meeting at Cubbon Park main gate"))).toBe(true);
    expect(bodies.some((b) => b.includes("agreed to the plan"))).toBe(true);

    // Confirming from READY works; after that the plan is frozen.
    await confirmHandover(owner, ex.id);
    expect(await codeOf(proposeMeetupPlan(reader, plan(ex.id)))).toBe("INVALID_STATE");
  });

  it("reads times as India time and refuses past or far-future times", async () => {
    const { owner, reader, ex } = await acceptedExchange();
    await acceptExchange(owner, ex.id);
    const soon = new Date(Date.now() + 2 * 86_400_000);
    const local = new Date(soon.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16); // as typed in IST
    await proposeMeetupPlan(reader, plan(ex.id, { proposedTime: local }));
    const saved = (await db.meetupPlan.findUniqueOrThrow({ where: { exchangeId: ex.id } }))
      .proposedTime!;
    expect(Math.abs(saved.getTime() - soon.getTime())).toBeLessThan(60_000);

    expect(
      await codeOf(proposeMeetupPlan(reader, plan(ex.id, { proposedTime: "2020-01-01T10:00" }))),
    ).toBe("VALIDATION");
    expect(
      await codeOf(proposeMeetupPlan(reader, plan(ex.id, { proposedTime: "2099-01-01T10:00" }))),
    ).toBe("VALIDATION");
  });

  it("only offers handover methods the owner allows", async () => {
    const { owner, reader, ex } = await acceptedExchange(true);
    await acceptExchange(owner, ex.id);
    const shipping = meetupPlanSchema.parse({
      exchangeId: ex.id,
      method: "SHIPPING",
      shippingNote: "India Post, I'll pay",
    });
    expect(await codeOf(proposeMeetupPlan(reader, shipping))).toBe("VALIDATION");
  });

  it("requires a public place for meetups and a note for shipping", () => {
    expect(
      meetupPlanSchema.safeParse({ exchangeId: "x", method: "MEETUP", publicPlace: "" }).success,
    ).toBe(false);
    expect(
      meetupPlanSchema.safeParse({ exchangeId: "x", method: "SHIPPING", shippingNote: "" }).success,
    ).toBe(false);
  });
});
