// Next.js instrumentation — runs once when the server starts
// Used to initialise background workers (pg-boss queue processor)
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Application Nexus: retry webhooks that could not be delivered the first time
    try {
      const { ensureWebhookLoop } = await import("@/lib/nexus/webhooks");
      ensureWebhookLoop();
    } catch (e) {
      console.error("[nexus] webhook loop not started:", e);
    }
    const { startWorker } = await import("@/lib/worker");
    await startWorker();
  }
}
