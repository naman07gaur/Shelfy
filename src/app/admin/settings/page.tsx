import { Suspense } from "react";
import { AdminAction } from "@/components/admin/admin-action";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import {
  createValuationRuleAction,
  updateConfigAction,
  upsertCategoryAction,
  upsertPackageAction,
} from "@/server/actions/admin";
import {
  adminGetConfig,
  adminListCategories,
  adminListCreditPackages,
  adminListValuationRules,
} from "@/server/services/admin";
import { CONDITIONS } from "@/lib/conditions";
import { formatRupees } from "@/lib/format";

const input = "mt-1 block h-10 w-full rounded-card border border-line bg-paper px-3";

function Num({
  name,
  label,
  value,
  min,
  max,
}: {
  name: string;
  label: string;
  value?: number;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        name={name}
        type="number"
        step={1}
        min={min}
        max={max}
        defaultValue={value}
        required
        className={input}
      />
    </label>
  );
}

async function Settings() {
  const actor = await requireAdminPage();
  const [config, rules, categories, packages] = await Promise.all([
    adminGetConfig(actor),
    adminListValuationRules(actor),
    adminListCategories(actor),
    adminListCreditPackages(actor),
  ]);
  const active = rules.find((r) => r.isActive);
  const cf = (active?.conditionFactorsPct ?? {}) as Record<string, number>;

  return (
    <div className="space-y-12">
      <section>
        <h2 className="mb-3 type-h3">Platform settings</h2>
        <AdminTable head={["Setting", "Value", "Allowed", ""]}>
          {config.map((c) => (
            <tr key={c.key}>
              <Td>
                {c.label}
                <p className="font-mono text-xs text-ink-2">{c.key}</p>
              </Td>
              <Td className="tabular">{c.value}</Td>
              <Td className="tabular text-ink-2">
                {c.min}–{c.max}
              </Td>
              <Td>
                <AdminAction
                  label="Change"
                  title={`Change “${c.label}”`}
                  description="Takes effect within a few minutes."
                  action={updateConfigAction}
                  hidden={{ key: c.key }}
                  done="Setting saved"
                >
                  <Num name="value" label="New value" value={c.value} min={c.min} max={c.max} />
                </AdminAction>
              </Td>
            </tr>
          ))}
        </AdminTable>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="type-h3">Valuation rules</h2>
          <AdminAction
            label="New version"
            title="Create a valuation rule"
            description="Becomes active immediately for new listings. Existing listings keep the version they were valued under until their price inputs change."
            variant="primary"
            action={createValuationRuleAction}
            hidden={{}}
            done="New rule active"
          >
            <div className="grid grid-cols-2 gap-3">
              {CONDITIONS.map((c) => (
                <Num
                  key={c.value}
                  name={`cond_${c.value}`}
                  label={`${c.label} %`}
                  value={cf[c.value]}
                  min={1}
                  max={100}
                />
              ))}
              <Num
                name="baseFactorPct"
                label="Base factor %"
                value={active?.baseFactorPct}
                min={10}
                max={300}
              />
              <Num
                name="adjustPercent"
                label="Owner adjustment ±%"
                value={active?.adjustPercent}
                min={0}
                max={50}
              />
              <Num name="roundTo" label="Round to" value={active?.roundTo} min={1} max={100} />
              <Num
                name="minValue"
                label="Minimum credits"
                value={active?.minValue}
                min={1}
                max={1000}
              />
              <Num
                name="mrpMinRupees"
                label="Min MRP ₹"
                value={active ? active.mrpMinPaise / 100 : undefined}
                min={1}
              />
              <Num
                name="mrpMaxRupees"
                label="Max MRP ₹"
                value={active ? active.mrpMaxPaise / 100 : undefined}
                min={2}
              />
            </div>
          </AdminAction>
        </div>
        <AdminTable
          head={[
            "Version",
            "Conditions (LN/VG/G/A/P)",
            "Base",
            "±",
            "Round / min",
            "MRP range",
            "Listings",
            "Created",
          ]}
        >
          {rules.map((r) => {
            const f = r.conditionFactorsPct as Record<string, number>;
            return (
              <tr key={r.version} className={r.isActive ? "bg-sage-tint/40" : ""}>
                <Td className="font-semibold">
                  v{r.version}
                  {r.isActive && " · active"}
                </Td>
                <Td className="tabular">{CONDITIONS.map((c) => f[c.value]).join(" / ")}%</Td>
                <Td className="tabular">{r.baseFactorPct}%</Td>
                <Td className="tabular">{r.adjustPercent}%</Td>
                <Td className="tabular">
                  {r.roundTo} / {r.minValue}
                </Td>
                <Td className="tabular">
                  {formatRupees(r.mrpMinPaise)}–{formatRupees(r.mrpMaxPaise)}
                </Td>
                <Td className="tabular">{r._count.listings}</Td>
                <Td className="whitespace-nowrap text-ink-2">{dateTime.format(r.createdAt)}</Td>
              </tr>
            );
          })}
        </AdminTable>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="type-h3">Categories</h2>
          <AdminAction
            label="Add category"
            title="Add a category"
            variant="primary"
            action={upsertCategoryAction}
            hidden={{}}
            done="Category added"
          >
            <CategoryFields />
          </AdminAction>
        </div>
        <AdminTable head={["Order", "Name", "Value factor", "Status", "Listings", ""]}>
          {categories.map((c) => (
            <tr key={c.id}>
              <Td className="tabular">{c.sortOrder}</Td>
              <Td>
                {c.name}
                <p className="font-mono text-xs text-ink-2">{c.slug}</p>
              </Td>
              <Td className="tabular">{c.valuationFactor?.toString() ?? "1.00"}</Td>
              <Td>{c.isActive ? "active" : "hidden"}</Td>
              <Td className="tabular">{c._count.listings}</Td>
              <Td>
                <AdminAction
                  label="Edit"
                  title={`Edit ${c.name}`}
                  action={upsertCategoryAction}
                  hidden={{ id: c.id }}
                  done="Category saved"
                >
                  <CategoryFields
                    name={c.name}
                    sortOrder={c.sortOrder}
                    isActive={c.isActive}
                    factor={c.valuationFactor?.toString() ?? ""}
                  />
                </AdminAction>
              </Td>
            </tr>
          ))}
        </AdminTable>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="type-h3">Credit packages</h2>
          <AdminAction
            label="Add package"
            title="Add a credit package"
            description="Shown as coming soon until payments exist."
            variant="primary"
            action={upsertPackageAction}
            hidden={{}}
            done="Package added"
          >
            <PackageFields />
          </AdminAction>
        </div>
        <p className="mb-3 text-sm text-ink-2">
          Purchasing is switched off: there’s no payment integration, so no money can be taken.
        </p>
        <AdminTable head={["Order", "Price", "Credits", "Status", ""]}>
          {packages.map((p) => (
            <tr key={p.id}>
              <Td className="tabular">{p.sortOrder}</Td>
              <Td className="tabular">{formatRupees(p.pricePaise)}</Td>
              <Td className="tabular">{p.credits}</Td>
              <Td>{p.isActive ? "shown" : "hidden"}</Td>
              <Td>
                <AdminAction
                  label="Edit"
                  title="Edit package"
                  action={upsertPackageAction}
                  hidden={{ id: p.id }}
                  done="Package saved"
                >
                  <PackageFields
                    price={p.pricePaise / 100}
                    credits={p.credits}
                    sortOrder={p.sortOrder}
                    isActive={p.isActive}
                  />
                </AdminAction>
              </Td>
            </tr>
          ))}
        </AdminTable>
      </section>
    </div>
  );
}

