/**
 * Grants starter credits to verified readers who don't have them yet (e.g. people who
 * confirmed their email before the wallet existed). Idempotent: run it as often as you like.
 * Run: pnpm wallet:backfill-starter
 */
import "dotenv/config";
import { db } from "@/server/infra/db";
import { grantStarterCredits } from "@/server/services/wallet";

const users = await db.user.findMany({
  where: {
    emailVerified: true,
    status: "ACTIVE",
    NOT: {
      wallet: {
        transactions: {
          some: { type: "PROMO_GRANT", idempotencyKey: { startsWith: "promo:signup:" } },
        },
      },
    },
  },
  select: { id: true },
});
let granted = 0;
for (const u of users) granted += (await grantStarterCredits(u.id)).granted > 0 ? 1 : 0;
console.log(`Granted starter credits to ${granted} of ${users.length} eligible readers.`);
await db.$disconnect();
