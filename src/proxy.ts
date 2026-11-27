import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistic check only: no session cookie → straight to log in with a real 307.
 * The authoritative check (valid session, not suspended) runs in each page and action.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request, { cookiePrefix: "shelfy" })) return NextResponse.next();
  // Don't advertise the admin area to signed-out visitors: plain 404.
  if (request.nextUrl.pathname.startsWith("/admin"))
    return new NextResponse("Not found", { status: 404 });
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/onboarding",
    "/settings/:path*",
    "/books/new",
    "/books/:id/edit",
    "/wishlist",
    "/matches",
    "/notifications",
    "/wallet",
    "/exchanges/:path*",
    "/messages",
    "/admin/:path*",
  ],
};