function CategoryFields({
  name = "",
  sortOrder = 99,
  isActive = true,
  factor = "",
}: {
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
  factor?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="col-span-2 block text-sm font-medium">
        Name
        <input name="name" defaultValue={name} required maxLength={40} className={input} />
      </label>
      <Num name="sortOrder" label="Order" value={sortOrder} />
      <label className="block text-sm font-medium">
        Value factor
        <input
          name="valuationFactor"
          defaultValue={factor}
          placeholder="1.00"
          inputMode="decimal"
          className={input}
        />
      </label>
      <label className="col-span-2 flex items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={isActive} /> Shown to readers
      </label>
    </div>
  );
}

function PackageFields({
  price,
  credits,
  sortOrder = 9,
  isActive = true,
}: {
  price?: number;
  credits?: number;
  sortOrder?: number;
  isActive?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Num name="priceRupees" label="Price ₹" value={price} min={1} />
      <Num name="credits" label="Credits" value={credits} min={1} />
      <Num name="sortOrder" label="Order" value={sortOrder} />
      <label className="flex items-center gap-2 self-end text-sm">
        <input type="checkbox" name="isActive" defaultChecked={isActive} /> Shown
      </label>
    </div>
  );
}

export default function AdminSettings() {
  return (
    <>
      <PageTitle
        title="Settings"
        lede="Every change needs a reason and is recorded in the audit log."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Settings />
      </Suspense>
    </>
  );
}
