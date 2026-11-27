/**
 * DEMO DATA for local development and design reviews. Never for production.
 *   pnpm db:seed:demo
 * Creates readers, books, wishlists, exchanges (pending, coordinating, completed,
 * a direct swap, a dispute), chat, reviews and notifications, all through the real
 * services, so balances, ledgers and statuses are exactly what the app would produce.
 * Demo accounts use @demo.shelfy.local addresses; password: DEMO_PASSWORD below.
 */
import "dotenv/config";
import { hashPassword } from "better-auth/crypto";

if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
  console.error("✗ Refusing to load demo data into a production environment.");
  process.exit(1);
}

const { db } = await import("@/server/infra/db");
const { createProfileForUser } = await import("@/server/services/profiles");
const { createListing } = await import("@/server/services/listings");
const { addWish } = await import("@/server/services/wishlist");
const { grantStarterCredits } = await import("@/server/services/wallet");
const ex = await import("@/server/services/exchanges");
const { sendMessage } = await import("@/server/services/messaging");
const { createReview } = await import("@/server/services/reviews");
const { meetupPlanSchema } = await import("@/lib/validation/messaging");

const DEMO_PASSWORD = "shelfy-demo-2026";
const DOMAIN = "demo.shelfy.local";

if (await db.user.findFirst({ where: { email: { endsWith: `@${DOMAIN}` } } })) {
  console.log("Demo data is already loaded. (Use a fresh database to reload it.)");
  process.exit(0);
}

const area = async (city: string, name: string) =>
  db.area.findFirstOrThrow({
    where: { name, city: { slug: city } },
    select: { id: true, cityId: true },
  });
const cat = async (slug: string) =>
  (await db.bookCategory.findUniqueOrThrow({ where: { slug } })).id;

type Person = {
  name: string;
  handle: string;
  city: string;
  area: string;
  bio: string;
  genres: string[];
};
const PEOPLE: Person[] = [
  {
    name: "Ananya Rao",
    handle: "ananya",
    city: "bengaluru",
    area: "Indiranagar",
    bio: "Weekend reader, weekday product designer. Mostly literary fiction and essays.",
    genres: ["fiction", "non-fiction", "poetry"],
  },
  {
    name: "Kabir Mehta",
    handle: "kabir",
    city: "bengaluru",
    area: "Koramangala",
    bio: "Engineer. Reads about how things work, and how people work.",
    genres: ["technology", "programming", "self-help"],
  },
  {
    name: "Meera Iyer",
    handle: "meera",
    city: "bengaluru",
    area: "Jayanagar",
    bio: "Teacher. Passing on the books my students outgrew.",
    genres: ["children", "fiction", "history"],
  },
  {
    name: "Arjun Kulkarni",
    handle: "arjun",
    city: "pune",
    area: "Kothrud",
    bio: "Preparing for UPSC. Happy to swap prep books once I'm done with them.",
    genres: ["competitive-exams", "history", "finance"],
  },
  {
    name: "Sana Shaikh",
    handle: "sana",
    city: "pune",
    area: "Baner",
    bio: "Psychology student and tea enthusiast.",
    genres: ["psychology", "philosophy", "fiction"],
  },
  {
    name: "Rohan Desai",
    handle: "rohan",
    city: "mumbai",
    area: "Bandra West",
    bio: "Comics, graphic novels and the occasional business book.",
    genres: ["comics", "business", "biography"],
  },
  {
    name: "Priya Nair",
    handle: "priya",
    city: "chennai",
    area: "Adyar",
    bio: "Malayalam and Tamil fiction, translated and otherwise.",
    genres: ["fiction", "poetry", "biography"],
  },
  {
    name: "Vikram Singh",
    handle: "vikram",
    city: "delhi",
    area: "Hauz Khas",
    bio: "Finance by day, history by night.",
    genres: ["finance", "history", "business"],
  },
];

const pw = await hashPassword(DEMO_PASSWORD);
const users: Record<string, { userId: string; areaId: string }> = {};
for (const p of PEOPLE) {
  const a = await area(p.city, p.area);
  const u = await db.user.create({
    data: { name: p.name, email: `${p.handle}@${DOMAIN}`, emailVerified: true },
  });
  await db.account.create({
    data: {
      id: `demo_${u.id}`,
      accountId: u.id,
      providerId: "credential",
      userId: u.id,
      password: pw,
    },
  });
  await createProfileForUser(u.id, p.name);
  await db.userProfile.update({
    where: { userId: u.id },
    data: {
      handle: `${p.handle}-demo`,
      bio: p.bio,
      cityId: a.cityId,
      areaId: a.id,
      onboardingCompletedAt: new Date(),
    },
  });
  for (const g of p.genres)
    await db.userGenre.create({ data: { userId: u.id, categoryId: await cat(g) } });
  await grantStarterCredits(u.id);
  users[p.handle] = { userId: u.id, areaId: a.id };
}

