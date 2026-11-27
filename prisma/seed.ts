/**
 * Reference-data seed: categories, launch cities/areas, the first valuation rule and
 * platform config defaults. Idempotent and safe in every environment (no users, no
 * sample activity). Rules and config are only inserted when missing, so admin edits survive.
 * Demo users/listings arrive in a separate dev-only seed in later phases.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { CATEGORIES } from "./seed-data/categories";
import { CITIES } from "./seed-data/locations";
import { defaultValuationRule, PLATFORM_CONFIG_DEFAULTS } from "../src/config/platform-config";
import { CREDIT_PACKAGES } from "../src/config/business-defaults";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    for (const [i, [slug, name]] of CATEGORIES.entries()) {
      await db.bookCategory.upsert({
        where: { slug },
        create: { slug, name, sortOrder: i },
        update: { name, sortOrder: i },
      });
    }

    let areaCount = 0;
    for (const c of CITIES) {
      const city = await db.city.upsert({
        where: { slug: slugify(c.name) },
        create: { slug: slugify(c.name), name: c.name, state: c.state, lat: c.lat, lng: c.lng },
        update: { name: c.name, state: c.state, lat: c.lat, lng: c.lng },
      });
      for (const [name, lat, lng] of c.areas) {
        const slug = slugify(name);
        await db.area.upsert({
          where: { cityId_slug: { cityId: city.id, slug } },
          create: { cityId: city.id, slug, name, lat, lng },
          update: { name, lat, lng },
        });
        areaCount++;
      }
    }

    if ((await db.valuationRule.count()) === 0) {
      await db.valuationRule.create({ data: { ...defaultValuationRule(1), isActive: true } });
    }
    if ((await db.creditPackage.count()) === 0) {
      await db.creditPackage.createMany({
        data: CREDIT_PACKAGES.map((p, i) => ({
          pricePaise: p.pricePaise,
          credits: p.credits,
          sortOrder: i,
        })),
      });
    }
    for (const [key, value] of Object.entries(PLATFORM_CONFIG_DEFAULTS)) {
      await db.platformConfig.upsert({ where: { key }, create: { key, value }, update: {} });
    }

    console.log(
      `Seeded ${CATEGORIES.length} categories, ${CITIES.length} cities, ${areaCount} areas, valuation rule, config, credit packages.`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
