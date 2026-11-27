import type { Instrumentation } from "next";

/**
 * Server errors Next.js catches (rendering, route handlers, server actions) are logged
 * as structured JSON. To forward them to an error tracker, add it here (see docs/DEPLOYMENT.md).
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/server/infra/logger");
  const digest =
    typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : undefined;
  logError(err, "request failed", {
    digest,
    method: request.method,
    path: request.path.split("?")[0], // no query strings (they can hold tokens)
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
