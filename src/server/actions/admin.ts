"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { getActor } from "@/server/auth/session";
import * as admin from "@/server/services/admin";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import { resolveDispute } from "@/server/services/exchanges";
import { listingTag } from "@/server/services/listing-queries";
import { userTag } from "@/server/services/profiles";
import { adminCloseReport } from "@/server/services/reports";
import { adminSetReviewHidden } from "@/server/services/reviews";
import { LISTINGS_TAG } from "@/server/services/search";
import { reasonText } from "@/lib/validation/trust";
import { CONDITION_KEYS } from "@/server/domain/valuation";
import { logError } from "@/server/infra/logger";

/**
 * Admin form actions. Each takes FormData (id fields are hidden inputs) and a required
 * `reason`. Authorization happens inside every service function (requireAdmin), so
 * these actions are just parsing and cache invalidation.
 */

const id = z.string().min(1).max(64);
const int = z.coerce.number().int();

async function run(fn: (actor: { userId: string }) => Promise<unknown>): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return fail("UNAUTHENTICATED", "Log in to continue.");
  try {
    await fn(actor);
    refresh();
    return { ok: true, data: undefined };
  } catch (e) {
    if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
    if (e instanceof z.ZodError)
      return fail("VALIDATION", e.issues[0]?.message ?? "Check the form.");
    logError(e, "action failed");
    return fail("INTERNAL", "Something went wrong.");
  }
}

const get = (f: FormData, k: string) => (f.get(k) ?? "").toString();

export async function userStatusAction(f: FormData) {
  return run(async (a) => {
    const userId = id.parse(get(f, "userId"));
    await admin.adminSetUserStatus(
      a,
      userId,
      get(f, "suspend") === "1",
      reasonText.parse(get(f, "reason")),
    );
    updateTag(userTag(userId));
    updateTag(LISTINGS_TAG);
  });
}

export async function moderateListingAction(f: FormData) {
  return run(async (a) => {
    const listingId = id.parse(get(f, "listingId"));
    const action = z
      .enum(["hide", "unhide", "reject", "remove", "feature", "unfeature"])
      .parse(get(f, "action"));
    await admin.adminModerateListing(a, listingId, action, reasonText.parse(get(f, "reason")));
    updateTag(listingTag(listingId));
    updateTag(LISTINGS_TAG);
  });
}

export async function adjustWalletAction(f: FormData) {
  return run(async (a) => {
    await admin.adminAdjustWallet(
      a,
      id.parse(get(f, "userId")),
      int.parse(get(f, "delta")),
      reasonText.parse(get(f, "reason")),
    );
  });
}

export async function resolveDisputeAction(f: FormData) {
  return run(async (a) => {
    const r = await resolveDispute(a, {
      exchangeId: id.parse(get(f, "exchangeId")),
      outcome: z.enum(["complete", "cancel"]).parse(get(f, "outcome")),
      listingOutcome: z
        .enum(["AVAILABLE", "HIDDEN"])
        .parse(get(f, "listingOutcome") || "AVAILABLE"),
      reason: reasonText.parse(get(f, "reason")),
    });
    for (const l of r.affectedListings) updateTag(listingTag(l));
    updateTag(LISTINGS_TAG);
  });
}

export async function closeReportAction(f: FormData) {
  return run(async (a) => {
    await adminCloseReport(
      a,
      id.parse(get(f, "reportId")),
      z.enum(["RESOLVED", "DISMISSED"]).parse(get(f, "outcome")),
      reasonText.parse(get(f, "reason")),
    );
  });
}

export async function reviewVisibilityAction(f: FormData) {
  return run(async (a) => {
    const r = await adminSetReviewHidden(
      a,
      id.parse(get(f, "reviewId")),
      get(f, "hidden") === "1",
      reasonText.parse(get(f, "reason")),
    );
    updateTag(userTag(r.revieweeId));
  });
}

export async function updateConfigAction(f: FormData) {
  return run(async (a) => {
    await admin.adminUpdateConfig(
      a,
      z.string().max(64).parse(get(f, "key")),
      int.parse(get(f, "value")),
      reasonText.parse(get(f, "reason")),
    );
    updateTag("config");
  });
}

export async function createValuationRuleAction(f: FormData) {
  return run(async (a) => {
    const pct = (k: string) => int.parse(get(f, k));
    await admin.adminCreateValuationRule(
      a,
      {
        baseFactorPct: pct("baseFactorPct"),
        conditionFactorsPct: Object.fromEntries(
          CONDITION_KEYS.map((k) => [k, pct(`cond_${k}`)]),
        ) as admin.ValuationRuleInput["conditionFactorsPct"],
        adjustPercent: pct("adjustPercent"),
        roundTo: pct("roundTo"),
        minValue: pct("minValue"),
        mrpMinPaise: pct("mrpMinRupees") * 100,
        mrpMaxPaise: pct("mrpMaxRupees") * 100,
      },
      reasonText.parse(get(f, "reason")),
    );
    updateTag("valuation-rule");
  });
}

export async function upsertCategoryAction(f: FormData) {
  return run(async (a) => {
    const factor = get(f, "valuationFactor").trim();
    await admin.adminUpsertCategory(
      a,
      {
        id: get(f, "id") ? id.parse(get(f, "id")) : undefined,
        name: z.string().max(80).parse(get(f, "name")),
        sortOrder: int.parse(get(f, "sortOrder") || "0"),
        isActive: get(f, "isActive") === "on",
        valuationFactor: factor ? z.coerce.number().parse(factor) : null,
      },
      reasonText.parse(get(f, "reason")),
    );
    updateTag("categories");
  });
}

export async function upsertPackageAction(f: FormData) {
  return run(async (a) => {
    await admin.adminUpsertCreditPackage(
      a,
      {
        id: get(f, "id") ? id.parse(get(f, "id")) : undefined,
        pricePaise: int.parse(get(f, "priceRupees")) * 100,
        credits: int.parse(get(f, "credits")),
        isActive: get(f, "isActive") === "on",
        sortOrder: int.parse(get(f, "sortOrder") || "0"),
      },
      reasonText.parse(get(f, "reason")),
    );
  });
}
