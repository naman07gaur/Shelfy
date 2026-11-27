/**
 * Checks that every wallet's balances equal the sum of its ledger.
 * Run: pnpm wallet:reconcile   (exit code 1 if anything is off)
 */
import "dotenv/config";
import { db } from "@/server/infra/db";
import { reconcileWallets } from "@/server/services/wallet";

const bad = await reconcileWallets();
const total = await db.wallet.count();
if (bad.length) {
  console.error(`✗ ${bad.length} of ${total} wallets don't match their ledger:`);
  console.table(bad);
  process.exitCode = 1;
} else {
  console.log(`✓ All ${total} wallets match their ledgers.`);
}
await db.$disconnect();
