import { Suspense } from "react";
import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { AvatarUploader } from "@/components/settings/avatar-uploader";
import { ProfileForm } from "@/components/settings/profile-form";
import {
  ChangePasswordForm,
  DeviceList,
  type DeviceRow,
} from "@/components/settings/security-forms";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser, type Actor } from "@/server/auth/session";
import { db } from "@/server/infra/db";
import { listCategories } from "@/server/services/categories";
import { listCitiesWithAreas } from "@/server/services/locations";
import { getOwnProfile } from "@/server/services/profiles";
import { describeUserAgent } from "@/lib/user-agent";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

const relative = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

function lastActiveLabel(updatedAt: Date, now: number) {
  const minutes = Math.round((updatedAt.getTime() - now) / 60_000);
  if (minutes > -2) return "Active now";
  if (minutes > -60) return `Active ${relative.format(minutes, "minute")}`;
  const hours = Math.round(minutes / 60);
  if (hours > -24) return `Active ${relative.format(hours, "hour")}`;
  return `Active ${relative.format(Math.round(hours / 24), "day")}`;
}

async function devicesFor(actor: Actor): Promise<DeviceRow[]> {
  // Request-time component (it has read the session), so reading the clock is fine here.
  const now = Date.now();
  const sessions = await db.session.findMany({
    where: { userId: actor.userId, expiresAt: { gt: new Date(now) } },
    select: { id: true, userAgent: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
  });
  return sessions
    .map((s) => ({
      id: s.id,
      label: describeUserAgent(s.userAgent),
      lastActive: s.id === actor.sessionId ? "Active now" : lastActiveLabel(s.updatedAt, now),
      current: s.id === actor.sessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

function Section({
  id,
  number,
  title,
  lede,
  children,
}: {
  id: string;
  number: string;
  title: string;
  lede?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-24 border-t border-line pt-10"
    >
      <Kicker>No. {number}</Kicker>
      <h2 id={`${id}-title`} className="mt-3 type-h2">
        {title}
      </h2>
      {lede && <p className="mt-2 text-ink-2">{lede}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

async function SettingsBody() {
  const actor = await requireUser("/settings");
  const [profile, categories, cities, devices] = await Promise.all([
    getOwnProfile(actor),
    listCategories(),
    listCitiesWithAreas(),
    devicesFor(actor),
  ]);

  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="type-h1">Settings</h1>
        <Link
          href={`/u/${profile.handle}` as Route}
          className="text-sm font-medium text-sage underline-offset-4 hover:underline"
        >
          View your public profile
        </Link>
      </div>

      <Section id="profile" number="01" title="Profile" lede="What other readers see.">
        <div className="space-y-8">
          <AvatarUploader
            name={profile.name}
            handle={profile.handle}
            initialUrl={profile.avatarUrl}
          />
          <ProfileForm profile={profile} categories={categories} cities={cities} />
        </div>
      </Section>

      <Section id="account" number="02" title="Account" lede="Private to you.">
        <dl className="mb-10 max-w-md">
          <dt className="text-sm font-medium">Email</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2 break-all text-ink-2">
            {profile.email}
            <span className="inline-flex items-center gap-1 rounded-full bg-sage-tint px-2 py-0.5 text-xs font-medium text-sage-deep">
              <BadgeCheck className="size-3.5" aria-hidden /> Confirmed
            </span>
          </dd>
        </dl>
        <h3 className="mb-5 type-h3">Change password</h3>
        <ChangePasswordForm />
      </Section>

      <Section
        id="devices"
        number="03"
        title="Signed-in devices"
        lede="Sign out anywhere you don’t recognise."
      >
        <DeviceList devices={devices} />
      </Section>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div aria-hidden className="space-y-8">
      <Skeleton className="h-12 w-48" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Container className="max-w-3xl py-12 md:py-20">
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsBody />
      </Suspense>
    </Container>
  );
}
