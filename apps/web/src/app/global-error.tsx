"use client";

import { useEffect } from "react";

// global-error.tsx replaces the entire root layout when the layout itself crashes.
// It MUST include its own <html> and <body> tags.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error]", error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f8fafc" }}>
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            textAlign: "center",
          }}
        >
          {/* Logo text — no imports available here */}
          <p style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "48px", color: "#1e293b" }}>
            CloudSource<span style={{ color: "#6366f1" }}>HRM</span>
          </p>

          <p style={{ fontSize: "8rem", fontWeight: 900, color: "#f1f5f9", lineHeight: 1, userSelect: "none", margin: 0 }}>
            500
          </p>

          <h1 style={{ fontSize: "1.5rem", fontWeight: 700, color: "#1e293b", margin: "24px 0 12px" }}>
            Critical error
          </h1>
          <p style={{ color: "#64748b", maxWidth: "480px", lineHeight: 1.6, marginBottom: "32px" }}>
            CloudSourceHRM encountered an unexpected problem and cannot display this page.
            Our team has been notified. Please try refreshing — if the problem persists,{" "}
            <a href="mailto:info@cloudsourcehrm.us" style={{ color: "#6366f1" }}>
              contact support
            </a>
            .
          </p>

          {error.digest && (
            <p style={{ fontSize: "0.75rem", color: "#94a3b8", fontFamily: "monospace", marginBottom: "32px" }}>
              Reference: {error.digest}
            </p>
          )}

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", justifyContent: "center" }}>
            <button
              onClick={reset}
              style={{
                background: "#6366f1", color: "#fff", border: "none", borderRadius: "10px",
                padding: "12px 24px", fontSize: "0.875rem", fontWeight: 600, cursor: "pointer",
              }}
            >
              Try again
            </button>
            <a
              href="/home"
              style={{
                background: "#fff", color: "#1e293b", border: "1px solid #e2e8f0", borderRadius: "10px",
                padding: "12px 24px", fontSize: "0.875rem", fontWeight: 600, textDecoration: "none",
              }}
            >
              Back to Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
