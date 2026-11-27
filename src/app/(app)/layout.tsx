import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";

/**
 * Signed-in area. Each page checks the session itself (inside <Suspense>), so
 * authorization never depends on this layout. The mobile bottom nav mounts here
 * once Discover and listings exist.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
