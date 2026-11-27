import { Suspense } from "react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/empty-state";
import { NotificationList } from "@/components/notifications/notification-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import { notificationRows } from "@/server/services/notification-view";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

async function Notifications() {
  const actor = await requireUser("/notifications");
  const page = await notificationRows(actor.userId);
  if (!page.items.length)
    return (
      <EmptyState
        title="All quiet for now."
        body="We’ll let you know here about requests, messages, matches and credits."
      />
    );
  return <NotificationList items={page.items} initialCursor={page.nextCursor} />;
}

export default function NotificationsPage() {
  return (
    <Container className="max-w-2xl py-12 md:py-20">
      <Kicker>Notifications</Kicker>
      <h1 className="mt-3 mb-8 type-h1">What’s new</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Notifications />
      </Suspense>
    </Container>
  );
}
