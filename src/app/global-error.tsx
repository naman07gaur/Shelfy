"use client";

/**
 * Last-resort error page for failures in the root layout itself. It replaces the whole
 * document, so it can't rely on the app's fonts or stylesheet: inline styles only.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en-IN">
      <body
        style={{ margin: 0, background: "#F8F7F3", color: "#22221F", fontFamily: "Georgia, serif" }}
      >
        <main
          style={{
            minHeight: "100dvh",
            display: "grid",
            placeItems: "center",
            padding: 24,
            textAlign: "center",
          }}
        >
          <div style={{ maxWidth: 420 }}>
            <p style={{ fontSize: 28, margin: 0 }}>Shelfy</p>
            <h1 style={{ fontSize: 26, fontWeight: 400, margin: "24px 0 8px" }}>
              Something slipped between the pages.
            </h1>
            <p style={{ fontFamily: "system-ui, sans-serif", color: "#62625a", margin: 0 }}>
              Please try again in a moment.
            </p>
            {error.digest && (
              <p style={{ fontFamily: "system-ui, sans-serif", color: "#62625a", fontSize: 12 }}>
                Reference: {error.digest}
              </p>
            )}
            <button
              onClick={reset}
              style={{
                marginTop: 24,
                background: "#4F6B57",
                color: "#fff",
                border: 0,
                borderRadius: 999,
                padding: "12px 22px",
                fontSize: 16,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
