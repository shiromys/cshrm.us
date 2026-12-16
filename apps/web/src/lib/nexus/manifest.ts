/**
 * Application Nexus: what CloudSourceHRM tells the Nexus about itself.
 * /health and /manifest both read from here so they can never disagree.
 * Flip a flag to true only when the matching endpoint is built.
 */
export const NEXUS_CAPABILITIES = {
  billing: true,
  activity: true,
  sections: true,
  actions: false,
} as const;

export const SECTION_DEFS = [
  { id: "account", title: "Account", layout: "summary" },
  { id: "usage", title: "Usage", layout: "metrics" },
  { id: "campaigns", title: "Recent requirements and hotlist sends", layout: "table" },
  { id: "csv_uploads", title: "CSV uploads", layout: "table" },
];

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://www.cloudsourcehrm.us").replace(/\/+$/, "");
}

export function buildManifest() {
  return {
    app_name: "CloudSourceHRM",
    user_label: "member",
    spec_version: "5",
    capabilities: NEXUS_CAPABILITIES,
    sections: SECTION_DEFS,
    ticket_categories: [] as string[],
    admin_url: `${appUrl()}/admin`,
    status_page_url: null as string | null,
  };
}
