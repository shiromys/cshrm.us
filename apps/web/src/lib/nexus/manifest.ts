/**
 * Application Nexus: what CloudSourceHRM tells the Nexus about itself.
 * /health and /manifest both read from here so they can never disagree.
 * Flip a flag to true only when the matching endpoint is built.
 */
export const NEXUS_CAPABILITIES = {
  billing: false,
  activity: false,
  sections: false,
  actions: false,
} as const;

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://www.cloudsourcehrm.us").replace(/\/+$/, "");
}

export function buildManifest() {
  return {
    app_name: "CloudSourceHRM",
    user_label: "member",
    spec_version: "5",
    capabilities: NEXUS_CAPABILITIES,
    sections: [] as { id: string; title: string; layout: string }[],
    ticket_categories: [] as string[],
    admin_url: `${appUrl()}/admin`,
    status_page_url: null as string | null,
  };
}