type B = [
  owner: string,
  title: string,
  author: string,
  category: string,
  mrp: number,
  condition: "LIKE_NEW" | "VERY_GOOD" | "GOOD" | "ACCEPTABLE" | "POOR",
  ship?: boolean,
  note?: string,
];
const BOOKS: B[] = [
  [
    "ananya",
    "The God of Small Things",
    "Arundhati Roy",
    "fiction",
    499,
    "VERY_GOOD",
    false,
    "A favourite. Light pencil underlining in two chapters.",
  ],
  ["ananya", "Norwegian Wood", "Haruki Murakami", "fiction", 599, "GOOD"],
  ["ananya", "The Argumentative Indian", "Amartya Sen", "non-fiction", 699, "LIKE_NEW", true],
  ["ananya", "Atomic Habits", "James Clear", "self-help", 799, "VERY_GOOD"],
  [
    "kabir",
    "Deep Work",
    "Cal Newport",
    "self-help",
    499,
    "VERY_GOOD",
    true,
    "Read once. No marks.",
  ],
  ["kabir", "Clean Code", "Robert C. Martin", "programming", 899, "GOOD"],
  [
    "kabir",
    "The Pragmatic Programmer",
    "Andrew Hunt and David Thomas",
    "programming",
    1199,
    "LIKE_NEW",
    true,
  ],
  [
    "meera",
    "Malgudi Days",
    "R. K. Narayan",
    "children",
    299,
    "ACCEPTABLE",
    false,
    "Well loved by a Class 6. Complete and readable.",
  ],
  ["meera", "Wings of Fire", "A. P. J. Abdul Kalam", "biography", 350, "GOOD"],
  [
    "arjun",
    "Indian Polity",
    "M. Laxmikanth",
    "competitive-exams",
    999,
    "GOOD",
    true,
    "Some highlighting; very useful margin notes.",
  ],
  [
    "arjun",
    "India's Struggle for Independence",
    "Bipan Chandra",
    "history",
    550,
    "VERY_GOOD",
    true,
  ],
  ["sana", "Thinking, Fast and Slow", "Daniel Kahneman", "psychology", 699, "VERY_GOOD"],
  ["sana", "Sapiens", "Yuval Noah Harari", "history", 599, "GOOD"],
  ["sana", "Man's Search for Meaning", "Viktor E. Frankl", "philosophy", 299, "LIKE_NEW", true],
  ["rohan", "Persepolis", "Marjane Satrapi", "comics", 799, "VERY_GOOD", true],
  ["rohan", "Shoe Dog", "Phil Knight", "biography", 699, "GOOD"],
  ["priya", "Chemmeen", "Thakazhi Sivasankara Pillai", "fiction", 250, "GOOD", true],
  ["priya", "Gitanjali", "Rabindranath Tagore", "poetry", 199, "VERY_GOOD"],
  ["vikram", "The Psychology of Money", "Morgan Housel", "finance", 399, "LIKE_NEW", true],
  ["vikram", "The Discovery of India", "Jawaharlal Nehru", "history", 650, "ACCEPTABLE"],
];

const RULE = await db.valuationRule.findFirstOrThrow({ where: { isActive: true } });
const factors = RULE.conditionFactorsPct as Record<string, number>;
const listings: Record<string, string> = {};
for (const [owner, title, author, category, mrp, condition, ship, note] of BOOKS) {
  // Exactly the suggested value, as the flow would propose it.
  const raw = (mrp * factors[condition]! * RULE.baseFactorPct) / 10_000;
  const suggested = Math.max(RULE.minValue, Math.round(raw / RULE.roundTo) * RULE.roundTo);
  const { id } = await createListing(users[owner]!, {
    title,
    author,
    categoryId: await cat(category),
    edition: "",
    publicationYear: null,
    condition,
    mrpRupees: mrp,
    creditValue: suggested,
    description: `${note ?? ""} (Demo listing.)`.trim(),
    imageIds: [],
    areaId: users[owner]!.areaId,
    allowsMeetup: true,
    allowsShipping: Boolean(ship),
  });
  listings[title] = id;
}

