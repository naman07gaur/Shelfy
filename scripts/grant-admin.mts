/**
 * The ONLY way to make someone an admin (no API or screen can do it).
 *   pnpm admin:grant someone@example.com          grant
 *   pnpm admin:grant someone@example.com --revoke  revoke
 * The change is recorded in the audit log, attributed to the affected account.
 */
import "dotenv/config";
import { db } from "@/server/infra/db";

const [email, flag] = process.argv.slice(2);
if (!email || (flag && flag !== "--revoke")) {
  console.error("Usage: pnpm admin:grant <email> [--revoke]");
  process.exit(1);
}
const revoke = flag === "--revoke";
const user = await db.user.findUnique({
  where: { email: email.toLowerCase() },
  select: { id: true, role: true, status: true, emailVerified: true },
});
if (!user) {
  console.error(`No account for ${email}.`);
  process.exit(1);
}
if (!revoke && (!user.emailVerified || user.status !== "ACTIVE")) {
  console.error("That account must be active and have a confirmed email first.");
  process.exit(1);
}
const role = revoke ? "USER" : "ADMIN";
if (user.role === role) {
  console.log(`${email} is already ${role}.`);
} else {
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { role } }),
    db.adminAuditLog.create({
      data: {
        adminId: user.id,
        action: revoke ? "user.revokeAdmin" : "user.grantAdmin",
        targetType: "User",
        targetId: user.id,
        before: { role: user.role },
        after: { role },
        reason: `Changed from the command line on ${new Date().toISOString().slice(0, 10)}`,
      },
    }),
  ]);
  console.log(`✓ ${email} is now ${role}.`);
}
await db.$disconnect();
