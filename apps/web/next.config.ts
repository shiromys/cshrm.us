import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Required for Railway / Docker deployment
  serverExternalPackages: ["pg-boss", "postgres", "drizzle-orm"],
  async rewrites() {
    // Application Nexus expects the Support API at <base>/support/v1.
    // Both https://<host>/support/v1/... and https://<host>/api/support/v1/... work.
    return [{ source: "/support/v1/:path*", destination: "/api/support/v1/:path*" }];
  },
  async redirects() {
    return [
      // "/requirements" is the user-facing label but the page lives at /campaigns
      {
        source: "/requirements",
        destination: "/campaigns",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