// Wishlists: one nobody has listed, plus a mutual match (Ananya ⇄ Kabir).
await addWish(users.ananya!, { title: "Deep Work", author: "Cal Newport" });
await addWish(users.kabir!, { title: "Atomic Habits", author: "" });
await addWish(users.sana!, { title: "The Midnight Library", author: "Matt Haig" });
await addWish(users.arjun!, { title: "The Psychology of Money", author: "" });
await addWish(users.priya!, { title: "Train to Pakistan", author: "Khushwant Singh" });

// 1) A completed credit exchange with chat and reviews: Sana gets Malgudi Days from Meera.
const done = await ex.requestCreditExchange(users.sana!, {
  listingId: listings["Malgudi Days"]!,
  method: "MEETUP",
  note: "For my niece! Could we meet this weekend?",
});
await ex.acceptExchange(users.meera!, done.id);
await sendMessage(users.meera!, done.id, "Of course! Jayanagar 4th Block, Saturday 11am?");
await sendMessage(users.sana!, done.id, "Perfect, see you at the bookshop café.");
await ex.proposeMeetupPlan(
  users.sana!,
  meetupPlanSchema.parse({
    exchangeId: done.id,
    method: "MEETUP",
    publicPlace: "Café near Jayanagar 4th Block bus stop",
  }),
);
await ex.agreeMeetupPlan(users.meera!, done.id);
await ex.confirmHandover(users.meera!, done.id);
await ex.confirmHandover(users.sana!, done.id);
await createReview(users.sana!, {
  exchangeId: done.id,
  rating: 5,
  body: "Exactly as described and Meera was lovely. My niece is already on the third story.",
});
await createReview(users.meera!, {
  exchangeId: done.id,
  rating: 5,
  body: "On time and friendly. Easy swap.",
});

// Everyone starts with 150 starter credits, so each request below is affordable.

// 2) Coordinating (shipping): Arjun requests Chemmeen (100); Priya accepts and proposes a plan.
const coord = await ex.requestCreditExchange(users.arjun!, {
  listingId: listings["Chemmeen"]!,
  method: "SHIPPING",
  note: "I'm in Pune. Happy to cover India Post.",
});
await ex.acceptExchange(users.priya!, coord.id);
await ex.proposeMeetupPlan(
  users.priya!,
  meetupPlanSchema.parse({
    exchangeId: coord.id,
    method: "SHIPPING",
    shippingNote: "Speed Post on Monday; Arjun covers the postage.",
  }),
);
await sendMessage(users.priya!, coord.id, "Sent a shipping plan. Agree and I'll post it Monday.");

// 3) Pending requests waiting for an answer.
await ex.requestCreditExchange(users.rohan!, {
  listingId: listings["Gitanjali"]!,
  method: "MEETUP",
  note: "Visiting Chennai next week, could pick it up.",
});
await ex.requestCreditExchange(users.kabir!, {
  listingId: listings["Wings of Fire"]!,
  method: "MEETUP",
  note: "",
});

// 4) A completed direct swap (no credits): Ananya's Atomic Habits for Kabir's Deep Work.
const swap = await ex.proposeDirectExchange(users.ananya!, {
  myListingId: listings["Atomic Habits"]!,
  theirListingId: listings["Deep Work"]!,
});
await ex.acceptExchange(users.kabir!, swap.id);
await sendMessage(users.kabir!, swap.id, "Swap at Sony World signal tomorrow evening?");
await ex.confirmHandover(users.ananya!, swap.id);
await ex.confirmHandover(users.kabir!, swap.id);
await createReview(users.kabir!, {
  exchangeId: swap.id,
  rating: 4,
  body: "Smooth swap. Book was in better shape than listed.",
});

// 5) A dispute for the admin queue: Sana ships Man's Search for Meaning to Meera, who says it never arrived.
const disputed = await ex.requestCreditExchange(users.meera!, {
  listingId: listings["Man's Search for Meaning"]!,
  method: "SHIPPING",
  note: "",
});
await ex.acceptExchange(users.sana!, disputed.id);
await ex.confirmHandover(users.sana!, disputed.id);
await ex.openDispute(
  users.meera!,
  disputed.id,
  "It's been ten days and the parcel hasn't arrived.",
);

const { reconcileWallets } = await import("@/server/services/wallet");
const bad = await reconcileWallets();
const exchanges = await db.exchange.count();
console.log(
  `✓ Demo data loaded: ${PEOPLE.length} readers, ${BOOKS.length} books, ${exchanges} exchanges. Wallets reconcile: ${bad.length === 0 ? "yes" : "NO"}.`,
);
console.log(
  `  Log in as e.g. ananya@${DOMAIN} / ${DEMO_PASSWORD}. Make an admin with: pnpm admin:grant vikram@${DOMAIN}`,
);
await db.$disconnect();
